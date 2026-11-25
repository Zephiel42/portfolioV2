import { describe, expect, it } from "vitest";
import { hashSim, resetSim } from "../sim";
import { input, makeSim, run } from "./helpers";

/** Scripted input tape: circles around, aims around, fires in bursts, sometimes auto-aims. */
const tape = (_: unknown, i: number) =>
    input({
        moveX: Math.cos(i / 40),
        moveY: Math.sin(i / 55),
        aimX: Math.cos(i / 17),
        aimY: Math.sin(i / 17),
        fire: i % 90 < 60,
        aimAuto: i % 600 > 400,
    });

describe("determinism", () => {
    it("same seed + same tape gives the same hash", () => {
        const a = makeSim(123);
        const b = makeSim(123);
        run(a, 3600, tape);
        run(b, 3600, tape);
        expect(hashSim(a)).toBe(hashSim(b));
        expect(a.stats.score).toBe(b.stats.score);
    });
    it("a different seed gives a different hash", () => {
        const a = makeSim(123);
        const b = makeSim(124);
        run(a, 3600, tape);
        run(b, 3600, tape);
        expect(hashSim(a)).not.toBe(hashSim(b));
    });
    it("no NaN in any position", () => {
        const s = makeSim(5);
        for (let i = 0; i < 3600; i++) {
            run(s, 1, tape(null, i));
            const p = s.player;
            expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.facing)).toBe(true);
            for (let k = 0; k < s.enemies.count; k++) {
                const e = s.enemies.items[k];
                expect(Number.isFinite(e.x) && Number.isFinite(e.y)).toBe(true);
            }
        }
    });
    it("resetSim replays a run exactly", () => {
        const a = makeSim(77);
        run(a, 1200, tape);
        const h1 = hashSim(a);
        resetSim(a, 77);
        run(a, 1200, tape);
        expect(hashSim(a)).toBe(h1);
    });
});
