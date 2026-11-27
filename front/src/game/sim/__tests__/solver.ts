// Fairness solver (test helper): proves that a voyage can be flown without a single hit by a ship
// that respects SHIP_MAX_SPEED and SHIP_MAX_ACCEL, independently of the director's own safe line.
//
// Model: a reachable-set search over a lattice of cross-section states, stepped along the voyage.
//   positions   a grid of spacing H over the disc of radius SHIP_LIMIT - EDGE_SOFT (the ship is
//               never slowed by the soft edge in there)
//   velocities  multiples of VQ = H / STEP, |v| <= SHIP_MAX_SPEED
//   step        STEP seconds of semi-implicit Euler: v' = v + dv (each axis changes by at most one
//               quantum, and |dv| <= SHIP_MAX_ACCEL * STEP), then p' = p + v' * STEP (a whole
//               number of cells, so the lattice is exact)
//   collision   each transition is the straight segment p -> p' while the ship's arc length goes
//               from s(t) to s(t + STEP) and the obstacles drift: the closest approach in path space
//               (ds, dx, dy) is computed exactly (closed form for spheres, convex search for beams)
//               against r + SHIP_RADIUS + INFLATE
// The reachable set holds one bitmask per velocity (one 32-bit word per grid row). If it never
// becomes empty before the gate, a hit-free trajectory exists.

import { EDGE_SOFT, SHIP_LIMIT, SHIP_MAX_ACCEL, SHIP_MAX_SPEED, SHIP_RADIUS } from "../constants";
import { sectorAt } from "../sectors";
import { paceS } from "../track";
import type { Obstacle, Voyage } from "../types";

const H = 0.5;
/** Smallest step that lets a diagonal one-quantum velocity change stay within the max accel. */
const STEP = Math.ceil(Math.sqrt((H * Math.SQRT2) / SHIP_MAX_ACCEL) * 1000) / 1000;
const VQ = H / STEP;
const INFLATE = 0.05;
const DISC = SHIP_LIMIT - EDGE_SOFT;
const HALF = Math.floor(DISC / H);
const N = 2 * HALF + 1; // cells per axis (<= 32 so a row fits a word)
const QMAX = Math.floor(SHIP_MAX_SPEED / VQ);

interface Vel {
    qx: number;
    qy: number;
    /** Indices of the velocities reachable in one step from (or into) this one. */
    near: number[];
}

const VELS: Vel[] = [];
for (let qy = -QMAX; qy <= QMAX; qy++) {
    for (let qx = -QMAX; qx <= QMAX; qx++) {
        if (Math.hypot(qx, qy) * VQ <= SHIP_MAX_SPEED + 1e-9) VELS.push({ qx, qy, near: [] });
    }
}
for (const a of VELS) {
    for (let j = 0; j < VELS.length; j++) {
        const b = VELS[j];
        const dx = Math.abs(a.qx - b.qx);
        const dy = Math.abs(a.qy - b.qy);
        if (dx <= 1 && dy <= 1 && Math.hypot(dx, dy) * VQ <= SHIP_MAX_ACCEL * STEP + 1e-9) a.near.push(j);
    }
}
const NV = VELS.length;
const ZERO_V = VELS.findIndex((v) => v.qx === 0 && v.qy === 0);

/** Bit mask of the cells inside the disc, per row. */
const DISC_MASK = new Uint32Array(N);
for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
        const x = (i - HALF) * H;
        const y = (j - HALF) * H;
        if (x * x + y * y <= DISC * DISC) DISC_MASK[j] |= 1 << i;
    }
}

const cell = (k: number): number => (k - HALF) * H;

/** Closest approach of a point moving linearly, d(u) = d0 + u D for u in [0, 1], to the origin. */
function minDistLinear(d0s: number, d0x: number, d0y: number, Ds: number, Dx: number, Dy: number): number {
    const dd = Ds * Ds + Dx * Dx + Dy * Dy;
    let u = dd > 1e-12 ? -(d0s * Ds + d0x * Dx + d0y * Dy) / dd : 0;
    if (u < 0) u = 0;
    else if (u > 1) u = 1;
    const a = d0s + Ds * u;
    const b = d0x + Dx * u;
    const c = d0y + Dy * u;
    return Math.sqrt(a * a + b * b + c * c);
}

/** Distance from the point (ds, rx, ry) (relative to a beam's centre) to the beam's core segment. */
function beamDist(o: Obstacle, ds: number, rx: number, ry: number): number {
    const ca = Math.cos(o.angle);
    const sa = Math.sin(o.angle);
    const u = Math.abs(rx * ca + ry * sa);
    const w = -rx * sa + ry * ca;
    const over = u > o.len ? u - o.len : 0;
    return Math.sqrt(ds * ds + w * w + over * over);
}

/** Closest approach of the linear relative motion to the beam (convex in u: ternary search). */
function minDistBeam(o: Obstacle, d0s: number, d0x: number, d0y: number, Ds: number, Dx: number, Dy: number): number {
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 40; k++) {
        const m1 = lo + (hi - lo) / 3;
        const m2 = hi - (hi - lo) / 3;
        const f1 = beamDist(o, d0s + Ds * m1, d0x + Dx * m1, d0y + Dy * m1);
        const f2 = beamDist(o, d0s + Ds * m2, d0x + Dx * m2, d0y + Dy * m2);
        if (f1 < f2) hi = m2;
        else lo = m1;
    }
    const u = (lo + hi) / 2;
    return beamDist(o, d0s + Ds * u, d0x + Dx * u, d0y + Dy * u);
}

export interface SolveReport {
    /** True when a hit-free path exists all the way to the gate. */
    ok: boolean;
    /** Voyage time where the reachable set died (NaN when ok). */
    failT: number;
    /** Per sector: the smallest share of reachable positions seen (0..1), a "tightness" figure. */
    minShare: number[];
    steps: number;
}

/** Run the reachable-set search over the voyage, from rest at the centre at t = startT. */
export function solveVoyage(voyage: Voyage, startT = 0, startX = 0, startY = 0): SolveReport {
    let R: Uint32Array[] = [];
    let NR: Uint32Array[] = [];
    const U = new Uint32Array(N);
    const blocked: Uint32Array[] = [];
    for (let v = 0; v < NV; v++) {
        R.push(new Uint32Array(N));
        NR.push(new Uint32Array(N));
        blocked.push(new Uint32Array(N));
    }
    const i0 = Math.round(startX / H) + HALF;
    const j0 = Math.round(startY / H) + HALF;
    R[ZERO_V][j0] = 1 << i0;

    const obs = voyage.obstacles;
    let lo = 0;
    const minShare = voyage.sectors.map(() => 1);
    const total = DISC_MASK.reduce((a, m) => a + popcount(m), 0);
    let steps = 0;
    const posUnion = new Uint32Array(N);
    const active: Obstacle[] = [];

    for (let t = startT; t < voyage.gateT; t += STEP) {
        steps++;
        const s0 = paceS(t);
        const s1 = paceS(t + STEP);
        const Ds = s1 - s0;
        // Obstacles whose collision band along s overlaps this step.
        active.length = 0;
        while (lo < obs.length && obs[lo].s + obs[lo].r + SHIP_RADIUS + INFLATE + 3 < s0) lo++;
        for (let k = lo; k < obs.length; k++) {
            const o = obs[k];
            const reach = o.r + SHIP_RADIUS + INFLATE;
            if (o.s - reach > s1) {
                if (o.s - 6 > s1) break;
                continue;
            }
            if (o.s + reach < s0) continue;
            active.push(o);
        }
        for (let v = 0; v < NV; v++) blocked[v].fill(0);
        for (const o of active) {
            const reach = o.r + SHIP_RADIUS + INFLATE;
            const dt0 = t - o.tRef;
            const cx = o.x + o.vx * dt0;
            const cy = o.y + o.vy * dt0;
            const mx = o.vx * STEP;
            const my = o.vy * STEP;
            const ext = reach + (o.kind === "beam" ? o.len : 0) + Math.abs(mx) + Math.abs(my);
            for (let v = 0; v < NV; v++) {
                const vel = VELS[v];
                const px = vel.qx * H; // displacement over the step
                const py = vel.qy * H;
                const xlo = Math.max(0, Math.floor((cx - ext - Math.max(0, -px)) / H) + HALF);
                const xhi = Math.min(N - 1, Math.ceil((cx + ext + Math.max(0, px)) / H) + HALF);
                const ylo = Math.max(0, Math.floor((cy - ext - Math.max(0, -py)) / H) + HALF);
                const yhi = Math.min(N - 1, Math.ceil((cy + ext + Math.max(0, py)) / H) + HALF);
                const B = blocked[v];
                for (let j = ylo; j <= yhi; j++) {
                    for (let i = xlo; i <= xhi; i++) {
                        // End cell (i, j); the ship starts the step at (end - displacement).
                        const ex = cell(i);
                        const ey = cell(j);
                        const d0s = s0 - o.s;
                        const d0x = ex - px - cx;
                        const d0y = ey - py - cy;
                        const Dx = px - mx;
                        const Dy = py - my;
                        const d =
                            o.kind === "beam"
                                ? minDistBeam(o, d0s, d0x, d0y, Ds, Dx, Dy)
                                : minDistLinear(d0s, d0x, d0y, Ds, Dx, Dy);
                        if (d < reach) B[j] |= 1 << i;
                    }
                }
            }
        }
        // Transition: union over the velocities that can reach v', shifted by v', minus blocked.
        let any = false;
        posUnion.fill(0);
        for (let v = 0; v < NV; v++) {
            const vel = VELS[v];
            U.fill(0);
            for (const n of vel.near) {
                const Rn = R[n];
                for (let j = 0; j < N; j++) U[j] |= Rn[j];
            }
            const out = NR[v];
            out.fill(0);
            const B = blocked[v];
            for (let j = 0; j < N; j++) {
                const row = U[j];
                if (!row) continue;
                const jj = j + vel.qy;
                if (jj < 0 || jj >= N) continue;
                const shifted = vel.qx >= 0 ? row << vel.qx : row >>> -vel.qx;
                const m = shifted & DISC_MASK[jj] & ~B[jj];
                if (m) {
                    out[jj] |= m;
                    any = true;
                }
            }
            for (let j = 0; j < N; j++) posUnion[j] |= out[j];
        }
        const tmp = R;
        R = NR;
        NR = tmp;
        if (!any) return { ok: false, failT: t + STEP, minShare, steps };
        const sec = sectorAt(t);
        let count = 0;
        for (let j = 0; j < N; j++) count += popcount(posUnion[j]);
        if (active.length > 0) minShare[sec] = Math.min(minShare[sec], count / total);
    }
    return { ok: true, failT: NaN, minShare, steps };
}

function popcount(v: number): number {
    v = v - ((v >>> 1) & 0x55555555);
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export const SOLVER = { H, STEP, VQ, N, velocities: NV };
