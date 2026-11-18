// 27-particle (3x3x3) shape-matching PBD soft cube. Pure module (no three.js, no DOM).
// Per substep: gravity + air damping -> predict -> shape matching (Muller, linear mode beta)
// -> collision passes with position-level Coulomb friction -> velocities -> restitution
// -> slope drag -> internal damping -> speed limit.

import {
    AIR_DAMPING,
    COLLISION_PASSES,
    COYOTE_TIME,
    DEGENERATE_DET_MAX,
    DEGENERATE_DET_MIN,
    DT,
    GROUNDED_MIN_CONTACTS,
    GROUNDED_UP_DOT,
    GRID,
    HALF_S,
    INTERNAL_DAMPING,
    MAX_SPEED,
    PARTICLES,
    PARTICLE_RADIUS,
    RESTITUTION_MIN_SPEED,
    S,
    SHAPE_ALPHA,
    SHAPE_BETA,
    SLEEP_SPEED,
    SLEEP_TIME,
    SUBSTEPS,
} from "./constants";
import { gravityXYZ } from "./gravity";
import { MATERIALS, type MaterialId } from "./materials";
import { makeHit, sdBigCube, sdScene, type FeatureSegment, type ShapeCollider } from "./sdf";
import type { Vec3 } from "./vec3";

/** Quaternion as [x, y, z, w]. */
export type Quat = [number, number, number, number];

export interface SoftBodyParams {
    /** Shape-matching stiffness per fixed step (DT); converted to a per-substep factor. */
    alpha: number;
    beta: number;
    internalDamping: number;
    substeps: number;
}

export interface StepInfo {
    /** Raw grounded flag of this step (no coyote). */
    groundedRaw: boolean;
    /** Number of particle contacts in the last substep. */
    contacts: number;
    /** Approach speed of the strongest impact this step (for landing FX). */
    impact: number;
    /** A NaN/guard rollback happened. */
    recovered: boolean;
}

const N3 = PARTICLES * 3;
/** How long after a ground contact the centroid rebound stays capped (s). */
const REBOUND_WINDOW = 0.15;
const MAT_IDS: MaterialId[] = ["face", "box", "pyramid", "edge"];

export function quatToMat(q: Quat, m: Float64Array): void {
    const [x, y, z, w] = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    // row-major
    m[0] = 1 - (yy + zz); m[1] = xy - wz; m[2] = xz + wy;
    m[3] = xy + wz; m[4] = 1 - (xx + zz); m[5] = yz - wx;
    m[6] = xz - wy; m[7] = yz + wx; m[8] = 1 - (xx + yy);
}

function quatMulInto(a: Quat, b: Quat, out: Quat): void {
    const [ax, ay, az, aw] = a;
    const [bx, by, bz, bw] = b;
    out[0] = aw * bx + ax * bw + ay * bz - az * by;
    out[1] = aw * by - ax * bz + ay * bw + az * bx;
    out[2] = aw * bz + ax * by - ay * bx + az * bw;
    out[3] = aw * bw - ax * bx - ay * by - az * bz;
}

function quatNormalize(q: Quat): void {
    const l = Math.hypot(q[0], q[1], q[2], q[3]);
    if (!(l > 1e-12)) {
        q[0] = q[1] = q[2] = 0;
        q[3] = 1;
        return;
    }
    q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
}

const det3 = (m: Float64Array): number =>
    m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);

/** Inverse of a symmetric-ish 3x3 (row-major). Returns false if singular. */
function inv3(m: Float64Array, o: Float64Array): boolean {
    const d = det3(m);
    if (Math.abs(d) < 1e-12) return false;
    const id = 1 / d;
    o[0] = (m[4] * m[8] - m[5] * m[7]) * id;
    o[1] = (m[2] * m[7] - m[1] * m[8]) * id;
    o[2] = (m[1] * m[5] - m[2] * m[4]) * id;
    o[3] = (m[5] * m[6] - m[3] * m[8]) * id;
    o[4] = (m[0] * m[8] - m[2] * m[6]) * id;
    o[5] = (m[2] * m[3] - m[0] * m[5]) * id;
    o[6] = (m[3] * m[7] - m[4] * m[6]) * id;
    o[7] = (m[1] * m[6] - m[0] * m[7]) * id;
    o[8] = (m[0] * m[4] - m[1] * m[3]) * id;
    return true;
}

/**
 * Muller et al. 2016 "A Robust Method to Extract the Rotational Part of Deformations".
 * Updates q (warm start) so that R(q) best matches A (row-major).
 */
function extractRotation(A: Float64Array, q: Quat, R: Float64Array, iters = 12): void {
    const dq: Quat = [0, 0, 0, 1];
    const tmp: Quat = [0, 0, 0, 1];
    for (let it = 0; it < iters; it++) {
        quatToMat(q, R);
        // columns: R col j = (R[j], R[3+j], R[6+j])
        let ox = 0, oy = 0, oz = 0, dd = 0;
        for (let j = 0; j < 3; j++) {
            const rx = R[j], ry = R[3 + j], rz = R[6 + j];
            const ax = A[j], ay = A[3 + j], az = A[6 + j];
            ox += ry * az - rz * ay;
            oy += rz * ax - rx * az;
            oz += rx * ay - ry * ax;
            dd += rx * ax + ry * ay + rz * az;
        }
        const k = 1 / (Math.abs(dd) + 1e-9);
        ox *= k; oy *= k; oz *= k;
        const w = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (w < 1e-9) break;
        const s = Math.sin(w / 2) / w;
        dq[0] = ox * s; dq[1] = oy * s; dq[2] = oz * s; dq[3] = Math.cos(w / 2);
        quatMulInto(dq, q, tmp);
        q[0] = tmp[0]; q[1] = tmp[1]; q[2] = tmp[2]; q[3] = tmp[3];
        quatNormalize(q);
    }
    quatToMat(q, R);
}

export class SoftBody {
    /** Particle positions [x0,y0,z0, x1,...] (27 particles). Index = (ix*9 + iy*3 + iz). */
    readonly x = new Float64Array(N3);
    readonly v = new Float64Array(N3);
    /** Rest offsets from the centroid. */
    readonly rest = new Float64Array(N3);
    /** Orientation of the best-fit rotation (shape matching), [x,y,z,w]. */
    readonly q: Quat = [0, 0, 0, 1];
    readonly params: SoftBodyParams;

    sleeping = false;
    time = 0;
    /** Raw grounded of the last step. */
    groundedRaw = false;
    /** Contacts with an "up" facing normal in the last substep. */
    upContacts = 0;
    /** Material of the dominant ground contact (last step). */
    groundMat: MaterialId | null = null;
    /** Mean ground normal of the last step (valid when groundedRaw). */
    readonly groundNormal: Vec3 = { x: 0, y: 1, z: 0 };

    private lastGroundedTime = -Infinity;
    private sleepTimer = 0;
    private readonly xs = new Float64Array(N3);
    private readonly p = new Float64Array(N3);
    private readonly cn = new Float64Array(N3);
    private readonly vnPre = new Float64Array(PARTICLES);
    private readonly cHit = new Uint8Array(PARTICLES);
    private readonly snap = new Float64Array(N3);
    private snapValid = false;
    private readonly Aqq = new Float64Array(9);
    private readonly AqqInv = new Float64Array(9);
    private readonly A = new Float64Array(9);
    private readonly R = new Float64Array(9);
    private readonly T = new Float64Array(9);
    private readonly hit = makeHit();
    private readonly g: Vec3 = { x: 0, y: 0, z: 0 };

    constructor(params: Partial<SoftBodyParams> = {}) {
        this.params = {
            alpha: params.alpha ?? SHAPE_ALPHA,
            beta: params.beta ?? SHAPE_BETA,
            internalDamping: params.internalDamping ?? INTERNAL_DAMPING,
            substeps: params.substeps ?? SUBSTEPS,
        };
        const half = S / 2;
        let i = 0;
        for (let ix = 0; ix < GRID; ix++)
            for (let iy = 0; iy < GRID; iy++)
                for (let iz = 0; iz < GRID; iz++) {
                    this.rest[i * 3] = (ix - 1) * half;
                    this.rest[i * 3 + 1] = (iy - 1) * half;
                    this.rest[i * 3 + 2] = (iz - 1) * half;
                    i++;
                }
        const A = this.Aqq;
        A.fill(0);
        for (let k = 0; k < PARTICLES; k++) {
            const qx = this.rest[k * 3], qy = this.rest[k * 3 + 1], qz = this.rest[k * 3 + 2];
            A[0] += qx * qx; A[1] += qx * qy; A[2] += qx * qz;
            A[3] += qy * qx; A[4] += qy * qy; A[5] += qy * qz;
            A[6] += qz * qx; A[7] += qz * qy; A[8] += qz * qz;
        }
        inv3(this.Aqq, this.AqqInv);
        this.reset({ x: 0, y: 5 + HALF_S, z: 0 });
    }

    /** Place the body rigidly at `center` with orientation `quat`, at rest. */
    reset(center: Vec3, quat: Quat = [0, 0, 0, 1]): void {
        this.q[0] = quat[0]; this.q[1] = quat[1]; this.q[2] = quat[2]; this.q[3] = quat[3];
        quatNormalize(this.q);
        quatToMat(this.q, this.R);
        const R = this.R;
        for (let i = 0; i < PARTICLES; i++) {
            const qx = this.rest[i * 3], qy = this.rest[i * 3 + 1], qz = this.rest[i * 3 + 2];
            this.x[i * 3] = center.x + R[0] * qx + R[1] * qy + R[2] * qz;
            this.x[i * 3 + 1] = center.y + R[3] * qx + R[4] * qy + R[5] * qz;
            this.x[i * 3 + 2] = center.z + R[6] * qx + R[7] * qy + R[8] * qz;
        }
        this.v.fill(0);
        this.reboundCap = 0;
        this.reboundTimer = 0;
        this.sleeping = false;
        this.sleepTimer = 0;
        this.groundedRaw = false;
        this.lastGroundedTime = -Infinity;
        this.snap.set(this.x);
        this.snapValid = true;
    }

    wake(): void {
        this.sleeping = false;
        this.sleepTimer = 0;
    }

    /** Grounded with coyote time. */
    get grounded(): boolean {
        return this.groundedRaw || this.time - this.lastGroundedTime <= COYOTE_TIME;
    }

    /** Drop coyote grace (call when launching). */
    clearGrounded(): void {
        this.groundedRaw = false;
        this.lastGroundedTime = -Infinity;
    }

    /** Set every particle's velocity (uniform translation, optional spin about the centroid). */
    setVelocity(vel: Vec3, spin?: Vec3): void {
        const c = this.centroid();
        for (let i = 0; i < PARTICLES; i++) {
            let vx = vel.x, vy = vel.y, vz = vel.z;
            if (spin) {
                const rx = this.x[i * 3] - c.x, ry = this.x[i * 3 + 1] - c.y, rz = this.x[i * 3 + 2] - c.z;
                vx += spin.y * rz - spin.z * ry;
                vy += spin.z * rx - spin.x * rz;
                vz += spin.x * ry - spin.y * rx;
            }
            this.v[i * 3] = vx;
            this.v[i * 3 + 1] = vy;
            this.v[i * 3 + 2] = vz;
        }
        this.reboundCap = 0;
        this.reboundTimer = 0;
        this.wake();
    }

    /**
     * Landing grip: remove the body's tangential (w.r.t. normal n) translation and its rigid
     * rotation, keeping the normal motion and the jelly's internal deformation velocities.
     */
    stickLanding(n: Vec3): void {
        const c = this.centroid();
        const vm = this.velocity();
        const vn = vm.x * n.x + vm.y * n.y + vm.z * n.z;
        const tx = vm.x - vn * n.x, ty = vm.y - vn * n.y, tz = vm.z - vn * n.z;
        const w = this.angularVelocity(c);
        for (let i = 0; i < PARTICLES; i++) {
            const rx = this.x[i * 3] - c.x, ry = this.x[i * 3 + 1] - c.y, rz = this.x[i * 3 + 2] - c.z;
            this.v[i * 3] -= tx + (w.y * rz - w.z * ry);
            this.v[i * 3 + 1] -= ty + (w.z * rx - w.x * rz);
            this.v[i * 3 + 2] -= tz + (w.x * ry - w.y * rx);
        }
    }

    /** Rigid angular velocity (I^-1 L) about centroid c. */
    angularVelocity(c: Vec3 = this.centroid()): Vec3 {
        const { x, v } = this;
        let Lx = 0, Ly = 0, Lz = 0;
        const I = new Float64Array(9);
        const J = new Float64Array(9);
        for (let i = 0; i < PARTICLES; i++) {
            const rx = x[i * 3] - c.x, ry = x[i * 3 + 1] - c.y, rz = x[i * 3 + 2] - c.z;
            const vx = v[i * 3], vy = v[i * 3 + 1], vz = v[i * 3 + 2];
            Lx += ry * vz - rz * vy;
            Ly += rz * vx - rx * vz;
            Lz += rx * vy - ry * vx;
            const r2 = rx * rx + ry * ry + rz * rz;
            I[0] += r2 - rx * rx; I[1] -= rx * ry; I[2] -= rx * rz;
            I[3] -= ry * rx; I[4] += r2 - ry * ry; I[5] -= ry * rz;
            I[6] -= rz * rx; I[7] -= rz * ry; I[8] += r2 - rz * rz;
        }
        if (!inv3(I, J)) return { x: 0, y: 0, z: 0 };
        return {
            x: J[0] * Lx + J[1] * Ly + J[2] * Lz,
            y: J[3] * Lx + J[4] * Ly + J[5] * Lz,
            z: J[6] * Lx + J[7] * Ly + J[8] * Lz,
        };
    }

    centroid(out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
        return SoftBody.mean(this.x, out);
    }

    velocity(out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
        return SoftBody.mean(this.v, out);
    }

    /** Current offsets of every particle from the centroid (for trajectory gravity averaging). */
    offsets(out: Float64Array = new Float64Array(N3)): Float64Array {
        const c = this.centroid();
        for (let i = 0; i < PARTICLES; i++) {
            out[i * 3] = this.x[i * 3] - c.x;
            out[i * 3 + 1] = this.x[i * 3 + 1] - c.y;
            out[i * 3 + 2] = this.x[i * 3 + 2] - c.z;
        }
        return out;
    }

    maxSpeed(): number {
        let m = 0;
        for (let i = 0; i < PARTICLES; i++) {
            const s = this.v[i * 3] ** 2 + this.v[i * 3 + 1] ** 2 + this.v[i * 3 + 2] ** 2;
            if (s > m) m = s;
        }
        return Math.sqrt(m);
    }

    /** Max distance of a particle from its rigid best-fit goal (0 = perfectly rigid). */
    deformation(): number {
        const c = this.centroid();
        this.computeA(this.x, c);
        const q: Quat = [this.q[0], this.q[1], this.q[2], this.q[3]];
        const R = new Float64Array(9);
        extractRotation(this.A, q, R);
        let m = 0;
        for (let i = 0; i < PARTICLES; i++) {
            const qx = this.rest[i * 3], qy = this.rest[i * 3 + 1], qz = this.rest[i * 3 + 2];
            const gx = c.x + R[0] * qx + R[1] * qy + R[2] * qz;
            const gy = c.y + R[3] * qx + R[4] * qy + R[5] * qz;
            const gz = c.z + R[6] * qx + R[7] * qy + R[8] * qz;
            const d = Math.hypot(this.x[i * 3] - gx, this.x[i * 3 + 1] - gy, this.x[i * 3 + 2] - gz);
            if (d > m) m = d;
        }
        return m;
    }

    /** Advance one fixed step (DT) with `substeps` substeps. */
    /**
     * Advance one fixed step. `gravity`, when given, overrides the static field with a spatially
     * uniform gravity for substep k of this step (scheduled cross-face flights).
     */
    step(
        cols: readonly ShapeCollider[],
        segments: readonly FeatureSegment[] = [],
        gravity?: (k: number, out: Vec3) => void,
    ): StepInfo {
        const info: StepInfo = { groundedRaw: false, contacts: 0, impact: 0, recovered: false };
        if (this.sleeping) {
            this.time += DT;
            this.groundedRaw = true;
            this.lastGroundedTime = this.time;
            info.groundedRaw = true;
            info.contacts = this.upContacts;
            return info;
        }
        const n = this.params.substeps;
        const h = DT / n;
        let anyGrounded = false;
        let allSleepable = true;
        const matCount = [0, 0, 0, 0];
        let gnx = 0, gny = 0, gnz = 0;
        for (let s = 0; s < n; s++) {
            if (gravity) gravity(s, this.gOverride);
            const r = this.substep(cols, segments, h, info, gravity ? this.gOverride : null);
            if (r.up >= GROUNDED_MIN_CONTACTS) {
                anyGrounded = true;
            }
            if (s === n - 1) {
                info.contacts = r.contacts;
                this.upContacts = r.up;
            }
            for (let k = 0; k < MAT_IDS.length; k++) matCount[k] += r.mats[k];
            gnx += r.nx; gny += r.ny; gnz += r.nz;
        }
        this.time += DT;

        // Guards ---------------------------------------------------------------------------
        let bad = false;
        for (let i = 0; i < N3; i++) {
            if (!Number.isFinite(this.x[i]) || !Number.isFinite(this.v[i])) {
                bad = true;
                break;
            }
        }
        if (bad) {
            this.rollback();
            info.recovered = true;
            return info;
        }
        const c = this.centroid();
        const dIn = sdBigCube(c.x, c.y, c.z);
        if (dIn < -0.05) {
            // Centroid inside the big cube: push out along the dominant axis.
            this.pushOut(c);
            info.recovered = true;
        }

        // Grounded / sleep -----------------------------------------------------------------
        this.groundedRaw = anyGrounded;
        info.groundedRaw = anyGrounded;
        if (anyGrounded) {
            this.lastGroundedTime = this.time;
            const gl = Math.hypot(gnx, gny, gnz);
            if (gl > 1e-9) {
                this.groundNormal.x = gnx / gl;
                this.groundNormal.y = gny / gl;
                this.groundNormal.z = gnz / gl;
            }
            let best = 0;
            for (let k = 1; k < MAT_IDS.length; k++) if (matCount[k] > matCount[best]) best = k;
            this.groundMat = MAT_IDS[best];
            for (let k = 0; k < MAT_IDS.length; k++) if (matCount[k] > 0 && !MATERIALS[MAT_IDS[k]].canSleep) allSleepable = false;
            this.snap.set(this.x);
            this.snapValid = true;
        } else {
            this.groundMat = null;
        }
        if (anyGrounded && allSleepable && this.maxSpeed() < SLEEP_SPEED) {
            this.sleepTimer += DT;
            if (this.sleepTimer >= SLEEP_TIME) {
                this.sleeping = true;
                this.v.fill(0);
            }
        } else {
            this.sleepTimer = 0;
        }
        return info;
    }

    // -------------------------------------------------------------------------------------

    private static mean(a: Float64Array, out: Vec3): Vec3 {
        let x = 0, y = 0, z = 0;
        for (let i = 0; i < PARTICLES; i++) {
            x += a[i * 3];
            y += a[i * 3 + 1];
            z += a[i * 3 + 2];
        }
        out.x = x / PARTICLES;
        out.y = y / PARTICLES;
        out.z = z / PARTICLES;
        return out;
    }

    private rollback(): void {
        if (this.snapValid) this.x.set(this.snap);
        else this.reset({ x: 0, y: 5 + HALF_S, z: 0 });
        for (let i = 0; i < N3; i++) if (!Number.isFinite(this.x[i])) {
            this.reset({ x: 0, y: 5 + HALF_S, z: 0 });
            break;
        }
        this.v.fill(0);
        this.q[0] = this.q[1] = this.q[2] = 0;
        this.q[3] = 1;
        // Re-fit orientation to the restored shape.
        const c = this.centroid();
        this.computeA(this.x, c);
        extractRotation(this.A, this.q, this.R, 30);
    }

    private pushOut(c: Vec3): void {
        const ax = Math.abs(c.x), ay = Math.abs(c.y), az = Math.abs(c.z);
        let dx = 0, dy = 0, dz = 0;
        if (ax >= ay && ax >= az) dx = Math.sign(c.x) * (5 + HALF_S - ax);
        else if (ay >= az) dy = Math.sign(c.y) * (5 + HALF_S - ay);
        else dz = Math.sign(c.z) * (5 + HALF_S - az);
        for (let i = 0; i < PARTICLES; i++) {
            this.x[i * 3] += dx;
            this.x[i * 3 + 1] += dy;
            this.x[i * 3 + 2] += dz;
        }
        this.v.fill(0);
    }

    /** A = sum (p_i - c) q_i^T  *  Aqq^-1 (row-major). */
    private computeA(pos: Float64Array, c: Vec3): void {
        const B = this.T;
        B.fill(0);
        for (let i = 0; i < PARTICLES; i++) {
            const px = pos[i * 3] - c.x, py = pos[i * 3 + 1] - c.y, pz = pos[i * 3 + 2] - c.z;
            const qx = this.rest[i * 3], qy = this.rest[i * 3 + 1], qz = this.rest[i * 3 + 2];
            B[0] += px * qx; B[1] += px * qy; B[2] += px * qz;
            B[3] += py * qx; B[4] += py * qy; B[5] += py * qz;
            B[6] += pz * qx; B[7] += pz * qy; B[8] += pz * qz;
        }
        const M = this.AqqInv;
        const A = this.A;
        for (let r = 0; r < 3; r++)
            for (let k = 0; k < 3; k++)
                A[r * 3 + k] = B[r * 3] * M[k] + B[r * 3 + 1] * M[3 + k] + B[r * 3 + 2] * M[6 + k];
    }

    private shapeMatch(pos: Float64Array, alpha: number, beta: number): void {
        const c = SoftBody.mean(pos, { x: 0, y: 0, z: 0 });
        this.computeA(pos, c);
        extractRotation(this.A, this.q, this.R);
        const A = this.A, R = this.R, T = this.T;
        const det = det3(A);
        const degenerate = !(det > DEGENERATE_DET_MIN && det < DEGENERATE_DET_MAX);
        if (!degenerate && beta > 0) {
            const k = 1 / Math.cbrt(det);
            for (let i = 0; i < 9; i++) T[i] = beta * A[i] * k + (1 - beta) * R[i];
        } else {
            T.set(R);
        }
        const a = degenerate ? 1 : alpha;
        for (let i = 0; i < PARTICLES; i++) {
            const qx = this.rest[i * 3], qy = this.rest[i * 3 + 1], qz = this.rest[i * 3 + 2];
            const gx = c.x + T[0] * qx + T[1] * qy + T[2] * qz;
            const gy = c.y + T[3] * qx + T[4] * qy + T[5] * qz;
            const gz = c.z + T[6] * qx + T[7] * qy + T[8] * qz;
            pos[i * 3] += a * (gx - pos[i * 3]);
            pos[i * 3 + 1] += a * (gy - pos[i * 3 + 1]);
            pos[i * 3 + 2] += a * (gz - pos[i * 3 + 2]);
        }
    }

    private substep(
        cols: readonly ShapeCollider[],
        segs: readonly FeatureSegment[],
        h: number,
        info: StepInfo,
        gOver: Vec3 | null,
    ) {
        const { x, v, xs, p, cn, vnPre, cHit } = this;
        const g = this.g;
        const air = 1 - AIR_DAMPING * h;
        // 1. external forces + predict
        for (let i = 0; i < PARTICLES; i++) {
            const i3 = i * 3;
            if (gOver) {
                g.x = gOver.x;
                g.y = gOver.y;
                g.z = gOver.z;
            } else gravityXYZ(x[i3], x[i3 + 1], x[i3 + 2], g);
            v[i3] = (v[i3] + g.x * h) * air;
            v[i3 + 1] = (v[i3 + 1] + g.y * h) * air;
            v[i3 + 2] = (v[i3 + 2] + g.z * h) * air;
            xs[i3] = x[i3];
            xs[i3 + 1] = x[i3 + 1];
            xs[i3 + 2] = x[i3 + 2];
            p[i3] = x[i3] + v[i3] * h;
            p[i3 + 1] = x[i3 + 1] + v[i3 + 1] * h;
            p[i3 + 2] = x[i3 + 2] + v[i3 + 2] * h;
            cHit[i] = 0;
        }
        this.vPre.set(v);
        // 2. shape matching
        this.shapeMatch(p, 1 - Math.pow(1 - this.params.alpha, 1 / this.params.substeps), this.params.beta);

        // 3. collisions with friction
        const hit = this.hit;
        const mats = [0, 0, 0, 0];
        let up = 0, contacts = 0;
        let snx = 0, sny = 0, snz = 0;
        let dragNx = 0, dragNy = 0, dragNz = 0, dragMat: MaterialId | null = null;
        for (let pass = 0; pass < COLLISION_PASSES; pass++) {
            for (let i = 0; i < PARTICLES; i++) {
                const i3 = i * 3;
                sdScene(cols, p[i3], p[i3 + 1], p[i3 + 2], hit, 0.5);
                const depth = PARTICLE_RADIUS - hit.d;
                if (depth <= 0) continue;
                const nx = hit.n.x, ny = hit.n.y, nz = hit.n.z;
                p[i3] += nx * depth;
                p[i3 + 1] += ny * depth;
                p[i3 + 2] += nz * depth;
                // Coulomb friction on the displacement over this substep
                const m = MATERIALS[hit.mat];
                let dx = p[i3] - xs[i3], dy = p[i3 + 1] - xs[i3 + 1], dz = p[i3 + 2] - xs[i3 + 2];
                const dn = dx * nx + dy * ny + dz * nz;
                dx -= dn * nx; dy -= dn * ny; dz -= dn * nz;
                const lt = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (lt > 0) {
                    let k: number;
                    if (lt < m.mus * depth) k = 1;
                    else k = Math.min((m.muk * depth) / lt, 1);
                    p[i3] -= dx * k;
                    p[i3 + 1] -= dy * k;
                    p[i3 + 2] -= dz * k;
                }
                if (!cHit[i]) {
                    cHit[i] = 1 + MAT_IDS.indexOf(hit.mat);
                    cn[i3] = nx; cn[i3 + 1] = ny; cn[i3 + 2] = nz;
                    vnPre[i] = v[i3] * nx + v[i3 + 1] * ny + v[i3 + 2] * nz;
                    contacts++;
                    gravityXYZ(xs[i3], xs[i3 + 1], xs[i3 + 2], g);
                    const gl = Math.hypot(g.x, g.y, g.z) || 1;
                    const upDot = -(g.x * nx + g.y * ny + g.z * nz) / gl;
                    if (upDot > GROUNDED_UP_DOT) {
                        up++;
                        mats[MAT_IDS.indexOf(hit.mat)]++;
                        snx += nx; sny += ny; snz += nz;
                        if (m.drag > 0 || Number.isFinite(m.maxTangentialSpeed)) {
                            dragNx += nx; dragNy += ny; dragNz += nz;
                            dragMat = hit.mat;
                        }
                    }
                }
            }
        }

        // 3b. sharp collider edges against the body's oriented box
        if (segs.length) {
            const fc = this.collideFeatures(p, segs);
            up += fc;
            contacts += fc;
        }

        // 4. velocities
        const ih = 1 / h;
        for (let i = 0; i < N3; i++) {
            v[i] = (p[i] - xs[i]) * ih;
            x[i] = p[i];
        }

        // 5. restitution
        for (let i = 0; i < PARTICLES; i++) {
            if (!cHit[i]) continue;
            const vn0 = vnPre[i];
            if (-vn0 > info.impact) info.impact = -vn0;
            if (vn0 > -RESTITUTION_MIN_SPEED) continue;
            const i3 = i * 3;
            const nx = cn[i3], ny = cn[i3 + 1], nz = cn[i3 + 2];
            const e = MATERIALS[MAT_IDS[cHit[i] - 1]].restitution;
            const vn = v[i3] * nx + v[i3 + 1] * ny + v[i3 + 2] * nz;
            const target = -e * vn0;
            if (vn < target) {
                const dv = target - vn;
                v[i3] += nx * dv;
                v[i3 + 1] += ny * dv;
                v[i3 + 2] += nz * dv;
            }
        }

        // 5b. body-level restitution: shape matching stores impact energy elastically and would
        // throw the whole jelly back up; cap the centroid's rebound along the ground normal.
        if (up > 0) {
            const l = Math.hypot(snx, sny, snz) || 1;
            this.rbN.x = snx / l;
            this.rbN.y = sny / l;
            this.rbN.z = snz / l;
            const vm0 = SoftBody.mean(this.vPre, this.tmpV);
            const approach = -(vm0.x * this.rbN.x + vm0.y * this.rbN.y + vm0.z * this.rbN.z);
            if (approach > 0) {
                const e = MATERIALS[MAT_IDS[mats.indexOf(Math.max(...mats))]].restitution;
                this.reboundCap = Math.max(this.reboundCap, e * approach);
                this.reboundTimer = REBOUND_WINDOW;
            }
        }
        if (this.reboundTimer > 0) {
            this.reboundTimer -= h;
            const n = this.rbN;
            const vm = SoftBody.mean(v, this.tmpV);
            const vn = vm.x * n.x + vm.y * n.y + vm.z * n.z;
            if (vn > this.reboundCap) {
                const dv = vn - this.reboundCap;
                for (let i = 0; i < PARTICLES; i++) {
                    v[i * 3] -= n.x * dv;
                    v[i * 3 + 1] -= n.y * dv;
                    v[i * 3 + 2] -= n.z * dv;
                }
            }
            if (this.reboundTimer <= 0) this.reboundCap = 0;
        }

        // 6. slope drag + tangential speed cap (whole body)
        if (dragMat) {
            const m = MATERIALS[dragMat];
            const l = Math.hypot(dragNx, dragNy, dragNz) || 1;
            const nx = dragNx / l, ny = dragNy / l, nz = dragNz / l;
            const vm = SoftBody.mean(v, { x: 0, y: 0, z: 0 });
            const vn = vm.x * nx + vm.y * ny + vm.z * nz;
            const tx = vm.x - vn * nx, ty = vm.y - vn * ny, tz = vm.z - vn * nz;
            const lt = Math.hypot(tx, ty, tz);
            if (lt > 1e-9) {
                let keep = Math.max(0, 1 - m.drag * h);
                if (lt * keep > m.maxTangentialSpeed) keep = m.maxTangentialSpeed / lt;
                const k = keep - 1;
                for (let i = 0; i < PARTICLES; i++) {
                    v[i * 3] += tx * k;
                    v[i * 3 + 1] += ty * k;
                    v[i * 3 + 2] += tz * k;
                }
            }
        }

        // 7. internal damping (Muller PBD): damp velocity deviations from rigid motion
        const kd = this.params.internalDamping;
        if (kd > 0) this.dampInternal(kd);

        // 8. speed limit
        for (let i = 0; i < PARTICLES; i++) {
            const i3 = i * 3;
            const s2 = v[i3] ** 2 + v[i3 + 1] ** 2 + v[i3 + 2] ** 2;
            if (s2 > MAX_SPEED * MAX_SPEED) {
                const k = MAX_SPEED / Math.sqrt(s2);
                v[i3] *= k;
                v[i3 + 1] *= k;
                v[i3 + 2] *= k;
            }
        }
        return { up, contacts, mats, nx: snx, ny: sny, nz: snz };
    }

    private readonly vPre = new Float64Array(N3);
    private readonly gOverride: Vec3 = { x: 0, y: 0, z: 0 };
    private readonly tmpV: Vec3 = { x: 0, y: 0, z: 0 };
    private readonly rbN: Vec3 = { x: 0, y: 1, z: 0 };
    private reboundCap = 0;
    private reboundTimer = 0;
    private readonly fw = new Float64Array(8);
    private readonly fi = new Int32Array(8);

    /**
     * Push the body off collider edges/corners that slipped between particles. Each penetrating
     * segment point P is resolved as a PBD constraint on the body-surface material point Q
     * (trilinear in the 3x3x3 grid), which also produces the right torque (tipping).
     * Returns the number of up-facing feature contacts (counted as GROUNDED_MIN_CONTACTS each).
     */
    private collideFeatures(p: Float64Array, segs: readonly FeatureSegment[]): number {
        const c = SoftBody.mean(p, { x: 0, y: 0, z: 0 });
        const R = this.R;
        const reach = HALF_S * Math.sqrt(3) + 0.02;
        let up = 0;
        for (let s = 0; s < segs.length; s++) {
            const sg = segs[s];
            if (
                c.x < sg.min.x - reach || c.x > sg.max.x + reach ||
                c.y < sg.min.y - reach || c.y > sg.max.y + reach ||
                c.z < sg.min.z - reach || c.z > sg.max.z + reach
            ) continue;
            const ex = sg.bx - sg.ax, ey = sg.by - sg.ay, ez = sg.bz - sg.az;
            const l2 = ex * ex + ey * ey + ez * ez;
            let t = l2 > 0 ? ((c.x - sg.ax) * ex + (c.y - sg.ay) * ey + (c.z - sg.az) * ez) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const dx = sg.ax + ex * t - c.x, dy = sg.ay + ey * t - c.y, dz = sg.az + ez * t - c.z;
            // body-local coords in units of HALF_S (R columns are the body axes)
            const l = [
                (R[0] * dx + R[3] * dy + R[6] * dz) / HALF_S,
                (R[1] * dx + R[4] * dy + R[7] * dz) / HALF_S,
                (R[2] * dx + R[5] * dy + R[8] * dz) / HALF_S,
            ];
            const a0 = Math.abs(l[0]), a1 = Math.abs(l[1]), a2 = Math.abs(l[2]);
            if (a0 >= 1 || a1 >= 1 || a2 >= 1) continue;
            const k = a0 >= a1 && a0 >= a2 ? 0 : a1 >= a2 ? 1 : 2;
            const sgn = l[k] >= 0 ? 1 : -1;
            const pen = HALF_S * (1 - Math.abs(l[k]));
            const nx = R[k] * sgn, ny = R[3 + k] * sgn, nz = R[6 + k] * sgn;
            l[k] = sgn;
            // trilinear weights of the face point in the 3x3x3 grid
            let cnt = 0;
            let sw2 = 0;
            const g0 = l[0] + 1, g1 = l[1] + 1, g2 = l[2] + 1;
            const i0 = Math.min(Math.floor(g0), 1), j0 = Math.min(Math.floor(g1), 1), k0 = Math.min(Math.floor(g2), 1);
            const f0 = g0 - i0, f1 = g1 - j0, f2 = g2 - k0;
            for (let a = 0; a < 2; a++)
                for (let b = 0; b < 2; b++)
                    for (let e = 0; e < 2; e++) {
                        const w = (a ? f0 : 1 - f0) * (b ? f1 : 1 - f1) * (e ? f2 : 1 - f2);
                        if (w <= 1e-6) continue;
                        this.fi[cnt] = (i0 + a) * 9 + (j0 + b) * 3 + (k0 + e);
                        this.fw[cnt] = w;
                        sw2 += w * w;
                        cnt++;
                    }
            if (sw2 <= 0) continue;
            for (let m = 0; m < cnt; m++) {
                const i3 = this.fi[m] * 3;
                const kk = (pen * this.fw[m]) / sw2;
                p[i3] -= nx * kk;
                p[i3 + 1] -= ny * kk;
                p[i3 + 2] -= nz * kk;
            }
            const g = this.g;
            gravityXYZ(c.x + dx, c.y + dy, c.z + dz, g);
            const gl = Math.hypot(g.x, g.y, g.z) || 1;
            if ((nx * g.x + ny * g.y + nz * g.z) / gl > GROUNDED_UP_DOT) up += GROUNDED_MIN_CONTACTS;
        }
        return up;
    }

    private readonly Im = new Float64Array(9);
    private readonly ImInv = new Float64Array(9);

    private dampInternal(k: number): void {
        const { x, v } = this;
        const c = SoftBody.mean(x, { x: 0, y: 0, z: 0 });
        const vc = SoftBody.mean(v, { x: 0, y: 0, z: 0 });
        let Lx = 0, Ly = 0, Lz = 0;
        const I = this.Im;
        I.fill(0);
        for (let i = 0; i < PARTICLES; i++) {
            const rx = x[i * 3] - c.x, ry = x[i * 3 + 1] - c.y, rz = x[i * 3 + 2] - c.z;
            const vx = v[i * 3], vy = v[i * 3 + 1], vz = v[i * 3 + 2];
            Lx += ry * vz - rz * vy;
            Ly += rz * vx - rx * vz;
            Lz += rx * vy - ry * vx;
            const r2 = rx * rx + ry * ry + rz * rz;
            I[0] += r2 - rx * rx; I[1] -= rx * ry; I[2] -= rx * rz;
            I[3] -= ry * rx; I[4] += r2 - ry * ry; I[5] -= ry * rz;
            I[6] -= rz * rx; I[7] -= rz * ry; I[8] += r2 - rz * rz;
        }
        if (!inv3(I, this.ImInv)) return;
        const J = this.ImInv;
        const wx = J[0] * Lx + J[1] * Ly + J[2] * Lz;
        const wy = J[3] * Lx + J[4] * Ly + J[5] * Lz;
        const wz = J[6] * Lx + J[7] * Ly + J[8] * Lz;
        for (let i = 0; i < PARTICLES; i++) {
            const rx = x[i * 3] - c.x, ry = x[i * 3 + 1] - c.y, rz = x[i * 3 + 2] - c.z;
            const tx = vc.x + wy * rz - wz * ry;
            const ty = vc.y + wz * rx - wx * rz;
            const tz = vc.z + wx * ry - wy * rx;
            v[i * 3] += k * (tx - v[i * 3]);
            v[i * 3 + 1] += k * (ty - v[i * 3 + 1]);
            v[i * 3 + 2] += k * (tz - v[i * 3 + 2]);
        }
    }
}

/**
 * Rotation vector (axis * angle, world frame) taking orientation q to the nearest of the 24
 * axis-aligned cube orientations (so the body lands flat on any face).
 */
export function alignRotationVector(q: Quat): Vec3 {
    const R = new Float64Array(9);
    quatToMat(q, R);
    // Greedy snap of body axes (columns of R) to signed world axes.
    const T = new Float64Array(9);
    const usedCol = [false, false, false];
    const usedAxis = [false, false, false];
    const picks: [number, number, number][] = [];
    for (let n = 0; n < 2; n++) {
        let best = -1, bc = 0, ba = 0;
        for (let c = 0; c < 3; c++) {
            if (usedCol[c]) continue;
            for (let a = 0; a < 3; a++) {
                if (usedAxis[a]) continue;
                const v = Math.abs(R[a * 3 + c]);
                if (v > best) {
                    best = v;
                    bc = c;
                    ba = a;
                }
            }
        }
        usedCol[bc] = true;
        usedAxis[ba] = true;
        picks.push([bc, ba, R[ba * 3 + bc] >= 0 ? 1 : -1]);
    }
    for (const [c, a, s] of picks) T[a * 3 + c] = s;
    // Third column = cross product of the other two (keeps det = +1).
    const c3 = [0, 1, 2].find((c) => !usedCol[c])!;
    const c1 = (c3 + 1) % 3, c2 = (c3 + 2) % 3;
    T[c3] = T[3 + c1] * T[6 + c2] - T[6 + c1] * T[3 + c2];
    T[3 + c3] = T[6 + c1] * T[c2] - T[c1] * T[6 + c2];
    T[6 + c3] = T[c1] * T[3 + c2] - T[3 + c1] * T[c2];
    // Delta = T * R^T
    const D = new Float64Array(9);
    for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) D[i * 3 + j] = T[i * 3] * R[j * 3] + T[i * 3 + 1] * R[j * 3 + 1] + T[i * 3 + 2] * R[j * 3 + 2];
    const cos = Math.max(-1, Math.min(1, (D[0] + D[4] + D[8] - 1) / 2));
    const angle = Math.acos(cos);
    if (angle < 1e-6) return { x: 0, y: 0, z: 0 };
    const s = 2 * Math.sin(angle);
    if (Math.abs(s) < 1e-6) return { x: 0, y: 0, z: 0 }; // 180 deg: cannot happen for a nearest snap
    return {
        x: ((D[7] - D[5]) / s) * angle,
        y: ((D[2] - D[6]) / s) * angle,
        z: ((D[3] - D[1]) / s) * angle,
    };
}
