import { describe, expect, it } from "vitest";
import { spawnBoss } from "../boss";
import { bossHp } from "../core";
import { damageEnemy } from "../damage";
import { currentBoss, stepSim } from "../sim";
import { input, makeSim, quietSim, run } from "./helpers";

/** Step until the wave's boss has entered. */
function bossWave(wave: number) {
    const s = makeSim(3, { startWave: wave });
    s.player.x = 0;
    s.player.y = -9;
    run(s, 60 * 5, input());
    return s;
}

describe("mini-bosses", () => {
    it("waves 5 and 10 spawn the Warden and the Hive; HP at wave 15 is 60 * 1.35", () => {
        expect(currentBoss(bossWave(5))?.kind).toBe("warden");
        expect(currentBoss(bossWave(10))?.kind).toBe("hive");
        expect(currentBoss(bossWave(15))?.kind).toBe("warden");
        expect(bossHp("warden", 5)).toBe(60);
        expect(bossHp("warden", 15)).toBe(Math.round(60 * 1.35));
        expect(bossHp("hive", 20)).toBe(Math.round(90 * 1.35));
        expect(currentBoss(bossWave(15))?.maxHp).toBe(81);
    });
    it("is invulnerable while entering (1.5 s)", () => {
        const s = quietSim();
        const b = spawnBoss(s, "warden")!;
        damageEnemy(s, b, 10);
        expect(b.hp).toBe(60);
        run(s, 91, input());
        expect(b.enter).toBe(0);
        damageEnemy(s, b, 10);
        expect(b.hp).toBe(50);
    });
    it("phase B triggers once at 50%", () => {
        const s = quietSim();
        const b = spawnBoss(s, "warden")!;
        b.enter = 0;
        damageEnemy(s, b, 29);
        expect(b.st).toBe(0);
        damageEnemy(s, b, 1);
        expect(b.st).toBe(1);
        damageEnemy(s, b, 1);
        damageEnemy(s, b, 5);
        // No step in between: the event list holds every damage above.
        let n = 0;
        for (let k = 0; k < s.eventCount; k++) if (s.events[k].type === "bossPhase") n++;
        expect(n).toBe(1);
    });
    it("the Warden ring has 12 bullets", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = -9;
        const b = spawnBoss(s, "warden")!;
        b.enter = 0;
        b.y = 6;
        b.t0 = 0.001;
        b.t1 = 99;
        stepSim(s, input());
        expect(s.eBullets.count).toBe(12);
        const speeds = s.eBullets.items.slice(0, 12).map((x) => Math.hypot(x.vx, x.vy));
        for (const v of speeds) expect(v).toBeCloseTo(7, 6);
    });
    it("Hive plates block bullets and regrow after 10 s", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = -9;
        const h = spawnBoss(s, "hive")!;
        run(s, 95, input());
        expect(h.enter).toBe(0);
        const plate = s.plates[0];
        // Fire a bullet straight at plate 0 from just below it.
        const bl = s.pBullets.acquire()!;
        bl.x = bl.px = plate.x;
        bl.y = bl.py = plate.y - 0.6;
        bl.vx = 0;
        bl.vy = 0.1;
        bl.r = 0.16;
        bl.life = 1;
        bl.dmg = 6;
        stepSim(s, input());
        expect(plate.alive).toBe(false);
        expect(h.hp).toBe(h.maxHp);
        run(s, 60 * 9, input());
        expect(plate.alive).toBe(false);
        run(s, 62, input());
        expect(plate.alive).toBe(true);
        expect(plate.hp).toBe(6);
    });
    it("boss death drops 2 pickups and heals 1", () => {
        const s = quietSim();
        s.player.hp = 3;
        const b = spawnBoss(s, "warden")!;
        b.enter = 0;
        b.x = 0;
        b.y = 5;
        s.player.x = 10;
        s.player.y = -9;
        damageEnemy(s, b, 999);
        expect(s.pickups.count).toBe(2);
        expect(s.player.hp).toBe(4);
        let dead = 0;
        for (let k = 0; k < s.eventCount; k++) if (s.events[k].type === "bossDead") dead++;
        expect(dead).toBe(1);
    });
});
