import { describe, expect, it } from "vitest";
import { hitPlayer } from "../damage";
import { applyPower } from "../powerups";
import { stepSim } from "../sim";
import { events, input, quietSim, run } from "./helpers";

describe("player damage", () => {
    it("a hit does 1 damage and gives 1.2 s of i-frames; a 2nd contact inside them does nothing", () => {
        const s = quietSim();
        expect(hitPlayer(s, 1, 0, 0)).toBe(true);
        expect(s.player.hp).toBe(4);
        expect(s.player.inv).toBeCloseTo(1.2, 9);
        run(s, 60, input()); // 1.0 s
        expect(hitPlayer(s, 1, 0, 0)).toBe(false);
        expect(s.player.hp).toBe(4);
        run(s, 13, input()); // 1.217 s
        expect(hitPlayer(s, 1, 0, 0)).toBe(true);
        expect(s.player.hp).toBe(3);
    });
    it("touch mode gives 1.5 s of i-frames", () => {
        const s = quietSim(1, { touch: true });
        hitPlayer(s, 1, 0, 0);
        expect(s.player.inv).toBeCloseTo(1.5, 9);
    });
    it("knocks the ship back at 6 u/s away from the source", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = 0;
        hitPlayer(s, 1, -1, 0);
        expect(s.player.vx).toBeCloseTo(6, 9);
        expect(s.player.vy).toBeCloseTo(0, 9);
    });
    it("a shield absorbs 2 hits with no combo reset and no i-frames", () => {
        const s = quietSim();
        applyPower(s, "shield");
        s.combo = 7;
        s.comboT = 2;
        expect(hitPlayer(s, 1, 0, 0)).toBe(true);
        expect(hitPlayer(s, 1, 0, 0)).toBe(true);
        expect(s.player.hp).toBe(5);
        expect(s.combo).toBe(7);
        expect(s.player.inv).toBe(0);
        expect(s.player.shieldHits).toBe(0);
        hitPlayer(s, 1, 0, 0);
        expect(s.player.hp).toBe(4);
        expect(s.combo).toBe(0);
    });
    it("heal is capped at max HP", () => {
        const s = quietSim();
        applyPower(s, "heal");
        expect(s.player.hp).toBe(5);
        s.player.hp = 3;
        applyPower(s, "heal");
        expect(s.player.hp).toBe(4);
    });
    it("HP 0 emits gameOver exactly once and stops the sim", () => {
        const s = quietSim();
        s.player.hp = 1;
        hitPlayer(s, 1, 0, 0);
        expect(events(s, "gameOver")).toHaveLength(1);
        expect(s.over).toBe(true);
        expect(s.player.alive).toBe(false);
        s.player.inv = 0;
        expect(hitPlayer(s, 1, 0, 0)).toBe(false);
        const steps = s.steps;
        stepSim(s, input({ moveX: 1 }));
        expect(s.steps).toBe(steps);
        expect(s.eventCount).toBe(0);
    });
});
