import { describe, expect, it } from "vitest";
import { spawnBoss } from "../boss";
import { leadAim, pickTarget } from "../autoAim";
import { spawnEnemy } from "../core";
import { stepSim } from "../sim";
import { input, quietSim } from "./helpers";

function setup() {
    const s = quietSim();
    s.player.x = 0;
    s.player.y = 0;
    return s;
}

describe("auto-aim", () => {
    it("prefers the nearest target in front", () => {
        const s = setup();
        const front = spawnEnemy(s, "drone", 0, 5, 1)!;
        spawnEnemy(s, "drone", 0, -4.5, 1); // nearer, but behind
        expect(pickTarget(s, 0, 1)).toBe(front);
        const near = spawnEnemy(s, "drone", 0, 2, 1)!;
        expect(pickTarget(s, 0, 1)).toBe(near);
    });
    it("ignores targets beyond 16 u, except bosses", () => {
        const s = setup();
        spawnEnemy(s, "drone", 15, 7, 1);
        expect(pickTarget(s, 0, 1)).toBeNull();
        const b = spawnBoss(s, "warden")!;
        b.x = 0;
        b.y = 17;
        expect(pickTarget(s, 0, 1)).toBe(b);
    });
    it("leads linearly, clamped to 0.5 s", () => {
        const s = setup();
        const e = spawnEnemy(s, "drone", 0, 14, 1)!;
        e.vx = 10;
        e.vy = 0;
        const out = { x: 0, y: 0 };
        leadAim(s, e, out);
        // t = 14 / 28 = 0.5 s -> aim at (5, 14).
        expect(Math.atan2(out.y, out.x)).toBeCloseTo(Math.atan2(14, 5), 6);
        e.y = 15.9;
        leadAim(s, e, out);
        // t clamped at 0.5 s -> (5, 15.9).
        expect(Math.atan2(out.y, out.x)).toBeCloseTo(Math.atan2(15.9, 5), 6);
    });
    it("no target: null, and auto-fire does not shoot", () => {
        const s = setup();
        expect(pickTarget(s, 0, 1)).toBeNull();
        stepSim(s, input({ aimAuto: true, fire: true }));
        expect(s.pBullets.count).toBe(0);
        expect(s.target).toBe(-1);
        spawnEnemy(s, "drone", 0, 6, 1);
        stepSim(s, input({ aimAuto: true, fire: true }));
        expect(s.pBullets.count).toBe(1);
    });
});
