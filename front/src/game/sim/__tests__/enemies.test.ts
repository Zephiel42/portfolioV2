import { describe, expect, it } from "vitest";
import { TUNING } from "../constants";
import { spawnEnemy } from "../core";
import { damageEnemy } from "../damage";
import { stepSim } from "../sim";
import { CH_APPROACH, CH_DASH, CH_RECOVER, CH_TELEGRAPH } from "../types";
import { alive, input, quietSim, run } from "./helpers";

const DT = 1 / 60;

describe("enemies", () => {
    it("a drone dies on contact and gives 10 points", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = 0;
        const d = spawnEnemy(s, "drone", 3, 0, 1)!;
        d.inside = true;
        const ev = run(s, 60, input());
        const kill = ev.find((e) => e.type === "kill");
        expect(kill?.kind).toBe("drone");
        expect(kill?.value).toBe(10);
        // Score = the kill, plus a pickup if the 5% drop happened to land on the ship.
        const pickups = ev.filter((e) => e.type === "pickup").reduce((a, e) => a + e.value, 0);
        expect(s.stats.score - pickups).toBe(10);
        expect(s.player.hp).toBe(4);
        expect(alive(s)).toHaveLength(0);
    });
    it("charger: approach, 0.6 s telegraph at 9 u, 0.7 s dash at 22 u/s, then recover", () => {
        const s = quietSim();
        s.player.x = -3;
        s.player.y = 0;
        const c = spawnEnemy(s, "charger", -15, 0, 1)!;
        c.inside = true;
        const pin = input();
        let steps = 0;
        while (c.st === CH_APPROACH && steps < 600) {
            stepSim(s, pin);
            steps++;
            s.player.x = -3;
            s.player.y = 0;
        }
        expect(c.st).toBe(CH_TELEGRAPH);
        expect(Math.hypot(c.x - s.player.x, c.y - s.player.y)).toBeLessThan(9);
        expect(Math.hypot(c.x - s.player.x, c.y - s.player.y)).toBeGreaterThan(9 - 4 * DT - 1e-6);
        let tele = 0;
        while (c.st === CH_TELEGRAPH) {
            stepSim(s, pin);
            tele++;
            if (c.st === CH_TELEGRAPH) expect(Math.hypot(c.vx, c.vy)).toBe(0);
        }
        expect(tele).toBe(36); // 0.6 s
        expect(c.st).toBe(CH_DASH);
        expect(Math.hypot(c.vx, c.vy)).toBeCloseTo(22, 6);
        // Move the player out of the way so the dash runs its full course (it ends at x ~ 3.4).
        s.player.x = 0;
        s.player.y = 9;
        let dash = 0;
        while (c.st === CH_DASH) {
            stepSim(s, pin);
            dash++;
        }
        expect(dash).toBe(42); // 0.7 s
        expect(c.st).toBe(CH_RECOVER);
    });
    it("charger: a wall stops the dash", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = -9.5;
        const c = spawnEnemy(s, "charger", 0, -3, 1)!;
        c.inside = true;
        c.st = CH_DASH;
        c.t0 = 0.7;
        c.vx = 0;
        c.vy = -22;
        s.player.x = 10;
        run(s, 30, input());
        expect(c.st).not.toBe(CH_DASH);
        expect(c.y).toBeGreaterThanOrEqual(-10 + c.r - 1e-9);
    });
    it("gunship: first burst 1.2 s after entering, 3 shots 0.12 s apart, every 2.4 s", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = -8;
        const g = spawnEnemy(s, "gunship", 0, 4, 1)!;
        const shotsAt: number[] = [];
        let entered = -1;
        for (let i = 0; i < 60 * 5; i++) {
            stepSim(s, input());
            s.player.x = 0;
            s.player.y = -8;
            if (entered < 0 && g.inside) entered = i;
            for (let k = 0; k < s.eventCount; k++) if (s.events[k].type === "enemyShot") shotsAt.push(i);
        }
        expect(entered).toBe(0);
        const rel = shotsAt.map((i) => (i - entered) * DT);
        expect(rel.length).toBeGreaterThanOrEqual(6);
        expect(rel[0]).toBeCloseTo(1.2, 1);
        expect(rel[1] - rel[0]).toBeCloseTo(0.12, 1);
        expect(rel[2] - rel[1]).toBeCloseTo(0.12, 1);
        expect(rel[3] - rel[0]).toBeCloseTo(2.4, 1);
        expect(s.eBullets.count).toBeGreaterThan(0);
        const b = s.eBullets.items[0];
        expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(11, 6);
    });
    it("gunship contact: it takes 2, the player takes 1", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = 0;
        const g = spawnEnemy(s, "gunship", 0.5, 0, 1)!;
        g.inside = true;
        g.t0 = 99; // no burst during the test
        stepSim(s, input());
        expect(g.hp).toBe(2);
        expect(s.player.hp).toBe(4);
        expect(g.dead).toBe(false);
    });
    it("asteroid splits: L -> 2 M -> 4 S; 7 kills worth 20 + 30 + 40", () => {
        const s = quietSim();
        s.player.x = 15;
        s.player.y = -9;
        const L = spawnEnemy(s, "astL", 0, 0, 1)!;
        L.inside = true;
        L.vx = 1;
        let kills = 0;
        let base = 0;
        const sizes: string[] = [];
        for (let guard = 0; guard < 20 && alive(s).length > 0; guard++) {
            for (const e of alive(s)) damageEnemy(s, e, 99);
            for (let k = 0; k < s.eventCount; k++) {
                const ev = s.events[k];
                if (ev.type === "kill") {
                    kills++;
                    base += ev.base;
                    sizes.push(ev.kind!);
                }
            }
            s.eventCount = 0;
            stepSim(s, input());
        }
        expect(kills).toBe(7);
        expect(base).toBe(20 + 30 + 40);
        expect(sizes.filter((k) => k === "astM")).toHaveLength(2);
        expect(sizes.filter((k) => k === "astS")).toHaveLength(4);
    });
    it("split children fly at +-35 deg from the parent's velocity", () => {
        const s = quietSim();
        const L = spawnEnemy(s, "astL", 0, 0, 1)!;
        L.inside = true;
        L.vx = 2.2;
        L.vy = 0;
        damageEnemy(s, L, 6);
        const kids = alive(s).filter((e) => e.kind === "astM");
        expect(kids).toHaveLength(2);
        const angles = kids.map((k) => Math.round((Math.atan2(k.vy, k.vx) * 180) / Math.PI)).sort((a, b) => a - b);
        expect(angles).toEqual([-35, 35]);
        expect(Math.hypot(kids[0].vx, kids[0].vy)).toBeCloseTo(TUNING.asteroid.M.speed, 6);
    });
    it("asteroids bounce once inside", () => {
        const s = quietSim();
        s.player.x = -14;
        s.player.y = -8;
        const a = spawnEnemy(s, "astS", 14, 0, 1)!;
        a.vx = 4.5;
        a.vy = 0;
        run(s, 60, input());
        expect(a.inside).toBe(true);
        expect(a.vx).toBeLessThan(0);
        expect(a.x).toBeLessThanOrEqual(16 - a.r + 1e-9);
    });
});
