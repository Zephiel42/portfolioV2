import { describe, expect, it } from "vitest";
import { _PLAN, bellFreq, chimeFreq, chordFor, sectorIndex } from "../musicPlan";

const midiOf = (f: number) => Math.round(69 + 12 * Math.log2(f / 440));

describe("voyage music plan", () => {
    it("voices every chord only with notes of its sector's scale (nothing can clash)", () => {
        _PLAN.forEach((m, s) => {
            const pcs = new Set(m.degrees.map((d) => (m.root + d) % 12));
            for (let n = 0; n < 4; n++) {
                const chord = chordFor(s, n);
                expect(chord.length).toBe(3);
                for (const f of chord) expect(pcs.has(midiOf(f) % 12), `sector ${s} chord ${n}`).toBe(true);
            }
        });
    });

    it("rings bells and chimes inside the scale, in a pleasant register", () => {
        for (let s = 0; s < 6; s++) {
            const m = _PLAN[s];
            const pcs = new Set(m.degrees.map((d) => (m.root + d) % 12));
            for (let r = 0; r < 1; r += 0.05) {
                const f = bellFreq(s, r);
                expect(pcs.has(midiOf(f) % 12)).toBe(true);
                expect(f).toBeGreaterThan(200);
                expect(f).toBeLessThan(2200);
            }
            let prev = 0;
            for (let k = 0; k < 14; k++) {
                const f = chimeFreq(s, k);
                expect(f).toBeGreaterThanOrEqual(prev);
                prev = f;
            }
        }
    });

    it("alternates chords and clamps bad inputs", () => {
        expect(chordFor(0, 0)).not.toEqual(chordFor(0, 1));
        expect(chordFor(0, 2)).toEqual(chordFor(0, 0));
        expect(sectorIndex(-3)).toBe(0);
        expect(sectorIndex(99)).toBe(5);
        expect(sectorIndex(Number.NaN)).toBe(0);
        expect(Number.isFinite(bellFreq(2, 1))).toBe(true);
        expect(Number.isFinite(chimeFreq(2, -5))).toBe(true);
    });
});
