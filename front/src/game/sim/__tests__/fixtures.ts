// Test fixtures: hand-made voyages (a few obstacles / pickups at chosen times), inputs, and a run
// helper that flies a sim with the autopilot and records its events.

import { autopilot } from "../autopilot";
import { DT } from "../constants";
import { buildSectors } from "../sectors";
import { stepSim } from "../sim";
import { GATE_S, VOYAGE_DURATION, paceS } from "../track";
import type { Obstacle, ObstacleKind, Pickup, PickupKind, Sim, SimEventType, SimInput, Voyage } from "../types";

export const input = (o: Partial<SimInput> = {}): SimInput => ({ mode: "none", tx: 0, ty: 0, ax: 0, ay: 0, ...o });

export interface ObstacleSpec {
    t: number;
    x?: number;
    y?: number;
    r?: number;
    kind?: ObstacleKind;
    vx?: number;
    vy?: number;
    len?: number;
    angle?: number;
}

export function obstacle(spec: ObstacleSpec, id = 0): Obstacle {
    return {
        id,
        kind: spec.kind ?? "rock",
        s: paceS(spec.t),
        x: spec.x ?? 0,
        y: spec.y ?? 0,
        vx: spec.vx ?? 0,
        vy: spec.vy ?? 0,
        tRef: spec.t,
        r: spec.r ?? 1,
        len: spec.len ?? 0,
        angle: spec.angle ?? 0,
        seed: 1,
        spin: 0,
    };
}

/** A voyage with only the given obstacles and pickups (sorted and numbered here). */
export function makeVoyage(obs: ObstacleSpec[], picks: { t: number; kind?: PickupKind; x?: number; y?: number }[] = []): Voyage {
    const obstacles = obs
        .slice()
        .sort((a, b) => a.t - b.t)
        .map((o, i) => obstacle(o, i));
    const pickups: Pickup[] = picks
        .slice()
        .sort((a, b) => a.t - b.t)
        .map((p, i) => ({ id: i, kind: p.kind ?? "crystal", s: paceS(p.t), x: p.x ?? 0, y: p.y ?? 0 }));
    return {
        seed: 0,
        duration: VOYAGE_DURATION,
        sectors: buildSectors(),
        obstacles,
        pickups,
        gateS: GATE_S,
        gateT: VOYAGE_DURATION,
        crystalsTotal: pickups.filter((p) => p.kind === "crystal").length,
    };
}

export interface RunLog {
    events: { type: SimEventType; id: number; value: number; t: number }[];
}

/** Step until `until(sim)` or the time limit; `steer` fills the input (autopilot by default). */
export function run(sim: Sim, maxT: number, steer: (sim: Sim, out: SimInput) => void = autopilot, until?: (sim: Sim) => boolean): RunLog {
    const log: RunLog = { events: [] };
    const inp = input();
    while (sim.t < maxT) {
        steer(sim, inp);
        stepSim(sim, inp, DT);
        for (let i = 0; i < sim.nEvents; i++) {
            const e = sim.events[i];
            log.events.push({ type: e.type, id: e.id, value: e.value, t: sim.t });
        }
        if (until?.(sim)) break;
    }
    return log;
}

/** Pins the ship to (x, y) every step (to force hits / near misses). */
export const pin =
    (x: number, y: number) =>
    (sim: Sim, out: SimInput): void => {
        sim.ship.x = x;
        sim.ship.y = y;
        sim.ship.vx = 0;
        sim.ship.vy = 0;
        out.mode = "none";
    };
