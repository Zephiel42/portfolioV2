// Jump solver. Pure module.
//
// - Same face: exact closed form of the discrete integrator in uniform gravity, hop height from
//   distance. Verified by a rollout in the real field; if the arc leaves the uniform region
//   (near an edge) it is refined by fixed-T shooting (<= 8 fixed-point iterations, then Newton
//   with a finite-difference Jacobian). If that still misses, the flight falls back to a constant
//   scheduled gravity (exact).
// - Adjacent faces: DEVIATION from pure ballistics in the static field. In the radial edge field
//   every arc that crosses an edge funnels to the middle of the adjacent face, so arbitrary
//   targets are unreachable. Cross-face flights therefore use a GravitySchedule: uniform gravity
//   rotating from the start face to the target face during the flight. The body gets the very
//   same schedule in flight (PhysicsWorld), the problem is linear in v0 and solved exactly; the
//   flight time T and rotation window are searched for clearance and a steep landing.
// - Clearance against sdScene; retries with more lift (longer T / higher hop), up to 3 times.
// - Opposite face: returns a 'split' whose first hop goes to a free spot on an adjacent face.

import { ADJACENT, FACE_FRAMES, OPPOSITE, faceToLocal, localToFace, type FaceId } from "../layout/faceFrames";
import { DT, G, GRAVITY_INSET, H, HALF_S } from "./constants";
import { faceAtPoint } from "./gravity";
import { sdCollider, sdSceneDist, type ShapeCollider } from "./sdf";
import { rollout, solveScheduled, uniformCoefficients, type GravitySchedule } from "./trajectory";
import { dist, type Vec3 } from "./vec3";

export interface JumpContext {
    colliders: readonly ShapeCollider[];
    /** Current particle offsets from the centroid (SoftBody.offsets()); improves edge accuracy. */
    offsets?: Float64Array;
    /** Face the body currently stands on (defaults to the gravity face at start). */
    startFace?: FaceId;
    /** Return true for spots that must not be used as intermediate waypoints (e.g. pads). */
    avoid?: (face: FaceId, u: number, v: number) => boolean;
}

export interface JumpPlan {
    kind: "jump";
    start: Vec3;
    target: Vec3;
    v0: Vec3;
    /** Number of fixed steps of flight (T = steps * DT). */
    steps: number;
    T: number;
    /** closed = same-face closed form; shoot = same-face shooting; scheduled = scheduled gravity. */
    method: "closed" | "shoot" | "scheduled";
    /** Gravity used during the flight; undefined = the static field. */
    gravity?: GravitySchedule;
    /** Predicted miss distance of the centroid at T. */
    error: number;
    /** Centroid after each fixed step, (steps+1)*3 floats (for preview arcs). */
    path: Float32Array;
    startFace: FaceId;
    landFace: FaceId;
    /** Tangential/normal speed ratio at touchdown. */
    landingRatio: number;
    /** Retry index used (0 = first try). */
    attempt: number;
}

export interface JumpSplit {
    kind: "split";
    /** Intermediate adjacent face. */
    via: FaceId;
    waypoint: Vec3;
    /** Final target (plan it again after landing on `via`). */
    target: Vec3;
    /** Solved first hop to the waypoint. */
    first: JumpPlan;
}

export type JumpFailReason = "invalidTarget" | "blocked" | "noSolution";

export interface JumpFail {
    kind: "fail";
    reason: JumpFailReason;
}

export type JumpResult = JumpPlan | JumpSplit | JumpFail;

export const MAX_RETRIES = 3;
/** Accept a solution when the predicted miss is below this. */
const SHOOT_TOL = 0.02;
/** Landing quality: tangential/normal speed at touchdown. */
export const MAX_LAND_RATIO = 0.6;
/** Clearance of the centroid along the arc (away from the endpoints / near them). */
const CLEAR_FAR = 0.45;
const CLEAR_NEAR = 0.2;
const NEAR_RADIUS = 0.8;
/** Spots with |u|,|v| above this are too close to an edge to be good waypoints. */
const SAFE_EXTENT = H - 1;
const CORE = H - GRAVITY_INSET;

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const norm = (a: Vec3) => Math.hypot(a.x, a.y, a.z);

/** Checks the centroid path against the scene. */
export function pathClear(path: Float32Array, start: Vec3, target: Vec3, cols: readonly ShapeCollider[]): boolean {
    for (let i = 3; i < path.length - 3; i += 3) {
        const x = path[i], y = path[i + 1], z = path[i + 2];
        const ds = Math.hypot(x - start.x, y - start.y, z - start.z);
        const dt = Math.hypot(x - target.x, y - target.y, z - target.z);
        const need = ds < NEAR_RADIUS || dt < NEAR_RADIUS ? CLEAR_NEAR : CLEAR_FAR;
        if (sdSceneDist(cols, x, y, z, 1) < need) return false;
    }
    return true;
}

/** Tangential/normal speed ratio at touchdown relative to the landing face normal. */
export function landingRatio(vel: Vec3, up: Vec3): number {
    const vn = vel.x * up.x + vel.y * up.y + vel.z * up.z;
    if (vn >= -1e-6) return Infinity;
    const tx = vel.x - vn * up.x, ty = vel.y - vn * up.y, tz = vel.z - vn * up.z;
    return Math.hypot(tx, ty, tz) / -vn;
}

function solve3(J: number[], e: Vec3): Vec3 | null {
    const [a, b, c, d, f, g, h, i, k] = J;
    const det = a * (f * k - g * i) - b * (d * k - g * h) + c * (d * i - f * h);
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
    const id = 1 / det;
    return {
        x: ((f * k - g * i) * e.x + (c * i - b * k) * e.y + (b * g - c * f) * e.z) * id,
        y: ((g * h - d * k) * e.x + (a * k - c * h) * e.y + (c * d - a * g) * e.z) * id,
        z: ((d * i - f * h) * e.x + (b * h - a * i) * e.y + (a * f - b * d) * e.z) * id,
    };
}

export interface ShootOptions {
    offsets?: Float64Array;
    schedule?: GravitySchedule;
    /** Reject iterates whose centroid path fails this test. */
    pathOk?: (path: Float32Array) => boolean;
    fixedPointIters?: number;
    newtonIters?: number;
}

/**
 * Fixed-T shooting: fixed-point iterations v += e/a (exact in uniform gravity), then Newton
 * with a finite-difference Jacobian and backtracking. Only iterates that reduce the miss (and
 * pass `pathOk`) are accepted. Returns the best v0 and its miss distance.
 */
export function shoot(
    start: Vec3,
    target: Vec3,
    steps: number,
    guess: Vec3,
    opts: ShootOptions = {},
): { v0: Vec3; error: number } {
    const { offsets, pathOk, schedule } = opts;
    const fpIters = opts.fixedPointIters ?? 8;
    const nIters = opts.newtonIters ?? 3;
    const { a } = uniformCoefficients(steps);
    const evalv = (v: Vec3) => {
        const r = rollout(start, v, steps, { offsets, schedule, record: !!pathOk });
        const e = sub(target, r.pos);
        let err = norm(e);
        if (!Number.isFinite(err) || (pathOk && !pathOk(r.path!))) err = Infinity;
        return { r, e, err };
    };
    let v = { ...guess };
    let cur = evalv(v);
    let best = { v0: { ...v }, error: cur.err };
    for (let it = 0; it < fpIters && cur.err > 1e-4 && Number.isFinite(cur.err); it++) {
        const nv = { x: v.x + cur.e.x / a, y: v.y + cur.e.y / a, z: v.z + cur.e.z / a };
        const nx = evalv(nv);
        if (!(nx.err < cur.err)) break; // left the basin: hand over to Newton
        v = nv;
        cur = nx;
        best = { v0: { ...v }, error: cur.err };
    }
    const eps = 1e-3;
    const comps: (keyof Vec3)[] = ["x", "y", "z"];
    for (let it = 0; it < nIters && cur.err > 1e-4 && Number.isFinite(cur.err); it++) {
        const J: number[] = new Array(9);
        for (let c = 0; c < 3; c++) {
            const vp = { ...v };
            vp[comps[c]] += eps;
            const rp = rollout(start, vp, steps, { offsets, schedule }).pos;
            J[c] = (rp.x - cur.r.pos.x) / eps;
            J[3 + c] = (rp.y - cur.r.pos.y) / eps;
            J[6 + c] = (rp.z - cur.r.pos.z) / eps;
        }
        const dv = solve3(J, cur.e);
        if (!dv) break;
        let step = 1;
        let accepted = false;
        for (let ls = 0; ls < 6; ls++) {
            const nv = { x: v.x + dv.x * step, y: v.y + dv.y * step, z: v.z + dv.z * step };
            const nx = evalv(nv);
            if (nx.err < cur.err) {
                v = nv;
                cur = nx;
                accepted = true;
                break;
            }
            step *= 0.5;
        }
        if (!accepted) break;
        best = { v0: { ...v }, error: cur.err };
    }
    return best;
}

function makePlan(
    start: Vec3,
    target: Vec3,
    v0: Vec3,
    steps: number,
    method: JumpPlan["method"],
    startFace: FaceId,
    landFace: FaceId,
    attempt: number,
    offsets: Float64Array | undefined,
    gravity: GravitySchedule | undefined,
): JumpPlan {
    const r = rollout(start, v0, steps, { offsets: gravity ? undefined : offsets, schedule: gravity, record: true });
    return {
        kind: "jump",
        start: { ...start },
        target: { ...target },
        v0,
        steps,
        T: steps * DT,
        method,
        gravity,
        error: dist(r.pos, target),
        path: r.path!,
        startFace,
        landFace,
        landingRatio: landingRatio(r.vel, FACE_FRAMES[landFace].n),
        attempt,
    };
}

/** Hop height above the higher endpoint for a planar distance, per retry attempt. */
const hopFor = (planar: number, attempt: number) =>
    Math.min(Math.max(0.35 + 0.4 * planar, 0.45), 3.5) * Math.pow(1.4, attempt);

/**
 * Exact discrete-integrator solution in the uniform gravity -G*n of a face, for a hop of
 * height `hop` above the higher endpoint.
 */
export function closedForm(start: Vec3, target: Vec3, n: Vec3, hop: number): { v0: Vec3; steps: number } {
    const h0 = start.x * n.x + start.y * n.y + start.z * n.z;
    const h1 = target.x * n.x + target.y * n.y + target.z * n.z;
    const apex = Math.max(h0, h1) + hop;
    const T = Math.sqrt((2 * (apex - h0)) / G) + Math.sqrt((2 * (apex - h1)) / G);
    const steps = Math.max(8, Math.round(T / DT));
    const { a, b } = uniformCoefficients(steps);
    const d = sub(target, start);
    const gx = -G * n.x, gy = -G * n.y, gz = -G * n.z;
    return { v0: { x: (d.x - b * gx) / a, y: (d.y - b * gy) / a, z: (d.z - b * gz) / a }, steps };
}

/**
 * Unfold a point of face `t` into the plane of adjacent face `s` by rotating it 90 degrees
 * about their shared gravity-core edge axis. Gives an arc-length-like distance across an edge.
 */
export function unfold(p: Vec3, s: FaceId, t: FaceId): Vec3 {
    const ns = FACE_FRAMES[s].n;
    const nt = FACE_FRAMES[t].n;
    const ps = p.x * ns.x + p.y * ns.y + p.z * ns.z;
    const pt = p.x * nt.x + p.y * nt.y + p.z * nt.z;
    const ks = CORE + (pt - CORE) - ps;
    const kt = CORE + (CORE - ps) - pt;
    return { x: p.x + ns.x * ks + nt.x * kt, y: p.y + ns.y * ks + nt.y * kt, z: p.z + ns.z * ks + nt.z * kt };
}

function planarDistance(a: Vec3, b: Vec3, n: Vec3): number {
    const d = sub(b, a);
    const dn = d.x * n.x + d.y * n.y + d.z * n.z;
    return Math.hypot(d.x - dn * n.x, d.y - dn * n.y, d.z - dn * n.z);
}

function planSameFace(start: Vec3, target: Vec3, face: FaceId, ctx: JumpContext): JumpPlan | JumpFail {
    const n = FACE_FRAMES[face].n;
    const planar = planarDistance(start, target, n);
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const cf = closedForm(start, target, n, hopFor(planar, attempt));
        let plan = makePlan(start, target, cf.v0, cf.steps, "closed", face, face, attempt, ctx.offsets, undefined);
        if (plan.error > SHOOT_TOL) {
            // The arc leaves the uniform region (near an edge): refine in the real field.
            const s = shoot(start, target, cf.steps, cf.v0, { offsets: ctx.offsets });
            plan = makePlan(start, target, s.v0, cf.steps, "shoot", face, face, attempt, ctx.offsets, undefined);
            if (plan.error > SHOOT_TOL) {
                // Still off: fly this hop under constant face gravity (exact).
                const sched: GravitySchedule = { from: n, to: n, t0: 0, t1: 0 };
                const v0 = solveScheduled(start, target, cf.steps, sched);
                plan = makePlan(start, target, v0, cf.steps, "scheduled", face, face, attempt, ctx.offsets, sched);
            }
        }
        if (plan.error > SHOOT_TOL) continue;
        if (!pathClear(plan.path, start, target, ctx.colliders)) continue;
        return plan;
    }
    return { kind: "fail", reason: "blocked" };
}

/** Rotation windows tried (fractions of T) for cross-face schedules. */
const WINDOWS: readonly [number, number][] = [
    [0.2, 0.55],
    [0.0, 0.4],
    [0.1, 0.45],
    [0.3, 0.65],
    [0.4, 0.75],
];
/** Cross-face flights may lengthen T a little more often than same-face hops. */
const CROSS_RETRIES = 4;
/** Flights longer than this (s) use proportionally weaker scheduled gravity (landing speed ~constant). */
const LONG_FLIGHT = 1.4;

function planCrossFace(
    start: Vec3,
    target: Vec3,
    startFace: FaceId,
    landFace: FaceId,
    ctx: JumpContext,
): JumpPlan | JumpFail {
    const ns = FACE_FRAMES[startFace].n;
    const nt = FACE_FRAMES[landFace].n;
    const D = dist(start, unfold(target, startFace, landFace));
    // Shortest flight that usually clears the edge (empirical), then +15% per retry.
    const T0 = Math.min(Math.max(0.55 + 0.1 * D, 0.9), 2.2);
    let best: JumpPlan | null = null;
    let anyClear = false;
    for (let attempt = 0; attempt <= CROSS_RETRIES; attempt++) {
        const steps = Math.max(8, Math.round((T0 * Math.pow(1.15, attempt)) / DT));
        const T = steps * DT;
        for (const [a, b] of WINDOWS) {
            const sched: GravitySchedule = { from: ns, to: nt, t0: a * T, t1: b * T, g: G * Math.min(1, LONG_FLIGHT / T) };
            const v0 = solveScheduled(start, target, steps, sched);
            const plan = makePlan(start, target, v0, steps, "scheduled", startFace, landFace, attempt, undefined, sched);
            if (plan.error > SHOOT_TOL) continue;
            if (!pathClear(plan.path, start, target, ctx.colliders)) continue;
            anyClear = true;
            if (plan.landingRatio <= MAX_LAND_RATIO) return plan;
            if (!best || plan.landingRatio < best.landingRatio) best = plan;
        }
    }
    if (best) return best;
    return { kind: "fail", reason: anyClear ? "noSolution" : "blocked" };
}

/** Distance from a point to the nearest terrain shape (ignores the big cube). */
export function shapeDistance(cols: readonly ShapeCollider[], p: Vec3): number {
    let d = Infinity;
    for (const c of cols) d = Math.min(d, sdCollider(c, p.x, p.y, p.z));
    return d;
}

/**
 * Spiral search on `face` from (u,v) for a free landing spot on flat ground
 * (no shape within `clearance`, |u|,|v| <= maxExtent, not rejected by `avoid`).
 * Returns face coords or null.
 */
export function findFreeSpot(
    cols: readonly ShapeCollider[],
    face: FaceId,
    u: number,
    v: number,
    opts: { clearance?: number; maxExtent?: number; avoid?: (face: FaceId, u: number, v: number) => boolean } = {},
): { u: number; v: number } | null {
    const clearance = opts.clearance ?? 0.75;
    const lim = opts.maxExtent ?? SAFE_EXTENT;
    const ok = (a: number, b: number) => {
        if (Math.abs(a) > lim || Math.abs(b) > lim) return false;
        if (opts.avoid?.(face, a, b)) return false;
        return shapeDistance(cols, faceToLocal(face, a, b, HALF_S)) >= clearance;
    };
    u = Math.max(-lim, Math.min(lim, u));
    v = Math.max(-lim, Math.min(lim, v));
    if (ok(u, v)) return { u, v };
    // Golden-angle spiral.
    for (let i = 1; i < 400; i++) {
        const r = 0.35 * Math.sqrt(i);
        const t = i * 2.399963;
        const a = u + r * Math.cos(t);
        const b = v + r * Math.sin(t);
        if (ok(a, b)) return { u: a, v: b };
    }
    return null;
}

/** Candidate intermediate faces (best first) with a free waypoint on each, for an opposite-face jump. */
export function viaCandidates(
    start: Vec3,
    target: Vec3,
    startFace: FaceId,
    ctx: JumpContext,
): { via: FaceId; waypoint: Vec3 }[] {
    const score = (f: FaceId) => {
        const n = FACE_FRAMES[f].n;
        return start.x * n.x + start.y * n.y + start.z * n.z + target.x * n.x + target.y * n.y + target.z * n.z;
    };
    const faces = [...ADJACENT[startFace]].sort((a, b) => score(b) - score(a));
    const mid = { x: (start.x + target.x) / 2, y: (start.y + target.y) / 2, z: (start.z + target.z) / 2 };
    const out: { via: FaceId; waypoint: Vec3 }[] = [];
    for (const via of faces) {
        const { u, v } = localToFace(via, mid);
        const spot = findFreeSpot(ctx.colliders, via, u * 0.6, v * 0.6, { avoid: ctx.avoid, clearance: 1.2 });
        if (spot) out.push({ via, waypoint: faceToLocal(via, spot.u, spot.v, HALF_S) });
    }
    return out;
}

/**
 * Solve a jump of the body centroid from `start` to `target` (target = landing centroid, i.e.
 * surface point + HALF_S along the surface normal).
 */
export function planJump(start: Vec3, target: Vec3, ctx: JumpContext): JumpResult {
    const finite = (p: Vec3) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
    if (!finite(start) || !finite(target)) return { kind: "fail", reason: "invalidTarget" };
    if (sdSceneDist(ctx.colliders, target.x, target.y, target.z) < HALF_S * 0.5) {
        return { kind: "fail", reason: "invalidTarget" };
    }
    const startFace = ctx.startFace ?? faceAtPoint(start);
    const landFace = faceAtPoint(target);
    if (landFace === startFace) return planSameFace(start, target, startFace, ctx);
    if (OPPOSITE[startFace] === landFace) {
        let fail: JumpFail = { kind: "fail", reason: "noSolution" };
        for (const via of viaCandidates(start, target, startFace, ctx)) {
            const first = planCrossFace(start, via.waypoint, startFace, via.via, ctx);
            if (first.kind === "fail") {
                fail = first;
                continue;
            }
            return { kind: "split", via: via.via, waypoint: via.waypoint, target: { ...target }, first };
        }
        return fail;
    }
    return planCrossFace(start, target, startFace, landFace, ctx);
}
