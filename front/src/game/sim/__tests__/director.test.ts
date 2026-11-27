import { describe, expect, it } from "vitest";
import { lateralDistance } from "../collide";
import { DEFAULT_SEED, SHIP_RADIUS, TRACK_RADIUS } from "../constants";
import { ARRIVAL_CLEAR_T, LINE_ACCEL, LINE_RADIUS, LINE_SPEED, createVoyage, lineAt, newLinePoint, type VoyagePlan } from "../director";
import { SECTOR_ORDER, sectorAt } from "../sectors";
import { GATE_S, VOYAGE_DURATION, paceS, paceSpeed, paceTime } from "../track";
import type { Obstacle } from "../types";

const OTHER_SEEDS = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const ALL = [DEFAULT_SEED, ...OTHER_SEEDS];
const voyages = new Map<number, VoyagePlan>(ALL.map((s) => [s, createVoyage(s)]));
const V = (seed: number) => voyages.get(seed)!;

/** Independent overlap check: true when the two obstacles would visibly interpenetrate. */
function overlap(a: Obstacle, b: Obstacle): boolean {
    const ds = Math.abs(a.s - b.s);
    const reach = a.r + b.r;
    if (ds >= reach) return false;
    const moving = a.vx !== b.vx || a.vy !== b.vy;
    if (moving || (a.kind === "beam" && b.kind === "beam")) return true;
    const sphere = a.kind === "beam" ? b : a;
    const other = sphere === a ? b : a;
    const t = sphere.tRef;
    const lat = lateralDistance(other, t, sphere.x + sphere.vx * (t - sphere.tRef), sphere.y + sphere.vy * (t - sphere.tRef));
    return Math.hypot(ds, lat) < reach;
}

describe("director", () => {
    it("is deterministic and seed dependent", () => {
        expect(createVoyage(DEFAULT_SEED)).toEqual(V(DEFAULT_SEED));
        expect(createVoyage()).toEqual(V(DEFAULT_SEED));
        expect(V(1).obstacles.length === V(2).obstacles.length && V(1).obstacles[5]?.x === V(2).obstacles[5]?.x).toBe(false);
    });

    it("keeps obstacles and pickups sorted by s, numbered, with tRef = paceTime(s)", () => {
        for (const seed of ALL) {
            const v = V(seed);
            v.obstacles.forEach((o, i) => {
                expect(o.id).toBe(i);
                if (i > 0) expect(o.s).toBeGreaterThanOrEqual(v.obstacles[i - 1].s);
                expect(Math.abs(o.tRef - paceTime(o.s))).toBeLessThan(1e-6);
                expect(Number.isFinite(o.x + o.y + o.vx + o.vy + o.r + o.len + o.angle + o.spin + o.seed)).toBe(true);
                expect(o.r).toBeGreaterThan(0.3);
                if (o.kind === "beam") expect(o.len).toBeGreaterThan(1);
                else expect(o.len).toBe(0);
            });
            v.pickups.forEach((p, i) => {
                expect(p.id).toBe(i);
                if (i > 0) expect(p.s).toBeGreaterThan(v.pickups[i - 1].s);
                expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(LINE_RADIUS + 1e-9);
            });
        }
    });

    it("has the expected counts: 3 shields, 2 magnets, a few hundred crystals and obstacles", () => {
        for (const seed of ALL) {
            const v = V(seed);
            const count = (k: string) => v.pickups.filter((p) => p.kind === k).length;
            expect(count("shield")).toBe(3);
            expect(count("magnet")).toBe(2);
            expect(count("crystal")).toBe(v.crystalsTotal);
            expect(v.crystalsTotal).toBeGreaterThan(200);
            expect(v.crystalsTotal).toBeLessThan(500);
            expect(v.obstacles.length).toBeGreaterThan(250);
            expect(v.obstacles.length).toBeLessThan(700);
            // Every sector has hazards of its own kinds.
            const kinds = SECTOR_ORDER.map(() => new Set<string>());
            for (const o of v.obstacles) kinds[sectorAt(o.tRef)].add(o.kind);
            kinds.forEach((k) => expect(k.size).toBeGreaterThan(0));
            expect(kinds[3].has("debris")).toBe(true);
            expect(kinds[4].has("ice")).toBe(true);
            expect(kinds[4].has("meteor")).toBe(true);
        }
    });

    it("ramps up: a forgiving departure, busier middle sectors, a thin arrival", () => {
        for (const seed of ALL) {
            const v = V(seed);
            const rate = v.sectors.map((sec) => v.obstacles.filter((o) => o.tRef >= sec.t0 && o.tRef < sec.t1).length / (sec.t1 - sec.t0));
            const middle = (rate[2] + rate[3] + rate[4]) / 3;
            expect(rate[0]).toBeLessThan(middle / 2);
            expect(rate[5]).toBeLessThan(middle / 2);
            expect(v.obstacles[0].tRef).toBeGreaterThan(3); // the intro is clear
            expect(v.obstacles[v.obstacles.length - 1].tRef).toBeLessThan(ARRIVAL_CLEAR_T);
        }
    });

    it("places nothing overlapping, and every hazard reaches into the disc", () => {
        for (const seed of ALL) {
            const obs = V(seed).obstacles;
            for (let i = 0; i < obs.length; i++) {
                const a = obs[i];
                expect(lateralDistance(a, a.tRef, 0, 0) - a.r).toBeLessThan(TRACK_RADIUS);
                for (let j = i + 1; j < obs.length && obs[j].s - a.s < 6; j++) {
                    if (overlap(a, obs[j])) throw new Error(`seed ${seed}: obstacles ${i} and ${j} overlap`);
                }
            }
        }
    });

    it("lays a safe line within the ship's reach, clear of every hazard", () => {
        const lp = newLinePoint();
        for (const seed of ALL) {
            const v = V(seed);
            let maxV = 0;
            let maxA = 0;
            let maxR = 0;
            for (let t = 0; t < VOYAGE_DURATION + 5; t += 0.01) {
                lineAt(v, t, lp);
                maxV = Math.max(maxV, Math.hypot(lp.vx, lp.vy));
                maxA = Math.max(maxA, Math.hypot(lp.ax, lp.ay));
                maxR = Math.max(maxR, Math.hypot(lp.x, lp.y));
            }
            expect(maxV).toBeLessThanOrEqual(LINE_SPEED[1] + 1e-6);
            expect(maxA).toBeLessThanOrEqual(LINE_ACCEL[1] + 1e-6);
            expect(maxR).toBeLessThanOrEqual(LINE_RADIUS + 1e-9);
            // Starts and ends on the centre line.
            expect(lineAt(v, 0, lp).x).toBe(0);
            expect(Math.hypot(lineAt(v, VOYAGE_DURATION, lp).x, lp.y)).toBe(0);
            // Clearance: the line keeps away from every hazard over its whole collision window.
            let worst = Infinity;
            for (const o of v.obstacles) {
                const reach = o.r + SHIP_RADIUS + 0.5;
                const w = reach / paceSpeed(o.tRef);
                for (let k = -20; k <= 20; k++) {
                    const t = o.tRef + (w * k) / 20;
                    lineAt(v, t, lp);
                    const d = Math.hypot(paceS(t) - o.s, lateralDistance(o, t, lp.x, lp.y)) - o.r - SHIP_RADIUS;
                    worst = Math.min(worst, d);
                }
            }
            expect(worst).toBeGreaterThanOrEqual(v.minMargin - 1e-3);
            expect(v.minMargin).toBeGreaterThanOrEqual(0.55);
        }
    });

    it("puts pickups on the line, clear of hazards", () => {
        const lp = newLinePoint();
        for (const seed of ALL) {
            const v = V(seed);
            for (const p of v.pickups) {
                const t = paceTime(p.s);
                lineAt(v, t, lp);
                expect(Math.hypot(lp.x - p.x, lp.y - p.y)).toBeLessThan(1e-9);
            }
            let oi = 0;
            for (const p of v.pickups) {
                while (oi < v.obstacles.length && v.obstacles[oi].s < p.s - 5) oi++;
                for (let j = oi; j < v.obstacles.length && v.obstacles[j].s < p.s + 5; j++) {
                    const o = v.obstacles[j];
                    const d = Math.hypot(p.s - o.s, lateralDistance(o, paceTime(p.s), p.x, p.y));
                    expect(d).toBeGreaterThan(o.r + 0.5);
                }
            }
        }
    });

    it("ends at the arrival gate", () => {
        for (const seed of ALL) {
            const v = V(seed);
            expect(v.duration).toBe(VOYAGE_DURATION);
            expect(v.gateT).toBe(VOYAGE_DURATION);
            expect(v.gateS).toBe(GATE_S);
            expect(v.gateS).toBeCloseTo(paceS(v.gateT), 9);
            expect(v.sectors.map((s) => s.id)).toEqual(SECTOR_ORDER);
            expect(v.sectors[0].t0).toBe(0);
            expect(v.sectors[5].t1).toBe(v.gateT);
            for (let i = 1; i < 6; i++) expect(v.sectors[i].t0).toBe(v.sectors[i - 1].t1);
            for (const sec of v.sectors) expect(sec.s1 - sec.s0).toBeCloseTo(paceS(sec.t1) - paceS(sec.t0), 6);
            expect(v.pickups[v.pickups.length - 1].s).toBeLessThan(v.gateS);
        }
    });

    it("is immutable", () => {
        const v = V(DEFAULT_SEED);
        expect(Object.isFrozen(v)).toBe(true);
        expect(Object.isFrozen(v.obstacles)).toBe(true);
        expect(Object.isFrozen(v.obstacles[0])).toBe(true);
        expect(Object.isFrozen(v.pickups[0])).toBe(true);
    });
});
