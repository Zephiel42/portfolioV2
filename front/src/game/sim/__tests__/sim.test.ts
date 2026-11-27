import { describe, expect, it } from "vitest";
import {
    COMPLETE_BONUS,
    CRYSTAL_SCORE,
    DEFAULT_SEED,
    DT,
    INVULN_TIME,
    MAGNET_TIME,
    MAX_SHIELDS,
    NEAR_MISS_SCORE,
    SHIELD_BONUS,
    SHIELD_FULL_SCORE,
    SHIP_RADIUS,
} from "../constants";
import { lineAt, newLinePoint } from "../director";
import { mulberry32 } from "../rng";
import { resultOf } from "../score";
import { SECTOR_TIMES } from "../sectors";
import { createSim, resetSim, stepSim } from "../sim";
import { paceS, VOYAGE_DURATION } from "../track";
import type { Sim, SimInput } from "../types";
import { input, makeVoyage, pin, run } from "./fixtures";

const idle = (_sim: Sim, out: SimInput) => {
    out.mode = "none";
};

describe("sim", () => {
    it("starts at rest on the centre line with full shields", () => {
        const sim = createSim();
        expect(sim.voyage.seed).toBe(DEFAULT_SEED);
        expect(sim.phase).toBe("flying");
        expect(sim.t).toBe(0);
        expect(sim.s).toBe(0);
        expect(sim.sector).toBe(0);
        expect(sim.shields).toBe(MAX_SHIELDS);
        expect(sim.maxShields).toBe(MAX_SHIELDS);
        expect(sim.ship).toMatchObject({ x: 0, y: 0, vx: 0, vy: 0 });
        expect(sim.collected.length).toBe(sim.voyage.pickups.length);
        expect(sim.struck.length).toBe(sim.voyage.obstacles.length);
        expect(sim.pickupX[3]).toBeCloseTo(sim.voyage.pickups[3].x, 5);
        expect(sim.track.length).toBeGreaterThan(sim.voyage.gateS);
        // The same seed shares the (immutable) voyage and track.
        expect(createSim({ seed: DEFAULT_SEED }).voyage).toBe(sim.voyage);
    });

    it("keeps s = paceS(t), announces sectors, then the gate and completion", () => {
        const sim = createSim({ voyage: makeVoyage([]) });
        const log = run(sim, VOYAGE_DURATION + 5, idle);
        const sectors = log.events.filter((e) => e.type === "sector");
        expect(sectors.map((e) => e.id)).toEqual([1, 2, 3, 4, 5]);
        sectors.forEach((e, i) => expect(Math.abs(e.t - SECTOR_TIMES[i + 1])).toBeLessThanOrEqual(DT + 1e-9));
        const gate = log.events.findIndex((e) => e.type === "gate");
        expect(gate).toBeGreaterThan(0);
        expect(log.events[gate + 1].type).toBe("complete");
        expect(Math.abs(log.events[gate].t - VOYAGE_DURATION)).toBeLessThanOrEqual(DT + 1e-9);
        expect(sim.phase).toBe("complete");
        expect(sim.score).toBe(COMPLETE_BONUS + SHIELD_BONUS * MAX_SHIELDS);
        expect(sim.s).toBeCloseTo(paceS(sim.t), 9);
        // After the end: the clock still runs (outro), nothing else happens.
        expect(log.events.filter((e) => e.t > log.events[gate].t)).toEqual([]);
        expect(sim.t).toBeGreaterThan(VOYAGE_DURATION + 4);
        const r = resultOf(sim);
        expect(r.complete).toBe(true);
        expect(r.progress).toBe(1);
        expect(r.time).toBeCloseTo(VOYAGE_DURATION, 1);
    });

    it("a hit costs a shield, marks the obstacle and gives invulnerability", () => {
        const sim = createSim({ voyage: makeVoyage([{ t: 5, r: 1 }, { t: 5.6, r: 1 }, { t: 6.8, r: 1 }]) });
        const log = run(sim, 8, idle);
        const hits = log.events.filter((e) => e.type === "hit");
        expect(hits.length).toBe(2); // 5.6 is inside the invulnerability, 6.8 is not
        expect(hits[0]).toMatchObject({ id: 0, value: 2 });
        expect(hits[1]).toMatchObject({ id: 2, value: 1 });
        expect(hits[1].t - hits[0].t).toBeGreaterThan(INVULN_TIME - 0.5);
        expect(Array.from(sim.struck)).toEqual([1, 0, 1]);
        expect(sim.hits).toBe(2);
        expect(sim.shields).toBe(1);
        expect(sim.invuln).toBeGreaterThan(0);
        expect(sim.invuln).toBeLessThanOrEqual(INVULN_TIME);
        // The hit lands as the ship's sphere meets the rock, before its centre.
        expect(paceS(hits[0].t)).toBeLessThan(paceS(5) - (1 + SHIP_RADIUS) + 1);
        expect(log.events.some((e) => e.type === "nearMiss")).toBe(false);
    });

    it("is destroyed when the shields are gone", () => {
        const sim = createSim({ voyage: makeVoyage([{ t: 5 }, { t: 8 }, { t: 11 }, { t: 14 }]) });
        const log = run(sim, 20, idle);
        const types = log.events.map((e) => e.type);
        expect(types).toEqual(["hit", "hit", "hit", "destroyed"]);
        expect(sim.phase).toBe("destroyed");
        expect(sim.shields).toBe(0);
        expect(sim.struck[3]).toBe(0);
        const r = resultOf(sim);
        expect(r.complete).toBe(false);
        expect(r.stars).toBe(0);
        expect(r.hits).toBe(3);
        expect(r.time).toBeCloseTo(log.events[3].t, 9);
        expect(r.progress).toBeCloseTo(paceS(r.time) / sim.voyage.gateS, 6);
        expect(r.progress).toBeLessThan(0.1);
    });

    it("near misses score, and only when close", () => {
        const g = 1 + SHIP_RADIUS;
        const sim = createSim({ voyage: makeVoyage([{ t: 5, x: g + 0.5 }, { t: 7, y: -(g + 1.5) }, { t: 9, kind: "beam", y: g + 0.3, r: 0.5 - 0, len: 4 }]) });
        // The beam has r = 0.5: its gap is 1 + 0.3 - 0.5 = 0.8.
        const log = run(sim, 10, idle);
        const nm = log.events.filter((e) => e.type === "nearMiss");
        expect(nm.map((e) => e.id)).toEqual([0, 2]);
        expect(nm[0].value).toBeCloseTo(0.5, 6);
        expect(nm[1].value).toBeCloseTo(0.8, 6);
        expect(sim.nearMisses).toBe(2);
        expect(sim.score).toBe(2 * NEAR_MISS_SCORE);
        expect(sim.hits).toBe(0);
    });

    it("collects crystals within the pickup radius and moves the window", () => {
        const sim = createSim({ voyage: makeVoyage([], [{ t: 2, x: 1.2 }, { t: 3, x: 1.4 }, { t: 4, y: -0.5 }]) });
        const log = run(sim, 5, idle);
        expect(log.events.filter((e) => e.type === "pickup").map((e) => [e.id, e.value])).toEqual([
            [0, 0],
            [2, 0],
        ]);
        expect(Array.from(sim.collected)).toEqual([1, 0, 1]);
        expect(sim.crystals).toBe(2);
        expect(sim.score).toBe(2 * CRYSTAL_SCORE);
        expect(sim.pickLo).toBe(3);
    });

    it("shields restore one shield, or score when full", () => {
        const sim = createSim({ voyage: makeVoyage([{ t: 5 }], [{ t: 3, kind: "shield" }, { t: 8, kind: "shield" }]) });
        const log = run(sim, 10, idle);
        const picks = log.events.filter((e) => e.type === "pickup");
        expect(picks.map((e) => e.value)).toEqual([1, 1]);
        expect(sim.shields).toBe(MAX_SHIELDS);
        expect(sim.hits).toBe(1);
        expect(sim.score).toBe(SHIELD_FULL_SCORE);
    });

    it("a magnet pulls the crystals ahead in, for MAGNET_TIME", () => {
        const crystals = [];
        for (let t = 4; t <= 10; t += 0.5) crystals.push({ t, x: 5, y: 1 });
        crystals.push({ t: 12.5, x: 5, y: 1 });
        const sim = createSim({ voyage: makeVoyage([], [{ t: 3, kind: "magnet" }, ...crystals]) });
        let pulled = false;
        const log = run(sim, 13, (s, out) => {
            out.mode = "none";
            if (s.magnet > 0 && s.pickupX[5] < 4.9) pulled = true;
        });
        expect(pulled).toBe(true);
        const picks = log.events.filter((e) => e.type === "pickup");
        expect(picks[0].value).toBe(2);
        expect(picks.length).toBe(1 + 13); // the magnet and the 13 crystals during it
        const end = log.events.find((e) => e.type === "magnetEnd")!;
        expect(end.t - picks[0].t).toBeCloseTo(MAGNET_TIME, 1);
        expect(sim.collected[sim.collected.length - 1]).toBe(0); // the one after the magnet
        expect(sim.magnet).toBe(0);
    });

    it("startT jumps to a sector: the past is passed and uncollected, the ship sits on the line", () => {
        const sim = createSim({ startT: 90 });
        expect(sim.t).toBe(90);
        expect(sim.s).toBeCloseTo(paceS(90), 9);
        expect(sim.sector).toBe(3);
        const v = sim.voyage;
        expect(v.obstacles[sim.obsLo].s).toBeGreaterThan(sim.s - 4);
        if (sim.obsLo > 0) expect(v.obstacles[sim.obsLo - 1].s).toBeLessThanOrEqual(sim.s);
        expect(v.pickups[sim.pickLo].s).toBeGreaterThan(sim.s);
        expect(v.pickups[sim.pickLo - 1].s).toBeLessThanOrEqual(sim.s);
        expect(sim.collected.every((c) => c === 0)).toBe(true);
        const lp = lineAt(v, 90, newLinePoint());
        expect(sim.ship.x).toBeCloseTo(lp.x, 9);
        expect(sim.ship.y).toBeCloseTo(lp.y, 9);
        // Reset keeps the start; an explicit start overrides it; bad values are clamped.
        stepSim(sim, input(), DT);
        resetSim(sim);
        expect(sim.t).toBe(90);
        resetSim(sim, 0);
        expect(sim.t).toBe(0);
        expect(sim.obsLo).toBe(0);
        expect(createSim({ startT: -5 }).t).toBe(0);
        expect(createSim({ startT: NaN }).t).toBe(0);
        expect(createSim({ startT: 1e9 }).t).toBeLessThan(VOYAGE_DURATION);
    });

    it("replays a recorded input tape exactly", () => {
        const rng = mulberry32(99);
        const tape: SimInput[] = [];
        let cur = input();
        for (let i = 0; i < 60 * 60; i++) {
            if (i % 20 === 0) {
                const m = rng.int(0, 2);
                cur =
                    m === 0
                        ? input()
                        : m === 1
                          ? input({ mode: "target", tx: rng.range(-1, 1), ty: rng.range(-1, 1) })
                          : input({ mode: "axis", ax: rng.range(-1, 1), ay: rng.range(-1, 1) });
            }
            tape.push(cur);
        }
        const play = (sim: Sim): string => {
            const ev: string[] = [];
            for (const inp of tape) {
                stepSim(sim, inp, DT);
                for (let i = 0; i < sim.nEvents; i++) ev.push(`${sim.events[i].type}:${sim.events[i].id}:${sim.events[i].value}`);
            }
            const sh = sim.ship;
            return JSON.stringify([sim.t, sim.s, sh.x, sh.y, sh.vx, sh.vy, sh.bank, sh.pitch, sim.score, sim.shields, sim.hits, sim.nearMisses, sim.crystals, sim.phase, ev]);
        };
        const a = createSim({ seed: 3 });
        const ra = play(a);
        expect(play(createSim({ seed: 3 }))).toBe(ra);
        resetSim(a);
        expect(play(a)).toBe(ra);
        expect(ra).toContain("pickup");
    });

    it("reuses its pooled events", () => {
        const sim = createSim({ voyage: makeVoyage([{ t: 1 }]) });
        const events = sim.events;
        const first = sim.events[0];
        run(sim, 2, pin(0, 0));
        expect(sim.events).toBe(events);
        expect(sim.events[0]).toBe(first);
        stepSim(sim, input(), 0);
        expect(sim.nEvents).toBe(0);
    });
});
