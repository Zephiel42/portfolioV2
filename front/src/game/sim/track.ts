// The voyage's track and pace.
//
// PACE. The ship cannot change speed: the speed profile over voyage time is fixed (PACE_KNOTS, eased
// with a smoothstep between knots, rising gently through the sectors and slowing for the arrival).
// paceS(t), the arc length reached at time t, is its closed-form integral; paceTime(s) inverts it
// with a few Newton steps. Before t = 0 and after the last knot the speed is held constant, so both
// functions are defined (and strictly increasing) on the whole real line.
//
// TRACK. A smooth 3D curve generated from the seed: centripetal Catmull-Rom through control points
// placed by a mean-reverting random walk of heading (gentle turns, slow climbs and dives; it never
// loops back). The spline is sampled densely, resampled at one sample per TRACK_STEP of arc length,
// and rotation-minimizing frames (double reflection) are baked along it. frameAt() interpolates the
// table linearly and re-orthonormalises, allocation free. The curvature is bounded by
// MAX_CURVATURE: a generated curve that bends tighter is regenerated with softer turns.
//
// World convention: the track starts at the origin heading -z with up +y (three.js camera
// convention); right = tangent x up.

import { mulberry32 } from "./rng";
import type { Track, TrackFrame } from "./types";

// ── Pace ─────────────────────────────────────────────────────────────────────────────────────────

/** Speed profile knots: voyage time (s) and pace (u/s). Sector boundaries sit on knots. */
const KNOT_T = [0, 28, 58, 90, 122, 152, 166, 180];
const KNOT_V = [24, 27, 31, 35, 38, 40, 34, 22];
/** Arc length at each knot (filled below). */
const KNOT_S: number[] = [0];
for (let i = 1; i < KNOT_T.length; i++) {
    // Integral of a smoothstep ease from v0 to v1 over h is h * (v0 + v1) / 2.
    KNOT_S[i] = KNOT_S[i - 1] + ((KNOT_T[i] - KNOT_T[i - 1]) * (KNOT_V[i - 1] + KNOT_V[i])) / 2;
}
const LAST = KNOT_T.length - 1;

/** Nominal duration of the voyage (s): the ship reaches the arrival gate then. */
export const VOYAGE_DURATION = 180;

/** Pace (u/s) at voyage time t. */
export function paceSpeed(t: number): number {
    if (t <= 0) return KNOT_V[0];
    if (t >= KNOT_T[LAST]) return KNOT_V[LAST];
    let i = 0;
    while (t >= KNOT_T[i + 1]) i++;
    const x = (t - KNOT_T[i]) / (KNOT_T[i + 1] - KNOT_T[i]);
    return KNOT_V[i] + (KNOT_V[i + 1] - KNOT_V[i]) * x * x * (3 - 2 * x);
}

/** Arc length reached at voyage time t (u). */
export function paceS(t: number): number {
    if (t <= 0) return KNOT_V[0] * t;
    if (t >= KNOT_T[LAST]) return KNOT_S[LAST] + KNOT_V[LAST] * (t - KNOT_T[LAST]);
    let i = 0;
    while (t >= KNOT_T[i + 1]) i++;
    const h = KNOT_T[i + 1] - KNOT_T[i];
    const x = (t - KNOT_T[i]) / h;
    const x3 = x * x * x;
    return KNOT_S[i] + h * (KNOT_V[i] * x + (KNOT_V[i + 1] - KNOT_V[i]) * (x3 - 0.5 * x3 * x));
}

/** Voyage time at which arc length s is reached (inverse of paceS). */
export function paceTime(s: number): number {
    if (s <= 0) return s / KNOT_V[0];
    if (s >= KNOT_S[LAST]) return KNOT_T[LAST] + (s - KNOT_S[LAST]) / KNOT_V[LAST];
    let i = 0;
    while (s >= KNOT_S[i + 1]) i++;
    const h = KNOT_T[i + 1] - KNOT_T[i];
    const v0 = KNOT_V[i];
    const dv = KNOT_V[i + 1] - v0;
    const target = (s - KNOT_S[i]) / h;
    // Newton on f(x) = v0 x + dv (x^3 - x^4 / 2) - target; f' = v0 + dv (3x^2 - 2x^3) > 0.
    let x = target / (0.5 * (v0 + KNOT_V[i + 1]));
    for (let k = 0; k < 8; k++) {
        const x2 = x * x;
        const f = v0 * x + dv * (x2 * x - 0.5 * x2 * x2) - target;
        const df = v0 + dv * (3 * x2 - 2 * x2 * x);
        x -= f / df;
        if (x < 0) x = 0;
        else if (x > 1) x = 1;
    }
    return KNOT_T[i] + x * h;
}

/** Arc length of the arrival gate. */
export const GATE_S = paceS(VOYAGE_DURATION);
/** Track length: the gate plus room for the outro and the view distance beyond it. */
export const TRACK_LENGTH = Math.ceil(paceS(VOYAGE_DURATION + 15) + 400);

// ── Track ────────────────────────────────────────────────────────────────────────────────────────

/** Arc-length spacing of the baked frame table (u). */
export const TRACK_STEP = 1;
/** Max curvature of the centre line (1/u): a turning radius of at least 220 u. */
export const MAX_CURVATURE = 1 / 220;

/** Track plus diagnostics (the Sim contract only exposes `Track`). */
export interface VoyageTrack extends Track {
    readonly seed: number;
    /** Max curvature measured on the baked table (1/u), <= MAX_CURVATURE. */
    readonly maxCurvature: number;
}

/** Floats per baked sample: position, tangent, up (right is rebuilt as tangent x up). */
const STRIDE = 9;

/** Centripetal knot interval: |p[k] - p[j]|^0.5. */
function knot(p: Float64Array, j: number, k: number): number {
    const dx = p[k] - p[j];
    const dy = p[k + 1] - p[j + 1];
    const dz = p[k + 2] - p[j + 2];
    return Math.sqrt(Math.sqrt(dx * dx + dy * dy + dz * dz));
}

/** Centripetal Catmull-Rom (alpha = 0.5) point between p1 and p2 at u in [0, 1], into out[o..o+2]. */
function catmullRom(p: Float64Array, i: number, u: number, out: Float64Array, o: number): void {
    // Control points i-1, i, i+1, i+2 (xyz triples).
    const a = (i - 1) * 3;
    const b = i * 3;
    const c = (i + 1) * 3;
    const d = (i + 2) * 3;
    const t0 = 0;
    const t1 = t0 + knot(p, a, b);
    const t2 = t1 + knot(p, b, c);
    const t3 = t2 + knot(p, c, d);
    const t = t1 + (t2 - t1) * u;
    for (let k = 0; k < 3; k++) {
        const P0 = p[a + k];
        const P1 = p[b + k];
        const P2 = p[c + k];
        const P3 = p[d + k];
        const A1 = ((t1 - t) * P0 + (t - t0) * P1) / (t1 - t0);
        const A2 = ((t2 - t) * P1 + (t - t1) * P2) / (t2 - t1);
        const A3 = ((t3 - t) * P2 + (t - t2) * P3) / (t3 - t2);
        const B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0);
        const B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1);
        out[o + k] = ((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1);
    }
}

/** Control points of a gentle track: a mean-reverting walk of yaw and pitch. */
function controlPoints(seed: number, length: number, soften: number): Float64Array {
    const rng = mulberry32(seed ^ 0x7a3c91d5);
    const pts: number[] = [0, 0, 150, 0, 0, 0]; // one point behind the start, then the start
    let x = 0;
    let y = 0;
    let z = 0;
    let yaw = 0;
    let pitch = 0;
    let total = 0;
    for (let i = 0; total < length + 700; i++) {
        const seg = rng.range(150, 210);
        if (i >= 2) {
            // The departure starts straight; then gentle turns that always drift back to -z, so the
            // track never loops onto itself, and slow climbs and dives.
            yaw = 0.55 * yaw + rng.range(-0.5, 0.5) * soften;
            pitch = 0.45 * pitch + rng.range(-0.16, 0.16) * soften;
        }
        x += Math.sin(yaw) * Math.cos(pitch) * seg;
        y += Math.sin(pitch) * seg;
        z -= Math.cos(yaw) * Math.cos(pitch) * seg;
        pts.push(x, y, z);
        total += seg;
    }
    return Float64Array.from(pts);
}

/** Densely sample the spline and resample it at uniform arc length; returns positions (xyz). */
function resample(ctrl: Float64Array, length: number): Float64Array {
    const segs = ctrl.length / 3 - 3; // segments between control points 1 .. n-2
    const SUB = 96;
    const n = Math.floor(length / TRACK_STEP) + 1;
    const out = new Float64Array(n * 3);
    const prev = new Float64Array(3);
    const cur = new Float64Array(3);
    catmullRom(ctrl, 1, 0, prev, 0);
    out[0] = prev[0];
    out[1] = prev[1];
    out[2] = prev[2];
    let acc = 0; // arc length at `prev`
    let k = 1; // next output sample
    for (let i = 1; i <= segs && k < n; i++) {
        for (let j = 1; j <= SUB && k < n; j++) {
            catmullRom(ctrl, i, j / SUB, cur, 0);
            const dx = cur[0] - prev[0];
            const dy = cur[1] - prev[1];
            const dz = cur[2] - prev[2];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            while (k < n && acc + d >= k * TRACK_STEP) {
                const f = d > 0 ? (k * TRACK_STEP - acc) / d : 0;
                out[k * 3] = prev[0] + dx * f;
                out[k * 3 + 1] = prev[1] + dy * f;
                out[k * 3 + 2] = prev[2] + dz * f;
                k++;
            }
            acc += d;
            prev[0] = cur[0];
            prev[1] = cur[1];
            prev[2] = cur[2];
        }
    }
    if (k < n) throw new Error("track: control points too short");
    return out;
}

/** Bake tangents and rotation-minimizing up vectors; returns the table and its max curvature. */
function bake(pos: Float64Array): { table: Float64Array; maxCurvature: number } {
    const n = pos.length / 3;
    const table = new Float64Array(n * STRIDE);
    // Tangents: central differences (one-sided at the ends).
    for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1) * 3;
        const b = Math.min(n - 1, i + 1) * 3;
        let tx = pos[b] - pos[a];
        let ty = pos[b + 1] - pos[a + 1];
        let tz = pos[b + 2] - pos[a + 2];
        const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
        tx /= l;
        ty /= l;
        tz /= l;
        const o = i * STRIDE;
        table[o] = pos[i * 3];
        table[o + 1] = pos[i * 3 + 1];
        table[o + 2] = pos[i * 3 + 2];
        table[o + 3] = tx;
        table[o + 4] = ty;
        table[o + 5] = tz;
    }
    // Initial up: world +y made orthogonal to the first tangent.
    {
        const tx = table[3];
        const ty = table[4];
        const tz = table[5];
        let ux = -ty * tx;
        let uy = 1 - ty * ty;
        let uz = -ty * tz;
        const l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
        ux /= l;
        uy /= l;
        uz /= l;
        table[6] = ux;
        table[7] = uy;
        table[8] = uz;
    }
    // Double reflection (Wang, Juttler, Zheng, Liu 2008): rotation-minimizing propagation of `up`.
    let maxCurvature = 0;
    for (let i = 0; i < n - 1; i++) {
        const o = i * STRIDE;
        const q = o + STRIDE;
        const v1x = table[q] - table[o];
        const v1y = table[q + 1] - table[o + 1];
        const v1z = table[q + 2] - table[o + 2];
        const c1 = v1x * v1x + v1y * v1y + v1z * v1z;
        let ux = table[o + 6];
        let uy = table[o + 7];
        let uz = table[o + 8];
        let tx = table[o + 3];
        let ty = table[o + 4];
        let tz = table[o + 5];
        if (c1 > 1e-12) {
            const ku = (2 / c1) * (v1x * ux + v1y * uy + v1z * uz);
            ux -= ku * v1x;
            uy -= ku * v1y;
            uz -= ku * v1z;
            const kt = (2 / c1) * (v1x * tx + v1y * ty + v1z * tz);
            tx -= kt * v1x;
            ty -= kt * v1y;
            tz -= kt * v1z;
        }
        const v2x = table[q + 3] - tx;
        const v2y = table[q + 4] - ty;
        const v2z = table[q + 5] - tz;
        const c2 = v2x * v2x + v2y * v2y + v2z * v2z;
        if (c2 > 1e-12) {
            const k = (2 / c2) * (v2x * ux + v2y * uy + v2z * uz);
            ux -= k * v2x;
            uy -= k * v2y;
            uz -= k * v2z;
        }
        // Re-orthonormalise against the next tangent (kills float drift over thousands of samples).
        const nt = table[q + 3] * ux + table[q + 4] * uy + table[q + 5] * uz;
        ux -= nt * table[q + 3];
        uy -= nt * table[q + 4];
        uz -= nt * table[q + 5];
        const l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
        table[q + 6] = ux / l;
        table[q + 7] = uy / l;
        table[q + 8] = uz / l;
        // Curvature |dT/ds| between neighbouring samples.
        const dx = table[q + 3] - table[o + 3];
        const dy = table[q + 4] - table[o + 4];
        const dz = table[q + 5] - table[o + 5];
        const kappa = Math.sqrt(dx * dx + dy * dy + dz * dz) / TRACK_STEP;
        if (kappa > maxCurvature) maxCurvature = kappa;
    }
    return { table, maxCurvature };
}

/**
 * Generate the track for a seed (deterministic). `length` is the arc length covered by the baked
 * table (TRACK_LENGTH for a voyage); frames beyond it are extrapolated along the end tangent.
 */
export function createTrack(seed: number, length: number = TRACK_LENGTH): VoyageTrack {
    let soften = 1;
    let baked = bake(resample(controlPoints(seed, length, soften), length));
    for (let tries = 0; baked.maxCurvature > MAX_CURVATURE && tries < 12; tries++) {
        soften *= 0.8;
        baked = bake(resample(controlPoints(seed, length, soften), length));
    }
    if (baked.maxCurvature > MAX_CURVATURE) {
        // Unreachable in practice (soften -> 0 is a straight line); keep the guarantee anyway.
        baked = bake(resample(controlPoints(seed, length, 0), length));
    }
    const table = baked.table;
    const last = table.length / STRIDE - 1;
    const tableLength = last * TRACK_STEP;

    return {
        seed,
        length: tableLength,
        maxCurvature: baked.maxCurvature,
        frameAt(s: number, out: TrackFrame): TrackFrame {
            let i: number;
            let f: number;
            let extra = 0; // distance past an end, extrapolated along the end tangent
            if (!(s > 0)) {
                i = 0;
                f = 0;
                extra = Number.isFinite(s) ? s : 0;
            } else if (s >= tableLength) {
                i = last - 1;
                f = 1;
                extra = s - tableLength;
            } else {
                const u = s / TRACK_STEP;
                i = Math.min(last - 1, Math.floor(u));
                f = u - i;
            }
            const a = i * STRIDE;
            const b = a + STRIDE;
            const g = 1 - f;
            let tx = table[a + 3] * g + table[b + 3] * f;
            let ty = table[a + 4] * g + table[b + 4] * f;
            let tz = table[a + 5] * g + table[b + 5] * f;
            let l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
            tx /= l;
            ty /= l;
            tz /= l;
            let ux = table[a + 6] * g + table[b + 6] * f;
            let uy = table[a + 7] * g + table[b + 7] * f;
            let uz = table[a + 8] * g + table[b + 8] * f;
            const d = ux * tx + uy * ty + uz * tz;
            ux -= d * tx;
            uy -= d * ty;
            uz -= d * tz;
            l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
            ux /= l;
            uy /= l;
            uz /= l;
            out.px = table[a] * g + table[b] * f + tx * extra;
            out.py = table[a + 1] * g + table[b + 1] * f + ty * extra;
            out.pz = table[a + 2] * g + table[b + 2] * f + tz * extra;
            out.tx = tx;
            out.ty = ty;
            out.tz = tz;
            out.ux = ux;
            out.uy = uy;
            out.uz = uz;
            // right = tangent x up
            out.rx = ty * uz - tz * uy;
            out.ry = tz * ux - tx * uz;
            out.rz = tx * uy - ty * ux;
            return out;
        },
    };
}

/** A zeroed frame (allocate once, reuse with frameAt). */
export const newFrame = (): TrackFrame => ({ px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 });

const bendA = newFrame();
const bendB = newFrame();

/**
 * Bend of the track at s, in its own frame (1/u): x > 0 when it turns right, y > 0 when it turns up.
 * For the camera roll / banking into curves. Allocation free; returns `out`.
 */
export function trackBend(track: Track, s: number, out: { x: number; y: number }): { x: number; y: number } {
    const h = 4;
    track.frameAt(s - h, bendA);
    track.frameAt(s + h, bendB);
    const dx = (bendB.tx - bendA.tx) / (2 * h);
    const dy = (bendB.ty - bendA.ty) / (2 * h);
    const dz = (bendB.tz - bendA.tz) / (2 * h);
    track.frameAt(s, bendA);
    out.x = dx * bendA.rx + dy * bendA.ry + dz * bendA.rz;
    out.y = dx * bendA.ux + dy * bendA.uy + dz * bendA.uz;
    return out;
}
