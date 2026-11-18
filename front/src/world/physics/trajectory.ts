// Point-mass rollout of the soft body's centroid using the SAME integrator as softBody.ts:
// per substep v = (v + g*h) * (1 - AIR_DAMPING*h); x += v*h.
//
// Gravity comes either from the static field (averaged over the particle offsets, orientation
// frozen at launch, so curved-field arcs match the body) or from a GravitySchedule: a spatially
// uniform gravity whose direction rotates over the flight (used for cross-face jumps; the body
// gets the very same schedule in flight, so the prediction is exact).
// Shape matching / internal damping preserve the centroid, so in free flight this is exact
// up to the frozen-orientation approximation of the field average.

import { AIR_DAMPING, DT, G, SUBSTEPS } from "./constants";
import { gravityXYZ, inUniformRegion } from "./gravity";
import type { Vec3 } from "./vec3";

/** Uniform gravity rotating from -G*from to -G*to over [t0, t1] seconds (smoothstep slerp). */
export interface GravitySchedule {
    /** Unit "up" at launch (start face normal). */
    from: Vec3;
    /** Unit "up" at landing (target face normal), orthogonal to `from` or equal. */
    to: Vec3;
    t0: number;
    t1: number;
    /** Gravity magnitude (defaults to G). Long flights use less so they don't slam down. */
    g?: number;
}

/** Gravity of a schedule at time t (s since launch). */
export function scheduleGravity(s: GravitySchedule, t: number, out: Vec3): Vec3 {
    let w = s.t1 > s.t0 ? (t - s.t0) / (s.t1 - s.t0) : t >= s.t1 ? 1 : 0;
    w = w < 0 ? 0 : w > 1 ? 1 : w;
    w = w * w * (3 - 2 * w);
    // slerp between two orthonormal (or equal) directions
    const d = s.from.x * s.to.x + s.from.y * s.to.y + s.from.z * s.to.z;
    let ux: number, uy: number, uz: number;
    if (d > 0.9999) {
        ux = s.to.x;
        uy = s.to.y;
        uz = s.to.z;
    } else {
        const om = Math.acos(Math.max(-1, Math.min(1, d)));
        const so = Math.sin(om);
        const a = Math.sin((1 - w) * om) / so;
        const b = Math.sin(w * om) / so;
        ux = s.from.x * a + s.to.x * b;
        uy = s.from.y * a + s.to.y * b;
        uz = s.from.z * a + s.to.z * b;
    }
    const k = s.g ?? G;
    out.x = -k * ux;
    out.y = -k * uy;
    out.z = -k * uz;
    return out;
}

export interface RolloutOptions {
    /** Particle offsets from the centroid (SoftBody.offsets()) for field averaging. */
    offsets?: Float64Array;
    /** Use this schedule instead of the static field. */
    schedule?: GravitySchedule;
    /** Record the centroid after every fixed step. */
    record?: boolean;
    substeps?: number;
}

export interface RolloutResult {
    pos: Vec3;
    vel: Vec3;
    /** Centroid after every fixed step (length (steps+1)*3), when requested. */
    path?: Float32Array;
}

const g: Vec3 = { x: 0, y: 0, z: 0 };

/** Max |offset| among the given particle offsets (body "radius"). */
export function offsetsRadius(offsets: Float64Array | undefined): number {
    if (!offsets) return 0;
    let m = 0;
    for (let i = 0; i < offsets.length; i += 3) {
        const r = Math.hypot(offsets[i], offsets[i + 1], offsets[i + 2]);
        if (r > m) m = r;
    }
    return m;
}

function meanGravity(x: number, y: number, z: number, offsets: Float64Array | undefined, radius: number, out: Vec3): void {
    if (!offsets || inUniformRegion({ x, y, z }, radius + 1e-6)) {
        gravityXYZ(x, y, z, out);
        return;
    }
    let sx = 0, sy = 0, sz = 0;
    const n = offsets.length / 3;
    for (let i = 0; i < offsets.length; i += 3) {
        gravityXYZ(x + offsets[i], y + offsets[i + 1], z + offsets[i + 2], g);
        sx += g.x;
        sy += g.y;
        sz += g.z;
    }
    out.x = sx / n;
    out.y = sy / n;
    out.z = sz / n;
}

/**
 * Simulate `steps` fixed steps (each `substeps` substeps of DT/substeps) from centroid `start`
 * with initial velocity `v0`.
 */
export function rollout(start: Vec3, v0: Vec3, steps: number, opts: RolloutOptions = {}): RolloutResult {
    const substeps = opts.substeps ?? SUBSTEPS;
    const { offsets, schedule } = opts;
    const h = DT / substeps;
    const air = 1 - AIR_DAMPING * h;
    const radius = offsetsRadius(offsets);
    let x = start.x, y = start.y, z = start.z;
    let vx = v0.x, vy = v0.y, vz = v0.z;
    const path = opts.record ? new Float32Array((steps + 1) * 3) : undefined;
    if (path) {
        path[0] = x;
        path[1] = y;
        path[2] = z;
    }
    const gm: Vec3 = { x: 0, y: 0, z: 0 };
    let j = 0;
    for (let s = 0; s < steps; s++) {
        for (let k = 0; k < substeps; k++, j++) {
            if (schedule) scheduleGravity(schedule, j * h, gm);
            else meanGravity(x, y, z, offsets, radius, gm);
            vx = (vx + gm.x * h) * air;
            vy = (vy + gm.y * h) * air;
            vz = (vz + gm.z * h) * air;
            x += vx * h;
            y += vy * h;
            z += vz * h;
        }
        if (path) {
            path[(s + 1) * 3] = x;
            path[(s + 1) * 3 + 1] = y;
            path[(s + 1) * 3 + 2] = z;
        }
    }
    return { pos: { x, y, z }, vel: { x: vx, y: vy, z: vz }, path };
}

/**
 * Coefficients of the exact discrete solution in UNIFORM gravity g:
 * x_N = x0 + a*v0 + b*g after N steps (N*substeps substeps).
 */
export function uniformCoefficients(steps: number, substeps = SUBSTEPS): { a: number; b: number } {
    const h = DT / substeps;
    const d = 1 - AIR_DAMPING * h;
    const n = steps * substeps;
    let a = 0, b = 0, dk = 1, sumD = 0;
    for (let k = 1; k <= n; k++) {
        dk *= d;
        sumD += dk;
        a += dk;
        b += sumD;
    }
    return { a: a * h, b: b * h * h };
}

/**
 * Exact launch velocity for a spatially uniform schedule: x_N = x0 + a*v0 + B where B is the
 * zero-velocity displacement of the schedule (the problem is linear in v0).
 */
export function solveScheduled(start: Vec3, target: Vec3, steps: number, schedule: GravitySchedule): Vec3 {
    const { a } = uniformCoefficients(steps);
    const B = rollout({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, steps, { schedule }).pos;
    return {
        x: (target.x - start.x - B.x) / a,
        y: (target.y - start.y - B.y) / a,
        z: (target.z - start.z - B.z) / a,
    };
}
