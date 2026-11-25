import { describe, expect, it } from "vitest";
import { TUNING } from "../constants";
import { spawnEnemy } from "../core";
import { stepSim } from "../sim";
import { events, input, quietSim, run } from "./helpers";

const fire = input({ fire: true, aimX: 0, aimY: 1 });
const shots = (ev: { type: string }[]) => ev.filter((e) => e.type === "shot").length;

describe("blaster", () => {
    it("60 steps of fire: 7 shots at 0.16 s, 13 with rapid fire", () => {
        expect(shots(run(quietSim(), 60, fire))).toBe(7);
        const r = quietSim();
        r.player.rapidT = 10;
        expect(shots(run(r, 60, fire))).toBe(13);
    });
    it("fires immediately on trigger, from 0.8 u ahead, at 28 u/s", () => {
        const s = quietSim();
        stepSim(s, fire);
        expect(events(s, "shot")).toHaveLength(1);
        expect(s.pBullets.count).toBe(1);
        const b = s.pBullets.items[0];
        expect(b.vy).toBeCloseTo(28, 6);
        expect(b.vx).toBeCloseTo(0, 6);
        // Spawned at the muzzle, then moved for one step.
        expect(b.y - s.player.y).toBeCloseTo(0.8 + 28 / 60, 6);
    });
    it("spread: 3 bullets at +-12 deg; spread + rapid: 5 bullets every 0.10 s", () => {
        const s = quietSim();
        s.player.spreadT = 10;
        stepSim(s, fire);
        const angles = s.pBullets.items
            .slice(0, s.pBullets.count)
            .map((b) => Math.round((Math.atan2(b.vy, b.vx) * 180) / Math.PI))
            .sort((a, b) => a - b);
        expect(angles).toEqual([78, 90, 102]);
        const r = quietSim();
        r.player.spreadT = r.player.rapidT = 20;
        stepSim(r, fire);
        expect(r.pBullets.count).toBe(5);
        expect(shots(run(r, 59, fire)) + 1).toBe(10);
    });
    it("a bullet expires after 0.9 s", () => {
        const s = quietSim();
        s.player.x = -15;
        s.player.y = 0;
        stepSim(s, input({ fire: true, aimX: 1, aimY: 0 }));
        s.pBullets.items[0].vx = 15; // stays inside the arena for its whole life
        run(s, 52, input()); // 53 steps = 0.883 s
        expect(s.pBullets.count).toBe(1);
        run(s, 2, input()); // 0.917 s
        expect(s.pBullets.count).toBe(0);
    });
    it("recycles the oldest bullet when the pool is full", () => {
        const s = quietSim();
        const cap = s.pBullets.capacity;
        expect(cap).toBe(TUNING.caps.desktop.playerBullets);
        for (let i = 0; i < cap; i++) {
            const b = s.pBullets.acquire()!;
            b.x = b.y = b.vx = b.vy = 0;
            b.life = 0.5 + i * 0.001;
            b.r = 0.16;
        }
        const oldest = s.pBullets.items[0];
        stepSim(s, fire);
        expect(s.pBullets.count).toBe(cap);
        expect(oldest.life).toBeGreaterThan(0.85);
        expect(oldest.vy).toBeCloseTo(28, 6);
    });
    it("a bullet damages the first enemy it touches", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = -5;
        const e = spawnEnemy(s, "astL", 0, 0, 1)!;
        e.inside = true;
        e.vx = e.vy = 0;
        const ev = run(s, 20, (_, i) => input({ fire: i === 0, aimX: 0, aimY: 1 }));
        expect(e.hp).toBe(5);
        expect(ev.some((x) => x.type === "enemyHit")).toBe(true);
        expect(s.pBullets.count).toBe(0);
    });
});
