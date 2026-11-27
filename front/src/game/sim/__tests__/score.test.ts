import { describe, expect, it } from "vitest";
import { DT, MAX_SHIELDS } from "../constants";
import { resultOf, starsFor } from "../score";
import { createSim, stepSim } from "../sim";
import { input, makeVoyage } from "./fixtures";

describe("stars", () => {
    it("are 0 unless complete", () => {
        expect(starsFor(false, 100, 100, 0)).toBe(0);
    });
    it("1 for finishing, 2 for >= 60 % crystals with <= 1 hit, 3 for >= 85 % with no hit", () => {
        expect(starsFor(true, 0, 100, 5)).toBe(1);
        expect(starsFor(true, 59, 100, 0)).toBe(1);
        expect(starsFor(true, 60, 100, 1)).toBe(2);
        expect(starsFor(true, 60, 100, 2)).toBe(1);
        expect(starsFor(true, 84, 100, 0)).toBe(2);
        expect(starsFor(true, 85, 100, 0)).toBe(3);
        expect(starsFor(true, 85, 100, 1)).toBe(2);
        expect(starsFor(true, 100, 100, 0)).toBe(3);
        expect(starsFor(true, 0, 0, 0)).toBe(3); // no crystals at all
    });
});

describe("resultOf", () => {
    it("reports the figures so far while flying", () => {
        const sim = createSim({ voyage: makeVoyage([], [{ t: 1 }, { t: 2 }, { t: 100 }]) });
        for (let i = 0; i < 3 * 60; i++) stepSim(sim, input(), DT);
        const r = resultOf(sim);
        expect(r).toMatchObject({ complete: false, crystals: 2, crystalsTotal: 3, hits: 0, nearMisses: 0, shields: MAX_SHIELDS, stars: 0, score: 20 });
        expect(r.time).toBeCloseTo(3, 9);
        expect(r.progress).toBeGreaterThan(0);
        expect(r.progress).toBeLessThan(0.05);
    });
});
