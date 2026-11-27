// FAIRNESS: every voyage can be flown without a hit by a ship within its speed and acceleration
// limits. Proven with the reachable-set solver (./solver.ts), which knows nothing of the director's
// safe line, on the curated voyage and 20 other seeds. The solver itself is checked first on
// hand-made voyages it must reject (a sealed wall, a hole too far to reach in time).

import { describe, expect, it } from "vitest";
import { DEFAULT_SEED, SHIP_MAX_ACCEL, SHIP_MAX_SPEED } from "../constants";
import { createVoyage } from "../director";
import { makeVoyage, type ObstacleSpec } from "./fixtures";
import { solveVoyage } from "./solver";

const OTHER_SEEDS = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];

/** A wall of rocks at time t covering the disc, except around (hx, hy) when hole > 0. */
function wall(t: number, hx: number, hy: number, hole: number): ObstacleSpec[] {
    const out: ObstacleSpec[] = [];
    for (let y = -7; y <= 7; y += 1.4) {
        for (let x = -7; x <= 7; x += 1.4) {
            if (x * x + y * y > 7.5 * 7.5) continue;
            if (hole > 0 && Math.hypot(x - hx, y - hy) < hole) continue;
            out.push({ t, x, y, r: 0.8 });
        }
    }
    return out;
}

describe("fairness solver (sanity)", () => {
    it("accepts an empty voyage", () => {
        expect(solveVoyage(makeVoyage([])).ok).toBe(true);
    });
    it("rejects a sealed wall", () => {
        const rep = solveVoyage(makeVoyage(wall(20, 0, 0, 0)));
        expect(rep.ok).toBe(false);
        expect(rep.failT).toBeGreaterThan(19.5);
        expect(rep.failT).toBeLessThan(20.5);
    });
    it("accepts a wall with a reachable hole", () => {
        expect(solveVoyage(makeVoyage(wall(20, 3, 2, 2.4))).ok).toBe(true);
    });
    it("respects the ship's speed: a hole that moves too far too fast is unreachable", () => {
        // Two walls 0.4 s apart with holes 12 u apart: that needs 30 u/s, the ship has 16.
        expect(12 / 0.4).toBeGreaterThan(SHIP_MAX_SPEED);
        const obs = [...wall(20, -4.5, 0, 2.4), ...wall(20.4, 4.5, 0, 2.4)];
        expect(solveVoyage(makeVoyage(obs)).ok).toBe(false);
        // With 1.5 s between them it is fine.
        const easy = [...wall(20, -4.5, 0, 2.4), ...wall(21.5, 4.5, 0, 2.4)];
        expect(solveVoyage(makeVoyage(easy)).ok).toBe(true);
    });
    it("respects the ship's acceleration: from rest, a short hop is not instant", () => {
        // A narrow hole 4 u off the centre, 0.3 s after starting at rest: the speed alone would allow
        // it (16 u/s * 0.3 s = 4.8 u), but at 60 u/s^2 the ship covers at most 2.7 u.
        expect(SHIP_MAX_SPEED * 0.3).toBeGreaterThan(4);
        expect(0.5 * SHIP_MAX_ACCEL * 0.3 * 0.3).toBeLessThan(3);
        const hop = makeVoyage(wall(4.3, 4, 0, 2));
        expect(solveVoyage(hop, 4.0).ok).toBe(false);
        expect(solveVoyage(hop, 3.0).ok).toBe(true);
    });
});

describe("fairness of generated voyages", () => {
    it("the curated voyage has a hit-free path to the gate", () => {
        const rep = solveVoyage(createVoyage(DEFAULT_SEED));
        expect(rep.ok, `dead end at t = ${rep.failT}`).toBe(true);
        // Early sectors leave much more room than the busy ones (forgiving start).
        expect(rep.minShare[0]).toBeGreaterThan(0.5);
    });
    it.each(OTHER_SEEDS)("seed %i has a hit-free path to the gate", (seed) => {
        const rep = solveVoyage(createVoyage(seed));
        expect(rep.ok, `dead end at t = ${rep.failT}`).toBe(true);
        expect(rep.minShare[0]).toBeGreaterThan(0.5);
    });
});
