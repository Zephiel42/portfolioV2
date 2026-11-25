// Test helpers: sims with fixed configs, scripted inputs and a simple kite-and-shoot bot.

import { createSim, stepSim } from "../sim";
import type { Enemy, Sim, SimConfig, SimEvent, SimEventType, SimInput } from "../types";

export const LANDSCAPE: SimConfig = { hw: 16, hh: 10, touch: false };

export const input = (o: Partial<SimInput> = {}): SimInput => ({ moveX: 0, moveY: 0, aimX: 0, aimY: 1, aimAuto: false, fire: false, ...o });

export function makeSim(seed = 1, cfg: Partial<SimConfig> = {}): Sim {
    return createSim({ ...LANDSCAPE, ...cfg }, seed);
}

/** A sim with no wave activity: the wave queue is emptied and the banner held. */
export function quietSim(seed = 1, cfg: Partial<SimConfig> = {}): Sim {
    const sim = makeSim(seed, cfg);
    sim.wave.queue = [];
    sim.wave.phase = "banner";
    sim.wave.t = 1e9;
    return sim;
}

export function events(sim: Sim, type?: SimEventType): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = 0; i < sim.eventCount; i++) if (!type || sim.events[i].type === type) out.push({ ...sim.events[i] });
    return out;
}

/** Step n times, collecting the events (copies). */
export function run(sim: Sim, n: number, inp: SimInput | ((sim: Sim, i: number) => SimInput) = input()): SimEvent[] {
    const all: SimEvent[] = [];
    for (let i = 0; i < n; i++) {
        stepSim(sim, typeof inp === "function" ? inp(sim, i) : inp);
        for (let k = 0; k < sim.eventCount; k++) all.push({ ...sim.events[k] });
    }
    return all;
}

export function alive(sim: Sim): Enemy[] {
    return sim.enemies.items.slice(0, sim.enemies.count).filter((e) => !e.dead);
}

/** Kite-and-shoot bot: auto-aim + fire, flee the nearest threat, drift back to the middle. */
export function bot(sim: Sim): SimInput {
    const p = sim.player;
    let mx = -p.x * 0.04;
    let my = -p.y * 0.06;
    for (const e of alive(sim)) {
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        const danger = e.r + 5;
        if (d < danger) {
            mx += (dx / d) * (danger - d) * 0.6;
            my += (dy / d) * (danger - d) * 0.6;
        }
    }
    for (let i = 0; i < sim.eBullets.count; i++) {
        const b = sim.eBullets.items[i];
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 3) {
            // Sidestep perpendicular to the bullet's path.
            const s = dx * b.vy - dy * b.vx > 0 ? 1 : -1;
            const l = Math.hypot(b.vx, b.vy) || 1;
            mx += (-b.vy / l) * s * 1.5;
            my += (b.vx / l) * s * 1.5;
        }
    }
    return input({ moveX: mx, moveY: my, aimAuto: true, fire: true });
}
