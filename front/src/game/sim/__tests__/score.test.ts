import { describe, expect, it } from "vitest";
import { hitPlayer } from "../damage";
import { applyPower } from "../powerups";
import { addKillScore, comboMult, waveBonus } from "../score";
import { input, quietSim, run } from "./helpers";

describe("score and combo", () => {
    it("multiplier steps: 1, 1.5 at 5, 2 at 10, capped at 4", () => {
        expect(comboMult(0)).toBe(1);
        expect(comboMult(4)).toBe(1);
        expect(comboMult(5)).toBe(1.5);
        expect(comboMult(10)).toBe(2);
        expect(comboMult(30)).toBe(4);
        expect(comboMult(100)).toBe(4);
    });
    it("kills bump the combo and are multiplied", () => {
        const s = quietSim();
        let total = 0;
        for (let i = 0; i < 5; i++) total += addKillScore(s, 10);
        expect(s.combo).toBe(5);
        expect(total).toBe(10 * 4 + 15);
        expect(s.stats.maxCombo).toBe(5);
        expect(s.stats.kills).toBe(5);
    });
    it("the combo expires after 2.5 s", () => {
        const s = quietSim();
        addKillScore(s, 10);
        run(s, 149, input());
        expect(s.combo).toBe(1);
        run(s, 2, input());
        expect(s.combo).toBe(0);
    });
    it("a hit resets the combo; a shield-absorbed hit does not", () => {
        const s = quietSim();
        for (let i = 0; i < 6; i++) addKillScore(s, 10);
        applyPower(s, "shield");
        hitPlayer(s, 1, 0, 0);
        expect(s.combo).toBe(6);
        s.player.shieldHits = 0;
        hitPlayer(s, 1, 0, 0);
        expect(s.combo).toBe(0);
    });
    it("wave bonus is 100 n, plus 250 when flawless", () => {
        expect(waveBonus(3, false)).toBe(300);
        expect(waveBonus(3, true)).toBe(550);
    });
});
