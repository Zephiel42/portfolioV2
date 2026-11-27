import { describe, expect, it } from "vitest";
import { DEFAULT_SEED } from "../constants";
import { SECTOR_TIMES } from "../sectors";
import {
    GATE_S,
    MAX_CURVATURE,
    TRACK_LENGTH,
    VOYAGE_DURATION,
    createTrack,
    newFrame,
    paceS,
    paceSpeed,
    paceTime,
    trackBend,
} from "../track";
import type { TrackFrame } from "../types";

const SEEDS = [DEFAULT_SEED, 1, 2, 3, 42, 1234567];
const dot = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => ax * bx + ay * by + az * bz;

describe("pace", () => {
    it("takes about three minutes to the gate, between 22 and 40 u/s", () => {
        expect(VOYAGE_DURATION).toBeGreaterThanOrEqual(170);
        expect(VOYAGE_DURATION).toBeLessThanOrEqual(190);
        expect(paceTime(GATE_S)).toBeCloseTo(VOYAGE_DURATION, 6);
        for (let t = -5; t < 220; t += 0.37) {
            const v = paceSpeed(t);
            expect(v).toBeGreaterThanOrEqual(22);
            expect(v).toBeLessThanOrEqual(40);
        }
    });
    it("rises through the sectors, then slows for the arrival", () => {
        const avg = (i: number) => (paceS(SECTOR_TIMES[i + 1]) - paceS(SECTOR_TIMES[i])) / (SECTOR_TIMES[i + 1] - SECTOR_TIMES[i]);
        for (let i = 0; i < 4; i++) expect(avg(i + 1)).toBeGreaterThan(avg(i));
        expect(paceSpeed(VOYAGE_DURATION)).toBeLessThan(paceSpeed(150));
    });
    it("paceS is strictly increasing, its derivative is paceSpeed, paceTime inverts it", () => {
        let prev = -Infinity;
        for (let t = -3; t < 210; t += 0.05) {
            const s = paceS(t);
            expect(s).toBeGreaterThan(prev);
            prev = s;
            const h = 1e-4;
            expect((paceS(t + h) - paceS(t - h)) / (2 * h)).toBeCloseTo(paceSpeed(t), 3);
            expect(paceTime(s)).toBeCloseTo(t, 7);
        }
        expect(paceS(0)).toBe(0);
    });
    it("the track covers the gate plus the view distance", () => {
        expect(TRACK_LENGTH).toBeGreaterThan(GATE_S + 300);
    });
});

describe("track", () => {
    it("is deterministic", () => {
        const a = createTrack(5);
        const b = createTrack(5);
        const c = createTrack(6);
        const fa = newFrame();
        const fb = newFrame();
        const fc = newFrame();
        let differs = false;
        for (let s = 0; s < a.length; s += 333) {
            expect(a.frameAt(s, fa)).toEqual(b.frameAt(s, fb));
            c.frameAt(s, fc);
            if (Math.abs(fc.px - fa.px) > 1) differs = true;
        }
        expect(differs).toBe(true);
    });

    it("is arc-length parametrised", () => {
        for (const seed of SEEDS) {
            const tr = createTrack(seed);
            const f = newFrame();
            tr.frameAt(0, f);
            let px = f.px;
            let py = f.py;
            let pz = f.pz;
            let total = 0;
            let worst = 0;
            const step = 0.5;
            for (let s = step; s <= tr.length; s += step) {
                tr.frameAt(s, f);
                const d = Math.hypot(f.px - px, f.py - py, f.pz - pz);
                worst = Math.max(worst, Math.abs(d - step));
                total += d;
                px = f.px;
                py = f.py;
                pz = f.pz;
            }
            expect(worst).toBeLessThan(step * 0.002);
            expect(Math.abs(total - tr.length) / tr.length).toBeLessThan(0.001);
            // Long chords are shorter than the arc but close (gentle curves).
            const a = tr.frameAt(1000, newFrame());
            const b = tr.frameAt(1100, newFrame());
            const chord = Math.hypot(b.px - a.px, b.py - a.py, b.pz - a.pz);
            expect(chord).toBeLessThanOrEqual(100.0001);
            expect(chord).toBeGreaterThan(99);
        }
    });

    it("has orthonormal, right-handed, continuous, rotation-minimizing frames", () => {
        const tr = createTrack(DEFAULT_SEED);
        const f = newFrame();
        const g = newFrame();
        for (let s = 0; s < tr.length; s += 7.31) {
            tr.frameAt(s, f);
            expect(Math.hypot(f.tx, f.ty, f.tz)).toBeCloseTo(1, 9);
            expect(Math.hypot(f.rx, f.ry, f.rz)).toBeCloseTo(1, 9);
            expect(Math.hypot(f.ux, f.uy, f.uz)).toBeCloseTo(1, 9);
            expect(Math.abs(dot(f.tx, f.ty, f.tz, f.ux, f.uy, f.uz))).toBeLessThan(1e-9);
            expect(Math.abs(dot(f.tx, f.ty, f.tz, f.rx, f.ry, f.rz))).toBeLessThan(1e-9);
            expect(Math.abs(dot(f.rx, f.ry, f.rz, f.ux, f.uy, f.uz))).toBeLessThan(1e-9);
            // right = tangent x up
            expect(f.ty * f.uz - f.tz * f.uy).toBeCloseTo(f.rx, 9);
            expect(f.tz * f.ux - f.tx * f.uz).toBeCloseTo(f.ry, 9);
            expect(f.tx * f.uy - f.ty * f.ux).toBeCloseTo(f.rz, 9);
            // Continuity: a quarter unit further, everything moved a little.
            tr.frameAt(s + 0.25, g);
            expect(Math.hypot(g.px - f.px, g.py - f.py, g.pz - f.pz)).toBeCloseTo(0.25, 3);
            expect(Math.hypot(g.tx - f.tx, g.ty - f.ty, g.tz - f.tz)).toBeLessThan(0.01);
            expect(Math.hypot(g.ux - f.ux, g.uy - f.uy, g.uz - f.uz)).toBeLessThan(0.01);
            // Rotation minimizing: the up vector does not spin about the tangent.
            expect(Math.abs(dot(g.ux - f.ux, g.uy - f.uy, g.uz - f.uz, f.rx, f.ry, f.rz))).toBeLessThan(2e-4);
        }
        // Starts at the origin heading -z, up +y.
        tr.frameAt(0, f);
        expect(f.px).toBeCloseTo(0, 6);
        expect(f.tz).toBeLessThan(-0.99);
        expect(f.uy).toBeGreaterThan(0.99);
    });

    it("never bends tighter than MAX_CURVATURE and stays roughly level", () => {
        for (const seed of SEEDS) {
            const tr = createTrack(seed);
            expect(tr.maxCurvature).toBeLessThanOrEqual(MAX_CURVATURE);
            const a = newFrame();
            const b = newFrame();
            const h = 2;
            let maxK = 0;
            let maxClimb = 0;
            let minUp = 1;
            for (let s = h; s < tr.length - h; s += 3) {
                tr.frameAt(s - h, a);
                tr.frameAt(s + h, b);
                const k = Math.hypot(b.tx - a.tx, b.ty - a.ty, b.tz - a.tz) / (2 * h);
                maxK = Math.max(maxK, k);
                maxClimb = Math.max(maxClimb, Math.abs(a.ty));
                minUp = Math.min(minUp, a.uy);
            }
            // Never steeper than ~25 degrees, and the frame's up stays near world up.
            expect(maxClimb).toBeLessThan(0.45);
            expect(minUp).toBeGreaterThan(0.85);
            expect(maxK).toBeLessThanOrEqual(MAX_CURVATURE * 1.02);
            expect(maxK).toBeGreaterThan(0); // it does turn
        }
    });

    it("extrapolates past both ends along the end tangent", () => {
        const tr = createTrack(3);
        const f: TrackFrame = newFrame();
        const e: TrackFrame = newFrame();
        tr.frameAt(0, e);
        tr.frameAt(-10, f);
        expect(f.px).toBeCloseTo(e.px - 10 * e.tx, 6);
        expect(f.pz).toBeCloseTo(e.pz - 10 * e.tz, 6);
        tr.frameAt(tr.length, e);
        tr.frameAt(tr.length + 50, f);
        expect(f.pz).toBeCloseTo(e.pz + 50 * e.tz, 6);
        expect(f.tz).toBeCloseTo(e.tz, 9);
        tr.frameAt(NaN, f);
        expect(Number.isFinite(f.px)).toBe(true);
    });

    it("reports a small, finite bend for the camera roll", () => {
        const tr = createTrack(DEFAULT_SEED);
        const out = { x: 0, y: 0 };
        for (let s = 0; s < tr.length; s += 97) {
            trackBend(tr, s, out);
            expect(Math.hypot(out.x, out.y)).toBeLessThanOrEqual(MAX_CURVATURE * 1.05);
        }
    });
});
