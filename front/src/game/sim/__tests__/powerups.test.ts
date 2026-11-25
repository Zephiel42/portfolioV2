import { describe, expect, it } from "vitest";
import { TUNING } from "../constants";
import { applyPower, powerWeights, rollDrop, spawnPickup } from "../powerups";
import { stepSim } from "../sim";
import type { EnemyKind } from "../types";
import { input, quietSim, run } from "./helpers";

describe("power-ups", () => {
    it("drop rates converge within +-2% over 20k kills", () => {
        for (const kind of ["drone", "charger", "gunship", "astS", "astM", "astL"] as EnemyKind[]) {
            const s = quietSim(17);
            s.player.hp = 3; // heal possible
            let drops = 0;
            const n = 20000;
            for (let i = 0; i < n; i++) {
                s.killsSinceDrop = 0; // measure the raw chance, not the pity
                rollDrop(s, kind, 0, 0);
                if (s.pickups.count > 0) {
                    drops++;
                    s.pickups.clear();
                }
            }
            const want = TUNING.power.drop[kind as keyof typeof TUNING.power.drop];
            expect(Math.abs(drops / n - want), kind).toBeLessThan(0.02);
        }
    });
    it("pity forces a drop after 25 kills with no drop", () => {
        const s = quietSim(1);
        for (let i = 0; i < 24; i++) rollDrop(s, "astL", 0, 0); // 0% chance
        expect(s.pickups.count).toBe(0);
        rollDrop(s, "astL", 0, 0);
        expect(s.pickups.count).toBe(1);
        expect(s.killsSinceDrop).toBe(0);
    });
    it("heal weight is 0 at full HP and doubles at HP <= 2", () => {
        const s = quietSim();
        expect(powerWeights(s)[3]).toBe(0);
        s.player.hp = 4;
        expect(powerWeights(s)[3]).toBe(20);
        s.player.hp = 2;
        expect(powerWeights(s)[3]).toBe(40);
        s.player.hp = 5;
        for (let i = 0; i < 300; i++) {
            spawnPickup(s, 0, 0, false);
            expect(s.pickups.items[0].kind).not.toBe("heal");
            s.pickups.clear();
        }
    });
    it("max 3 pickups on the field; they despawn after 8 s", () => {
        const s = quietSim();
        s.player.x = 15;
        s.player.y = -9;
        for (let i = 0; i < 5; i++) spawnPickup(s, -5 + i, 5, false);
        expect(s.pickups.count).toBe(3);
        run(s, 60 * 8 - 2, input());
        expect(s.pickups.count).toBe(3);
        run(s, 3, input());
        expect(s.pickups.count).toBe(0);
    });
    it("re-pickup refreshes the duration without stacking", () => {
        const s = quietSim();
        applyPower(s, "spread");
        run(s, 300, input());
        expect(s.player.spreadT).toBeCloseTo(5, 6);
        applyPower(s, "spread");
        expect(s.player.spreadT).toBe(10);
        applyPower(s, "spread");
        expect(s.player.spreadT).toBe(10);
        applyPower(s, "shield");
        applyPower(s, "shield");
        expect(s.player.shieldHits).toBe(2);
    });
    it("the shield lasts 12 s at most", () => {
        const s = quietSim();
        applyPower(s, "shield");
        run(s, 60 * 12 + 2, input());
        expect(s.player.shieldHits).toBe(0);
    });
    it("the magnet pulls a nearby pickup to the ship, which picks it up (+50)", () => {
        const s = quietSim();
        s.player.x = 0;
        s.player.y = 0;
        spawnPickup(s, 2.2, 0, false);
        const k = s.pickups.items[0];
        stepSim(s, input());
        expect(k.x).toBeLessThan(2.2);
        let picked = false;
        for (let i = 0; i < 60 && !picked; i++) {
            stepSim(s, input());
            for (let e = 0; e < s.eventCount; e++) if (s.events[e].type === "pickup") picked = true;
        }
        expect(picked).toBe(true);
        expect(s.stats.score).toBe(50);
    });
});
