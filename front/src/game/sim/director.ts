// The voyage director: generates the whole Voyage (obstacles, pickups, gate) deterministically from a
// seed. The default seed gives the curated voyage, identical on every run.
//
// HOW IT STAYS FAIR. The director first lays a SAFE LINE: a path through the cross-section over
// voyage time, made of keyframes joined by smoothstep moves whose peak speed and acceleration stay
// well under the ship's limits (LINE_SPEED / LINE_ACCEL, about half of SHIP_MAX_SPEED /
// SHIP_MAX_ACCEL), and that never strays near the disc edge. Every hazard is then placed so that it
// keeps a clearance of (r + SHIP_RADIUS + margin) from the line over its whole collision window, in
// path space (ds, dx, dy), drift included. Hazards only collide at their own arc length, and the
// pace is fixed (tRef = paceTime(s)), so moving hazards are fully deterministic relative to the ship.
// The fairness tests prove the result with a reachable-set solver, and the autopilot flies the line.
//
// PACING. Patterns follow each other with breathers in between; density rises and margins and
// breathers shrink with the voyage (difficulty 0 -> 1 over the first five sectors), the arrival thins
// out, and the last seconds are a clear run-up to the gate.
//   scatter  random rocks (boulders in the belt; drifting debris in the wreck; a drifting ice flow in
//            the comet tail) around a wandering line
//   row      a bar of rocks across the disc with a gap where the line passes
//   wall     a wall of rocks covering the disc, with a hole on the line
//   slalom   half walls alternating sides: weave left, right, left...
//   squeeze  rings of rocks around the edge: keep to the centre
//   meteors  burning rocks crossing the track, timed to pass just in front of (or behind) the ship
//   beams    long girders across the track, some sweeping sideways
// Crystal trails follow the safe line (through gaps and holes, along slaloms, in breathers); about
// three shields and two magnets sit on it in breathers after the harder stretches.

import { DEFAULT_SEED, SHIP_RADIUS, TRACK_RADIUS } from "./constants";
import { lateralDistance } from "./collide";
import { mulberry32, type Rng } from "./rng";
import { SECTOR_TIMES, buildSectors, sectorAt } from "./sectors";
import { GATE_S, VOYAGE_DURATION, paceS, paceSpeed } from "./track";
import type { Obstacle, ObstacleKind, Pickup, PickupKind, Voyage } from "./types";

// ── Safe line ────────────────────────────────────────────────────────────────────────────────────

/** The line stays within this radius (u), clear of the soft edge band. */
export const LINE_RADIUS = 4.2;
/** Line limits at difficulty 0 and 1: peak speed (u/s) and peak acceleration (u/s^2). */
export const LINE_SPEED = [5, 8] as const;
export const LINE_ACCEL = [14, 26] as const;

/** Safe-line sample: position, velocity and acceleration in the cross-section. */
export interface LinePoint {
    x: number;
    y: number;
    vx: number;
    vy: number;
    ax: number;
    ay: number;
}

export const newLinePoint = (): LinePoint => ({ x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0 });

/** The generated voyage plus the director's safe line (not part of the shared contract). */
export interface VoyagePlan extends Voyage {
    /** Safe-line keyframes (time, x, y), joined by smoothstep moves. */
    readonly lineT: Float64Array;
    readonly lineX: Float64Array;
    readonly lineY: Float64Array;
    /** Largest obstacle radius (u): bounds the collision window along s. */
    readonly maxR: number;
    /** Margin kept between the line and every hazard surface beyond the ship's radius (min, u). */
    readonly minMargin: number;
}

/** Evaluate keyframes (T, X, Y)[0..n) at time t into out (allocation free). */
function evalLine(T: ArrayLike<number>, X: ArrayLike<number>, Y: ArrayLike<number>, n: number, t: number, out: LinePoint): LinePoint {
    out.vx = out.vy = out.ax = out.ay = 0;
    if (n === 0) {
        out.x = out.y = 0;
        return out;
    }
    if (!(t > T[0])) {
        out.x = X[0];
        out.y = Y[0];
        return out;
    }
    if (t >= T[n - 1]) {
        out.x = X[n - 1];
        out.y = Y[n - 1];
        return out;
    }
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (T[mid] <= t) lo = mid;
        else hi = mid;
    }
    const h = T[hi] - T[lo];
    const u = (t - T[lo]) / h;
    const dx = X[hi] - X[lo];
    const dy = Y[hi] - Y[lo];
    const e = u * u * (3 - 2 * u);
    const de = (6 * u * (1 - u)) / h;
    const dde = (6 - 12 * u) / (h * h);
    out.x = X[lo] + dx * e;
    out.y = Y[lo] + dy * e;
    out.vx = dx * de;
    out.vy = dy * de;
    out.ax = dx * dde;
    out.ay = dy * dde;
    return out;
}

/**
 * The safe line of a voyage at time t (position, velocity, acceleration), into out. For a Voyage
 * that did not come from createVoyage (no line), it is the centre line. Allocation free.
 */
export function lineAt(voyage: Voyage, t: number, out: LinePoint): LinePoint {
    const plan = voyage as Partial<VoyagePlan>;
    if (!plan.lineT || !plan.lineX || !plan.lineY) return evalLine(EMPTY, EMPTY, EMPTY, 0, t, out);
    return evalLine(plan.lineT, plan.lineX, plan.lineY, plan.lineT.length, t, out);
}
const EMPTY = new Float64Array(0);

// ── Sector styles ────────────────────────────────────────────────────────────────────────────────

type PatternId = "scatter" | "row" | "wall" | "slalom" | "squeeze" | "meteors" | "beams";

interface Style {
    /** Pattern weights, in PATTERNS order. */
    weights: readonly number[];
    /** Obstacle density multiplier. */
    density: number;
    /** Kind used for scatters, walls, rows, slaloms and rings. */
    kind: ObstacleKind;
    /** Radius range of that kind. */
    r: readonly [number, number];
    /** Scatter: share of boulders (belt) and of beams (wreck girders). */
    boulders: number;
    girders: number;
}

const PATTERNS: readonly PatternId[] = ["scatter", "row", "wall", "slalom", "squeeze", "meteors", "beams"];
/** Each sector opens with its signature pattern (the departure then shows a row: the tutorial). */
const SIGNATURE: readonly PatternId[] = ["scatter", "scatter", "scatter", "scatter", "meteors", "scatter"];

// weights:                  scat row wall slal sque mete beam
const STYLES: readonly Style[] = [
    { weights: [3, 2, 0, 0, 0, 0, 0], density: 0.55, kind: "rock", r: [0.8, 1.1], boulders: 0, girders: 0 }, // departure
    { weights: [3, 2, 1, 2, 0, 0, 0], density: 0.85, kind: "rock", r: [0.55, 0.9], boulders: 0, girders: 0 }, // nebula
    { weights: [2, 1, 2, 2, 1, 0, 0], density: 1, kind: "rock", r: [0.8, 1.25], boulders: 0.2, girders: 0 }, // belt
    { weights: [3, 0, 1, 0, 1, 0, 3], density: 1, kind: "debris", r: [0.8, 1.3], boulders: 0, girders: 0.15 }, // wreck
    { weights: [3, 0, 0, 1, 1, 3, 0], density: 1, kind: "ice", r: [0.7, 1.2], boulders: 0, girders: 0 }, // comets
    { weights: [1, 0, 0, 0, 0, 0, 0], density: 0.45, kind: "rock", r: [0.7, 1.0], boulders: 0, girders: 0 }, // arrival
];

/** Hazards stop here; the line then glides to the centre for the gate run-up. */
export const ARRIVAL_CLEAR_T = 166;
const RUNUP_T = 172;
/** First hazards (the intro shows the sector title and a hint first). */
const FIRST_T = 4;
/** Special pickups: earliest times for the shields and the magnets. */
const SHIELD_TIMES = [64, 112, 146];
const MAGNET_TIMES = [44, 128];

// ── Generation state ─────────────────────────────────────────────────────────────────────────────

interface MutObstacle {
    id: number;
    kind: ObstacleKind;
    s: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    tRef: number;
    r: number;
    len: number;
    angle: number;
    seed: number;
    spin: number;
}

interface MutPickup {
    id: number;
    kind: PickupKind;
    s: number;
    x: number;
    y: number;
}

interface Gen {
    rng: Rng;
    keyT: number[];
    keyX: number[];
    keyY: number[];
    obs: MutObstacle[];
    picks: MutPickup[];
    /** Conflict checks run against obstacles from this index on (recent patterns only). */
    checkFrom: number;
    /** Difficulty 0..1, margin (u), line limits of the current pattern. */
    d: number;
    margin: number;
    vl: number;
    al: number;
    style: Style;
    minMargin: number;
    specials: { t: number; kind: PickupKind }[];
    lastPickT: number;
    lp: LinePoint;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function line(g: Gen, t: number): LinePoint {
    return evalLine(g.keyT, g.keyX, g.keyY, g.keyT.length, t, g.lp);
}
const lastT = (g: Gen): number => g.keyT[g.keyT.length - 1];
const lastX = (g: Gen): number => g.keyX[g.keyX.length - 1];
const lastY = (g: Gen): number => g.keyY[g.keyY.length - 1];

/** Shortest smoothstep move time for a distance under the current line limits. */
function moveTime(g: Gen, dist: number): number {
    return Math.max((1.5 * dist) / g.vl, Math.sqrt((6 * dist) / g.al));
}

/**
 * Add a key: the line moves from the last key to (x, y), arriving at time t. The point is pulled
 * into LINE_RADIUS, then towards the last key if the move would break the line limits.
 */
function moveTo(g: Gen, t: number, x: number, y: number): void {
    const t0 = lastT(g);
    if (!(t > t0 + 1e-6)) return;
    const r = Math.hypot(x, y);
    if (r > LINE_RADIUS) {
        x *= LINE_RADIUS / r;
        y *= LINE_RADIUS / r;
    }
    const h = t - t0;
    const x0 = lastX(g);
    const y0 = lastY(g);
    const dist = Math.hypot(x - x0, y - y0);
    const max = Math.min((g.vl * h) / 1.5, (g.al * h * h) / 6);
    if (dist > max) {
        x = x0 + ((x - x0) * max) / dist;
        y = y0 + ((y - y0) * max) / dist;
    }
    g.keyT.push(t);
    g.keyX.push(x);
    g.keyY.push(y);
}

/** Hold the current point until time t. */
const hold = (g: Gen, t: number): void => moveTo(g, t, lastX(g), lastY(g));

/** Random point in a disc of radius `radius` (uniform by area). */
function discPoint(rng: Rng, radius: number, out: { x: number; y: number }): { x: number; y: number } {
    const a = rng.range(0, Math.PI * 2);
    const r = radius * Math.sqrt(rng.next());
    out.x = Math.cos(a) * r;
    out.y = Math.sin(a) * r;
    return out;
}
const tmp = { x: 0, y: 0 };

// ── Obstacles ────────────────────────────────────────────────────────────────────────────────────

/** True when the line keeps (r + ship + margin) from the obstacle over its collision window. */
function clearOfLine(g: Gen, o: MutObstacle): boolean {
    const reach = o.r + SHIP_RADIUS + g.margin;
    const w = reach / paceSpeed(o.tRef) + 0.02;
    if (o.tRef + w > lastT(g)) return false; // the line there is not laid yet
    for (let j = 0; j <= 10; j++) {
        const tau = o.tRef + w * (j / 5 - 1);
        const ds = paceS(tau) - o.s;
        const p = line(g, tau);
        const lat = lateralDistance(o as Obstacle, tau, p.x, p.y);
        if (ds * ds + lat * lat < reach * reach) return false;
    }
    return true;
}

/**
 * Whether two obstacles would visibly interpenetrate. Static (or co-moving) pairs need their
 * path-space distance; a moving pair needs to be apart along s (their lateral paths may cross).
 */
function conflicts(a: MutObstacle, b: MutObstacle): boolean {
    const gap = 0.25;
    const ds = Math.abs(a.s - b.s);
    const reach = a.r + b.r + gap;
    if (ds >= reach) return false;
    const comoving = Math.abs(a.vx - b.vx) < 1e-9 && Math.abs(a.vy - b.vy) < 1e-9;
    if (!comoving) return true;
    if (a.kind === "beam" && b.kind === "beam") return true;
    // Distance at a common time (relative positions are constant for co-moving pairs).
    const t = a.tRef;
    const sphere = a.kind === "beam" ? b : a;
    const other = sphere === a ? b : a;
    const sx = sphere.x + sphere.vx * (t - sphere.tRef);
    const sy = sphere.y + sphere.vy * (t - sphere.tRef);
    const lat = lateralDistance(other as Obstacle, t, sx, sy);
    return ds * ds + lat * lat < reach * reach;
}

/** Validate and add an obstacle; returns false (and adds nothing) when it does not fit. */
function addObstacle(
    g: Gen,
    kind: ObstacleKind,
    t: number,
    x: number,
    y: number,
    r: number,
    vx = 0,
    vy = 0,
    len = 0,
    angle = 0,
): boolean {
    const o: MutObstacle = { id: 0, kind, s: paceS(t), x, y, vx, vy, tRef: t, r, len, angle, seed: 0, spin: 0 };
    // Must reach into the disc at its passing time (beyond it is scenery).
    if (lateralDistance(o as Obstacle, t, 0, 0) - r > TRACK_RADIUS - 0.2) return false;
    if (!clearOfLine(g, o)) return false;
    for (let i = g.checkFrom; i < g.obs.length; i++) if (conflicts(o, g.obs[i])) return false;
    const rng = g.rng;
    o.seed = rng.int(0, 0x7fffffff);
    o.spin =
        kind === "boulder" ? rng.range(0.08, 0.3) : kind === "debris" ? rng.range(0.5, 1.8) : kind === "beam" ? rng.range(0.05, 0.25) : rng.range(0.25, 1.2);
    g.obs.push(o);
    return true;
}

const radius = (g: Gen, kind: ObstacleKind): number =>
    kind === "boulder" ? g.rng.range(1.6, 2.3) : kind === "meteor" ? g.rng.range(0.6, 1.0) : g.rng.range(g.style.r[0], g.style.r[1]);

/**
 * Rocks on a jittered hex grid over the disc at time t (sizes and depths varied), keeping only cells accepted by `keep`
 * (x, y relative to the disc centre). Each rock is validated against the line, so holes around the
 * line point open by themselves.
 */
function gridRocks(g: Gen, t: number, keep: (x: number, y: number) => boolean): void {
    const rng = g.rng;
    const kind = g.style.kind;
    const rNom = (g.style.r[0] + g.style.r[1]) / 2;
    // Gaps between neighbours below the ship's diameter (they block); jitter only opens a few.
    const sp = 2 * rNom + 1.3;
    const rot = rng.range(0, Math.PI);
    const ox = rng.range(0, sp);
    const oy = rng.range(0, sp);
    const ca = Math.cos(rot);
    const sa = Math.sin(rot);
    const reach = TRACK_RADIUS - 0.4;
    const n = Math.ceil(reach / sp) + 2;
    for (let j = -n; j <= n; j++) {
        for (let i = -n; i <= n; i++) {
            const gx = (i + (j & 1) * 0.5) * sp + ox - sp / 2;
            const gy = j * sp * 0.8660254 + oy - sp / 2;
            const x = gx * ca - gy * sa + rng.range(-0.35, 0.35);
            const y = gx * sa + gy * ca + rng.range(-0.35, 0.35);
            if (x * x + y * y > reach * reach || !keep(x, y)) continue;
            // Mixed sizes, and staggered in depth along the track (about +-1.3 u): seen from the chase
            // camera a wall reads as a natural cluster, not a regular grid of identical rocks.
            const r = rNom * rng.range(0.8, 1.2);
            addObstacle(g, kind, t + rng.range(-0.045, 0.045), x, y, r);
        }
    }
}

// ── Pickups ──────────────────────────────────────────────────────────────────────────────────────

function addPickup(g: Gen, kind: PickupKind, t: number): void {
    if (t < g.lastPickT + 0.15 || t > lastT(g)) return;
    const p = line(g, t);
    g.picks.push({ id: 0, kind, s: paceS(t), x: p.x, y: p.y });
    g.lastPickT = t;
}

/** A trail of crystals on the line from t0 to t1, every `step` seconds. */
function trail(g: Gen, t0: number, t1: number, step: number): void {
    for (let t = t0; t <= t1 + 1e-6; t += step) addPickup(g, "crystal", t);
}

// ── Patterns ─────────────────────────────────────────────────────────────────────────────────────

/** Duration of a pattern (s) for the current difficulty. */
function durationOf(g: Gen, p: PatternId): number {
    const rng = g.rng;
    switch (p) {
        case "scatter":
            return rng.range(3.5, 5);
        case "row":
            return g.d > 0.25 && rng.next() < 0.6 ? 3.4 : 2;
        case "wall":
            return g.d > 0.35 && rng.next() < 0.6 ? 3.8 : 2.2;
        case "slalom":
            return rng.int(4, 6) * lerp(1.5, 1.15, g.d) + 0.6;
        case "squeeze":
            return rng.range(3, 4);
        case "meteors":
            return rng.range(4, 5.5);
        case "beams":
            return rng.int(3, 5) * lerp(1.45, 1.05, g.d) + 0.6;
    }
}

/** Preferred entry point of a pattern. */
function entryOf(g: Gen, p: PatternId, out: { x: number; y: number }): { x: number; y: number } {
    return discPoint(g.rng, p === "squeeze" ? 1 : 3.6, out);
}

function patternScatter(g: Gen, t0: number, dur: number): void {
    const rng = g.rng;
    const t1 = t0 + dur;
    moveTo(g, t0 + dur * 0.5, discPoint(rng, 3.8, tmp).x, tmp.y);
    moveTo(g, t1, discPoint(rng, 3.8, tmp).x, tmp.y);
    const st = g.style;
    // Drift: debris tumble on their own; comet ice flows together.
    const flowA = rng.range(0, Math.PI * 2);
    const flowV = st.kind === "ice" ? rng.range(0.6, 1.4) : 0;
    const rate = lerp(1.5, 5.8, g.d) * st.density;
    const count = Math.round(rate * dur);
    for (let k = 0; k < count; k++) {
        for (let tries = 0; tries < 8; tries++) {
            const t = rng.range(t0 + 0.15, t1 - 0.3);
            discPoint(rng, TRACK_RADIUS + 0.3, tmp);
            if (st.girders > 0 && rng.next() < st.girders) {
                const a = rng.range(0, Math.PI);
                if (addObstacle(g, "beam", t, tmp.x, tmp.y, 0.45, 0, 0, rng.range(2.5, 4.5), a)) break;
                continue;
            }
            const kind: ObstacleKind = st.boulders > 0 && rng.next() < st.boulders ? "boulder" : st.kind;
            let vx = 0;
            let vy = 0;
            if (kind === "ice") {
                vx = Math.cos(flowA) * flowV;
                vy = Math.sin(flowA) * flowV;
            } else if (kind === "debris" && rng.next() < 0.6) {
                const a = rng.range(0, Math.PI * 2);
                const v = rng.range(0.2, 1);
                vx = Math.cos(a) * v;
                vy = Math.sin(a) * v;
            }
            if (addObstacle(g, kind, t, tmp.x, tmp.y, radius(g, kind), vx, vy)) break;
        }
    }
    const run = rng.range(t0 + 0.3, Math.max(t0 + 0.3, t1 - 1.6));
    trail(g, run, run + 1.2, 0.2);
}

function patternRow(g: Gen, t0: number, dur: number): void {
    const rng = g.rng;
    const rows = dur > 3 ? 2 : 1;
    const times = [t0 + 0.6, t0 + 2];
    for (let k = 0; k < rows; k++) {
        moveTo(g, times[k], discPoint(rng, 3.4, tmp).x, tmp.y);
        hold(g, times[k] + 0.25);
    }
    hold(g, t0 + dur);
    for (let k = 0; k < rows; k++) {
        const tr = times[k];
        const p = line(g, tr);
        const px = p.x;
        const py = p.y;
        const a = rng.range(0, Math.PI);
        const ax = Math.cos(a);
        const ay = Math.sin(a);
        const rNom = (g.style.r[0] + g.style.r[1]) / 2;
        const sp = 2 * rNom + 1.2;
        const gap = SHIP_RADIUS + g.margin + rNom + 0.25;
        for (const side of [-1, 1]) {
            for (let j = 0; j < 8; j++) {
                const u = side * (gap + j * sp);
                const x = px + ax * u;
                const y = py + ay * u;
                if (x * x + y * y > (TRACK_RADIUS + 0.2) ** 2) break;
                addObstacle(g, g.style.kind, tr + rng.range(-0.012, 0.012), x, y, rNom * rng.range(0.9, 1.1));
            }
        }
        trail(g, tr - 0.2, tr + 0.2, 0.2);
    }
}

function patternWall(g: Gen, t0: number, dur: number): void {
    const rng = g.rng;
    const walls = dur > 3 ? 2 : 1;
    const times = [t0 + 0.7, t0 + 2.3];
    for (let k = 0; k < walls; k++) {
        moveTo(g, times[k], discPoint(rng, 3.6, tmp).x, tmp.y);
        hold(g, times[k] + 0.3);
    }
    hold(g, t0 + dur);
    for (let k = 0; k < walls; k++) {
        gridRocks(g, times[k], () => true);
        trail(g, times[k] - 0.6, times[k] + 0.2, 0.2);
    }
}

function patternSlalom(g: Gen, t0: number, dur: number): void {
    const rng = g.rng;
    const gap = lerp(1.5, 1.15, g.d);
    const gates = Math.round((dur - 0.6) / gap);
    const a = rng.range(0, Math.PI * 2);
    const times: number[] = [];
    for (let i = 0; i < gates; i++) {
        const side = i & 1 ? -1 : 1;
        const tilt = a + rng.range(-0.35, 0.35);
        const c = rng.range(2.3, 3);
        const t = t0 + 0.5 + i * gap;
        // The line passes on the -n side of gate i; the half wall fills the +n side.
        moveTo(g, t, -Math.cos(tilt) * c * side, -Math.sin(tilt) * c * side);
        hold(g, t + 0.15);
        times.push(t);
    }
    hold(g, t0 + dur);
    for (let i = 0; i < gates; i++) {
        const t = times[i];
        const p = line(g, t);
        const px = p.x;
        const py = p.y;
        const pl = Math.hypot(px, py) || 1;
        // The wall's normal points from the line point towards the far side of the disc.
        const nx = -px / pl;
        const ny = -py / pl;
        const rNom = (g.style.r[0] + g.style.r[1]) / 2;
        const edge = rNom + SHIP_RADIUS + g.margin;
        gridRocks(g, t, (x, y) => (x - px) * nx + (y - py) * ny >= edge);
    }
    trail(g, t0 + 0.2, t0 + dur - 0.3, 0.3);
}

function patternSqueeze(g: Gen, t0: number, dur: number): void {
    const rng = g.rng;
    moveTo(g, t0 + dur * 0.5, discPoint(rng, 1.1, tmp).x, tmp.y);
    moveTo(g, t0 + dur, discPoint(rng, 1.1, tmp).x, tmp.y);
    const ringGap = lerp(0.8, 0.55, g.d);
    const kind = g.style.kind;
    for (let t = t0 + 0.4; t < t0 + dur - 0.4; t += ringGap) {
        const r = g.style.r[1];
        const rr = rng.range(5.1, 5.9);
        const count = Math.floor((Math.PI * 2 * rr) / (2 * r + 1.25));
        const a0 = rng.range(0, Math.PI * 2);
        for (let k = 0; k < count; k++) {
            const a = a0 + (k / count) * Math.PI * 2;
            addObstacle(g, kind, t + rng.range(-0.01, 0.01), Math.cos(a) * rr, Math.sin(a) * rr, r * rng.range(0.9, 1.05));
        }
    }
    trail(g, t0 + 0.3, t0 + dur - 0.3, 0.3);
}

function patternMeteors(g: Gen, t0: number, dur: number): void {
    const rng = g.rng;
    moveTo(g, t0 + dur * 0.5, discPoint(rng, 3.4, tmp).x, tmp.y);
    moveTo(g, t0 + dur, discPoint(rng, 3.4, tmp).x, tmp.y);
    const count = Math.round(lerp(5, 10, g.d) * g.style.density);
    for (let k = 0; k < count; k++) {
        for (let tries = 0; tries < 8; tries++) {
            const t = t0 + 0.4 + ((dur - 0.9) * (k + rng.next() * 0.7)) / count;
            const p = line(g, t);
            const r = radius(g, "meteor");
            const th = rng.range(0, Math.PI * 2);
            const approach = rng.next() < 0.3;
            const delta = r + SHIP_RADIUS + g.margin + rng.range(0.2, 2.6) + (approach ? 1.3 : 0);
            const x = p.x + Math.cos(th) * delta;
            const y = p.y + Math.sin(th) * delta;
            // Mostly "just crossed in front of you" (moving away from the line); sometimes about to.
            const va = th + (approach ? Math.PI : 0) + rng.range(-0.8, 0.8);
            const v = rng.range(5, 9);
            if (addObstacle(g, "meteor", t, x, y, r, Math.cos(va) * v, Math.sin(va) * v)) break;
        }
    }
    const run = rng.range(t0 + 0.3, t0 + dur - 1.8);
    trail(g, run, run + 1.4, 0.2);
}

function patternBeams(g: Gen, t0: number, dur: number): void {
    const rng = g.rng;
    const gap = lerp(1.45, 1.05, g.d);
    const count = Math.round((dur - 0.6) / gap);
    const times: number[] = [];
    for (let i = 0; i < count; i++) {
        const t = t0 + 0.5 + i * gap;
        moveTo(g, t, discPoint(rng, 3.4, tmp).x, tmp.y);
        hold(g, t + 0.15);
        times.push(t);
    }
    hold(g, t0 + dur);
    for (let i = 0; i < count; i++) {
        const t = times[i];
        const p = line(g, t);
        const px = p.x;
        const py = p.y;
        for (let tries = 0; tries < 6; tries++) {
            const a = rng.range(0, Math.PI);
            const dx = Math.cos(a);
            const dy = Math.sin(a);
            const nx = -dy;
            const ny = dx;
            const r = 0.5;
            const side = px * nx + py * ny > 0 ? -1 : 1; // put the girder towards the disc centre
            const off = side * (r + SHIP_RADIUS + g.margin + rng.range(0.15, 2));
            let cx = px + nx * off;
            let cy = py + ny * off;
            const along = cx * dx + cy * dy;
            cx -= dx * along;
            cy -= dy * along;
            // Some girders sweep sideways, away from the line.
            const sweep = rng.next() < 0.6 ? rng.range(0.5, lerp(1.2, 3.2, g.d)) * side : 0;
            if (addObstacle(g, "beam", t, cx, cy, r, nx * sweep, ny * sweep, rng.range(5.5, 8), a)) break;
        }
        trail(g, t - 0.2, t + 0.2, 0.2);
    }
}

function runPattern(g: Gen, p: PatternId, t0: number, dur: number): void {
    switch (p) {
        case "scatter":
            return patternScatter(g, t0, dur);
        case "row":
            return patternRow(g, t0, dur);
        case "wall":
            return patternWall(g, t0, dur);
        case "slalom":
            return patternSlalom(g, t0, dur);
        case "squeeze":
            return patternSqueeze(g, t0, dur);
        case "meteors":
            return patternMeteors(g, t0, dur);
        case "beams":
            return patternBeams(g, t0, dur);
    }
}

/** Difficulty settings at voyage time t (the arrival eases off). */
function setDifficulty(g: Gen, t: number): void {
    const sec = sectorAt(t);
    g.style = STYLES[sec];
    g.d = sec === 5 ? 0.45 : clamp01(t / 150);
    g.margin = sec === 0 ? 1.3 : lerp(1.2, 0.6, g.d);
    g.vl = lerp(LINE_SPEED[0], LINE_SPEED[1], g.d);
    g.al = lerp(LINE_ACCEL[0], LINE_ACCEL[1], g.d);
    if (g.margin < g.minMargin) g.minMargin = g.margin;
}

// ── Voyage ───────────────────────────────────────────────────────────────────────────────────────

/** Generate the voyage for a seed (deterministic; the default seed is the curated voyage). */
export function createVoyage(seed: number = DEFAULT_SEED): VoyagePlan {
    const rng = mulberry32(seed ^ 0x51ed2701);
    const g: Gen = {
        rng,
        keyT: [0],
        keyX: [0],
        keyY: [0],
        obs: [],
        picks: [],
        checkFrom: 0,
        d: 0,
        margin: 1.3,
        vl: LINE_SPEED[0],
        al: LINE_ACCEL[0],
        style: STYLES[0],
        minMargin: Infinity,
        specials: [
            ...SHIELD_TIMES.map((t) => ({ t, kind: "shield" as PickupKind })),
            ...MAGNET_TIMES.map((t) => ({ t, kind: "magnet" as PickupKind })),
        ].sort((a, b) => a.t - b.t),
        lastPickT: -Infinity,
        lp: newLinePoint(),
    };

    let prev: PatternId | null = null;
    let sector = -1;
    let inSector = 0;
    let earliest = FIRST_T;
    let breather = FIRST_T;
    for (let guard = 0; guard < 400; guard++) {
        const tEnd = lastT(g);
        const tStart = Math.max(earliest, tEnd + breather);
        const sec = sectorAt(tStart);
        if (sec !== sector) {
            sector = sec;
            inSector = 0;
        }
        setDifficulty(g, tStart);
        let p: PatternId;
        if (inSector === 0) p = SIGNATURE[sec];
        else if (sec === 0 && inSector === 1) p = "row";
        else {
            const w = g.style.weights;
            let i = rng.pick(w);
            if (PATTERNS[i] === prev) i = rng.pick(w);
            p = PATTERNS[i];
        }
        const dur = durationOf(g, p);
        const entry = entryOf(g, p, tmp);
        const ex = entry.x;
        const ey = entry.y;
        const dist = Math.hypot(ex - lastX(g), ey - lastY(g));
        const t0 = Math.max(tStart, tEnd + moveTime(g, dist));
        if (sectorAt(t0) !== sec) {
            // The glide to the entry crossed into the next sector: plan again from there.
            earliest = t0;
            continue;
        }
        const secEnd = sec === 5 ? ARRIVAL_CLEAR_T : SECTOR_TIMES[sec + 1];
        if (t0 + dur > secEnd - 0.2) {
            if (sec === 5) break;
            // Not enough room: let the sector boundary be a breather (good for the sector banner).
            earliest = SECTOR_TIMES[sec + 1] + 0.8;
            continue;
        }
        // Breather: glide to the entry, with a crystal arc (or a special pickup) along the way.
        moveTo(g, t0, ex, ey);
        const bLen = t0 - tEnd;
        if (bLen >= 1) {
            const special = g.specials.length > 0 && g.specials[0].t <= t0 ? g.specials.shift()! : null;
            const mid = (tEnd + t0) / 2;
            if (special) {
                trail(g, tEnd + 0.25, mid - 0.4, 0.22);
                addPickup(g, special.kind, mid);
                trail(g, mid + 0.4, t0 - 0.25, 0.22);
            } else trail(g, mid - 0.45, mid + 0.45, 0.22);
        }
        const start = g.obs.length;
        runPattern(g, p, t0, dur);
        g.checkFrom = Math.max(0, start - 64);
        prev = p;
        inSector++;
        earliest = 0;
        // The next breather (the difficulty of the pattern just flown).
        breather = lerp(2.6, 1.1, g.d) + rng.range(0, 0.7);
    }

    // Run-up to the gate: back to the centre, a final crystal runway, the leftover specials.
    setDifficulty(g, RUNUP_T);
    moveTo(g, Math.max(RUNUP_T, lastT(g) + moveTime(g, Math.hypot(lastX(g), lastY(g)))), 0, 0);
    hold(g, VOYAGE_DURATION + 30);
    for (const sp of g.specials) addPickup(g, sp.kind, Math.max(g.lastPickT + 0.4, ARRIVAL_CLEAR_T + 1));
    trail(g, RUNUP_T + 0.5, VOYAGE_DURATION - 1.5, 0.4);

    // Sort along s, number, freeze.
    g.obs.sort((a, b) => a.s - b.s);
    g.picks.sort((a, b) => a.s - b.s);
    let maxR = 0;
    const obstacles: Obstacle[] = g.obs.map((o, i) => {
        o.id = i;
        if (o.r > maxR) maxR = o.r;
        return Object.freeze(o);
    });
    let crystals = 0;
    const pickups: Pickup[] = g.picks.map((p, i) => {
        p.id = i;
        if (p.kind === "crystal") crystals++;
        return Object.freeze(p);
    });
    const plan: VoyagePlan = {
        seed,
        duration: VOYAGE_DURATION,
        sectors: Object.freeze(buildSectors()),
        obstacles: Object.freeze(obstacles),
        pickups: Object.freeze(pickups),
        gateS: GATE_S,
        gateT: VOYAGE_DURATION,
        crystalsTotal: crystals,
        lineT: Float64Array.from(g.keyT),
        lineX: Float64Array.from(g.keyX),
        lineY: Float64Array.from(g.keyY),
        maxR,
        minMargin: g.minMargin,
    };
    return Object.freeze(plan);
}
