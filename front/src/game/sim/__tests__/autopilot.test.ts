// The autopilot flies the real simulation (fixed steps, the ship's own dynamics) along the safe
// line: it must finish the curated voyage and 20 other seeds without a single hit. This is the
// second fairness proof, and it backs ?demo / ?autopilot.

import { describe, expect, it } from "vitest";
import { autopilot } from "../autopilot";
import { surfaceDistance } from "../collide";
import { DEFAULT_SEED, DT } from "../constants";
import { resultOf } from "../score";
import { createSim, stepSim } from "../sim";
import type { Sim, SimInput } from "../types";
import { input } from "./fixtures";

const OTHER_SEEDS = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];

/** Fly to the end with the autopilot; returns the smallest clearance per sector (u). */
function flyAll(sim: Sim): number[] {
    const inp = input();
    const minClr = sim.voyage.sectors.map(() => Infinity);
    const obs = sim.voyage.obstacles;
    while (sim.phase === "flying" && sim.t < sim.voyage.gateT + 5) {
        autopilot(sim, inp);
        stepSim(sim, inp, DT);
        for (let i = sim.obsLo; i < obs.length && obs[i].s < sim.s + 4; i++) {
            const d = surfaceDistance(obs[i], sim.t, sim.s, sim.ship.x, sim.ship.y);
            if (d < minClr[sim.sector]) minClr[sim.sector] = d;
        }
    }
    return minClr;
}

describe("autopilot", () => {
    it("finishes the curated voyage with no hit, three stars and every crystal", () => {
        const sim = createSim({ seed: DEFAULT_SEED });
        const clr = flyAll(sim);
        const r = resultOf(sim);
        expect(sim.phase).toBe("complete");
        expect(r.hits).toBe(0);
        expect(r.stars).toBe(3);
        expect(r.crystals / r.crystalsTotal).toBeGreaterThan(0.97);
        expect(r.score).toBeGreaterThan(r.crystals * 10);
        // Keeps a real margin, widest at the start.
        clr.forEach((c) => expect(c).toBeGreaterThan(0.5));
        expect(clr[0]).toBeGreaterThan(1.2);
    });

    it.each(OTHER_SEEDS)("finishes seed %i with no hit", (seed) => {
        const sim = createSim({ seed });
        const clr = flyAll(sim);
        expect(sim.phase).toBe("complete");
        expect(sim.hits).toBe(0);
        expect(sim.crystals / sim.voyage.crystalsTotal).toBeGreaterThan(0.95);
        clr.forEach((c) => expect(c).toBeGreaterThan(0.4));
    });

    it("also flies from a sector jump", () => {
        for (const startT of [28, 58, 90, 122, 152]) {
            const sim = createSim({ startT });
            flyAll(sim);
            expect(sim.phase).toBe("complete");
            expect(sim.hits).toBe(0);
        }
    });

    it("emits a normalized target input", () => {
        const sim = createSim();
        const out: SimInput = input({ mode: "axis", ax: 1 });
        for (let i = 0; i < 600; i++) {
            autopilot(sim, out);
            expect(out.mode).toBe("target");
            expect(Math.hypot(out.tx, out.ty)).toBeLessThan(1.05);
            expect(out.ax).toBe(0);
            stepSim(sim, out, DT);
        }
    });
});
