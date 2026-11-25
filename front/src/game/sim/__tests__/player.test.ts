import { describe, expect, it } from "vitest";
import { TUNING } from "../constants";
import type { Sim } from "../types";
import { input, quietSim, run } from "./helpers";

const speed = (s: Sim) => Math.hypot(s.player.vx, s.player.vy);

describe("player movement", () => {
    it("speed caps at 11", () => {
        const s = quietSim();
        s.player.y = 0;
        let max = 0;
        run(s, 60, (sim) => {
            max = Math.max(max, speed(sim));
            return input({ moveX: 1 });
        });
        expect(max).toBeLessThanOrEqual(TUNING.player.maxSpeed + 1e-9);
        expect(max).toBeGreaterThan(10.9);
    });
    it("accelerates to 95% of max within 0.2 s", () => {
        const s = quietSim();
        s.player.x = -10;
        s.player.y = 0;
        run(s, 12, input({ moveX: 1 }));
        expect(speed(s)).toBeGreaterThanOrEqual(0.95 * 11);
    });
    it("normalises diagonal input", () => {
        const s = quietSim();
        s.player.x = s.player.y = -6;
        run(s, 30, input({ moveX: 1, moveY: 1 }));
        expect(speed(s)).toBeCloseTo(11, 5);
        expect(s.player.vx).toBeCloseTo(s.player.vy, 6);
    });
    it("clamps at the walls minus its radius", () => {
        const s = quietSim();
        run(s, 300, input({ moveX: 1, moveY: 1 }));
        expect(s.player.x).toBeCloseTo(16 - 0.42, 6);
        expect(s.player.y).toBeCloseTo(10 - 0.42, 6);
        run(s, 300, input({ moveX: -1, moveY: -1 }));
        expect(s.player.x).toBeCloseTo(-16 + 0.42, 6);
        expect(s.player.y).toBeCloseTo(-10 + 0.42, 6);
    });
    it("damping stops it below 0.1 within 0.6 s", () => {
        const s = quietSim();
        s.player.x = -12;
        s.player.y = 0;
        run(s, 30, input({ moveX: 1 }));
        run(s, 36, input());
        expect(speed(s)).toBeLessThan(0.1);
    });
    it("turns the facing toward the aim at a limited rate", () => {
        const s = quietSim();
        run(s, 1, input({ aimX: 1, aimY: 0 }));
        expect(s.player.facing).toBeCloseTo(Math.PI / 2 - 18 / 60, 6);
        run(s, 20, input({ aimX: 1, aimY: 0 }));
        expect(s.player.facing).toBeCloseTo(0, 6);
    });
});
