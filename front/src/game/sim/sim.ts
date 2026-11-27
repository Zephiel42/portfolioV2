// Simulation entry points: createSim / resetSim / stepSim.
// Pure TypeScript (no three, no DOM), deterministic (the voyage comes from the seed; a step depends
// only on the state, the input and dt) and allocation free per step (the event array is pooled).
//
// One step: advance the voyage clock (s = paceS(t), the pace is fixed), steer the ship, tick the
// shield / magnet timers, announce sector changes, then test the obstacles inside the ship's window
// along s (from obsLo: hits, near misses), the pickups being passed (collection, magnet pull) and the
// arrival gate. Rules:
//   hit        costs a shield, gives INVULN_TIME of invulnerability, marks the obstacle struck;
//              at 0 shields the phase becomes "destroyed"
//   near miss  an obstacle passes (the ship's s crosses o.s) within NEAR_MISS of the ship's surface
//              without touching it: +NEAR_MISS_SCORE
//   pickups    collected when passed within PICKUP_RADIUS (lateral, centre to centre); a magnet pulls
//              the crystals ahead towards the ship so they are caught
//   gate       crossing gateS completes the voyage (+COMPLETE_BONUS, +SHIELD_BONUS per shield left)
// After "destroyed" or "complete", stepSim keeps the clock and the ship moving (for the outro and the
// breakup), but nothing collides or scores any more and the result figures are frozen.

import {
    COMPLETE_BONUS,
    CRYSTAL_SCORE,
    DEFAULT_SEED,
    INVULN_TIME,
    MAGNET_AHEAD,
    MAGNET_RADIUS,
    MAGNET_TIME,
    MAX_EVENTS,
    MAX_SHIELDS,
    NEAR_MISS,
    NEAR_MISS_SCORE,
    PICKUP_RADIUS,
    SHIELD_BONUS,
    SHIELD_FULL_SCORE,
    SHIP_RADIUS,
} from "./constants";
import { hitTest, lateralDistance } from "./collide";
import { createVoyage, lineAt, newLinePoint, type VoyagePlan } from "./director";
import { sectorAt } from "./sectors";
import { newShip, resetShip, stepShip } from "./ship";
import { TRACK_LENGTH, createTrack, paceS, paceSpeed, type VoyageTrack } from "./track";
import type { Sim, SimEvent, SimEventType, SimInput, Voyage } from "./types";

export interface SimOptions {
    /** Voyage seed (default: the curated DEFAULT_SEED). */
    seed?: number;
    /** Start time (s), to jump to a sector for debugging: everything before counts as passed, uncollected. */
    startT?: number;
    /** Tests: fly this voyage instead of generating one from the seed (the track still comes from the seed). */
    voyage?: Voyage;
}

/** The live simulation (the contract's Sim plus a few internals). */
export interface VoyageSim extends Sim {
    readonly track: VoyageTrack;
    /** Largest obstacle radius plus the ship's: the collision window half-width along s. */
    readonly reach: number;
    /** Start time used by resetSim. */
    startT: number;
    /** Voyage time and arc length when the run ended (destroyed / complete); NaN while flying. */
    endT: number;
    endS: number;
}

const NONE: SimInput = { mode: "none", tx: 0, ty: 0, ax: 0, ay: 0 };
const CENTRE: SimInput = { mode: "target", tx: 0, ty: 0, ax: 0, ay: 0 };
const lp = newLinePoint();

// Generating a voyage takes a few milliseconds: keep the last one (they are immutable) for Retry.
let cache: { seed: number; voyage: VoyagePlan; track: VoyageTrack } | null = null;

function voyageFor(seed: number): { voyage: VoyagePlan; track: VoyageTrack } {
    if (!cache || cache.seed !== seed) cache = { seed, voyage: createVoyage(seed), track: createTrack(seed, TRACK_LENGTH) };
    return cache;
}

/** A new simulation of the voyage for `seed`, starting at `startT` (default 0). */
export function createSim(opts: SimOptions = {}): VoyageSim {
    const seed = Number.isFinite(opts.seed) ? Math.floor(opts.seed!) >>> 0 : DEFAULT_SEED;
    const gen = voyageFor(seed);
    const voyage: Voyage = opts.voyage ?? gen.voyage;
    const track = gen.track;
    let maxR = 0;
    for (const o of voyage.obstacles) if (o.r > maxR) maxR = o.r;
    const events: SimEvent[] = [];
    for (let i = 0; i < MAX_EVENTS; i++) events.push({ type: "sector", id: 0, value: 0 });
    const nP = voyage.pickups.length;
    const sim: VoyageSim = {
        voyage,
        track,
        reach: maxR + SHIP_RADIUS,
        phase: "flying",
        t: 0,
        s: 0,
        speed: 0,
        sector: 0,
        ship: newShip(),
        shields: MAX_SHIELDS,
        maxShields: MAX_SHIELDS,
        invuln: 0,
        magnet: 0,
        score: 0,
        crystals: 0,
        nearMisses: 0,
        hits: 0,
        collected: new Uint8Array(nP),
        struck: new Uint8Array(voyage.obstacles.length),
        pickupX: new Float32Array(nP),
        pickupY: new Float32Array(nP),
        obsLo: 0,
        pickLo: 0,
        events,
        nEvents: 0,
        startT: clampStart(opts.startT ?? 0, voyage.gateT),
        endT: NaN,
        endS: NaN,
    };
    resetSim(sim);
    return sim;
}

function clampStart(t: number, gateT: number): number {
    return Number.isFinite(t) ? Math.min(Math.max(0, t), gateT - 1) : 0;
}

/** Back to the start (sim.startT, or `startT` when given): a fresh run of the same voyage. */
export function resetSim(sim: Sim, startT?: number): void {
    const vs = sim as VoyageSim;
    if (startT !== undefined) vs.startT = clampStart(startT, vs.voyage.gateT);
    const t = vs.startT;
    const v = vs.voyage;
    vs.phase = "flying";
    vs.t = t;
    vs.s = paceS(t);
    vs.speed = paceSpeed(t);
    vs.sector = sectorAt(t);
    // Start on the safe line (at rest): a sector jump never lands inside a hazard.
    lineAt(v, t, lp);
    resetShip(vs.ship, lp.x, lp.y);
    vs.shields = MAX_SHIELDS;
    vs.invuln = 0;
    vs.magnet = 0;
    vs.score = 0;
    vs.crystals = 0;
    vs.nearMisses = 0;
    vs.hits = 0;
    vs.collected.fill(0);
    vs.struck.fill(0);
    for (let i = 0; i < v.pickups.length; i++) {
        vs.pickupX[i] = v.pickups[i].x;
        vs.pickupY[i] = v.pickups[i].y;
    }
    // Everything already behind the start is passed (and uncollected).
    const reach = vs.reach;
    let o = 0;
    while (o < v.obstacles.length && v.obstacles[o].s <= vs.s - reach) o++;
    vs.obsLo = o;
    let p = 0;
    while (p < v.pickups.length && v.pickups[p].s <= vs.s) p++;
    vs.pickLo = p;
    vs.nEvents = 0;
    vs.endT = NaN;
    vs.endS = NaN;
}

function emit(sim: Sim, type: SimEventType, id: number, value: number): void {
    if (sim.nEvents >= sim.events.length) return;
    const e = sim.events[sim.nEvents++];
    e.type = type;
    e.id = id;
    e.value = value;
}

function end(sim: VoyageSim, phase: "destroyed" | "complete"): void {
    sim.phase = phase;
    sim.endT = sim.t;
    sim.endS = sim.s;
    emit(sim, phase, 0, 0);
}

/** Advance the simulation by one fixed step of dt seconds; sim.events[0 .. nEvents) are its events. */
export function stepSim(sim: Sim, input: SimInput, dt: number): void {
    const vs = sim as VoyageSim;
    vs.nEvents = 0;
    if (!(dt > 0)) return;
    const v = vs.voyage;
    const flying = vs.phase === "flying";
    const prevS = vs.s;
    vs.t += dt;
    vs.s = paceS(vs.t);
    vs.speed = paceSpeed(vs.t);
    const ship = vs.ship;
    // After the end: drift (destroyed) or glide to the centre of the gate's light (complete).
    stepShip(ship, flying ? input : vs.phase === "complete" ? CENTRE : NONE, dt);
    if (!flying) return;

    if (vs.invuln > 0) vs.invuln = Math.max(0, vs.invuln - dt);
    if (vs.magnet > 0) {
        vs.magnet -= dt;
        if (vs.magnet <= 0) {
            vs.magnet = 0;
            emit(vs, "magnetEnd", 0, 0);
        }
    }
    const sector = sectorAt(vs.t);
    if (sector !== vs.sector) {
        vs.sector = sector;
        emit(vs, "sector", sector, 0);
    }

    const s = vs.s;
    const t = vs.t;
    const x = ship.x;
    const y = ship.y;

    // Obstacles in the window around the ship (sorted by s).
    const obs = v.obstacles;
    const reach = vs.reach;
    while (vs.obsLo < obs.length && obs[vs.obsLo].s <= s - reach) vs.obsLo++;
    for (let i = vs.obsLo; i < obs.length; i++) {
        const o = obs[i];
        if (o.s - reach > s) break;
        if (vs.struck[i]) continue;
        if (vs.invuln <= 0 && hitTest(o, t, s, x, y, SHIP_RADIUS)) {
            vs.struck[i] = 1;
            vs.hits++;
            vs.shields--;
            vs.invuln = INVULN_TIME;
            emit(vs, "hit", o.id, vs.shields);
            if (vs.shields <= 0) {
                vs.shields = 0;
                end(vs, "destroyed");
                return;
            }
            continue;
        }
        if (o.s > prevS && o.s <= s) {
            const gap = lateralDistance(o, t, x, y) - o.r - SHIP_RADIUS;
            if (gap >= 0 && gap < NEAR_MISS && vs.invuln <= 0) {
                vs.nearMisses++;
                vs.score += NEAR_MISS_SCORE;
                emit(vs, "nearMiss", o.id, gap);
            }
        }
    }

    // Pickups: magnet pull ahead, collection when passed.
    const picks = v.pickups;
    const magnet = vs.magnet > 0;
    for (let i = vs.pickLo; i < picks.length; i++) {
        const p = picks[i];
        if (p.s > s + MAGNET_AHEAD) break;
        if (vs.collected[i]) continue;
        const px = vs.pickupX[i];
        const py = vs.pickupY[i];
        if (p.s > s) {
            if (magnet && p.kind === "crystal") {
                const dx = x - px;
                const dy = y - py;
                if (dx * dx + dy * dy < MAGNET_RADIUS * MAGNET_RADIUS) {
                    // Close the gap so the crystal meets the ship when it gets there.
                    const ahead = (p.s - s) / vs.speed;
                    const f = ahead <= dt ? 1 : dt / ahead;
                    vs.pickupX[i] = px + dx * f;
                    vs.pickupY[i] = py + dy * f;
                }
            }
            continue;
        }
        // Passed during this step (p.s in (prevS, s]): collected if close enough.
        const dx = x - px;
        const dy = y - py;
        if (dx * dx + dy * dy > PICKUP_RADIUS * PICKUP_RADIUS) continue;
        vs.collected[i] = 1;
        if (p.kind === "crystal") {
            vs.crystals++;
            vs.score += CRYSTAL_SCORE;
            emit(vs, "pickup", p.id, 0);
        } else if (p.kind === "shield") {
            if (vs.shields < vs.maxShields) vs.shields++;
            else vs.score += SHIELD_FULL_SCORE;
            emit(vs, "pickup", p.id, 1);
        } else {
            vs.magnet = MAGNET_TIME;
            emit(vs, "pickup", p.id, 2);
        }
    }
    while (vs.pickLo < picks.length && picks[vs.pickLo].s <= s) vs.pickLo++;

    // The arrival gate.
    if (prevS < v.gateS && s >= v.gateS) {
        emit(vs, "gate", 0, 1);
        vs.score += COMPLETE_BONUS + SHIELD_BONUS * vs.shields;
        end(vs, "complete");
    }
}
