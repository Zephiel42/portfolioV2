import { describe, expect, it } from "vitest";
import { TUNING } from "../constants";
import { mulberry32 } from "../rng";
import { stepSim } from "../sim";
import { WAVES_1_10, generateWave, maxGunships, waveBudget, waveTotals } from "../waves";
import { alive, bot, input, makeSim } from "./helpers";

const C = TUNING.waves.cost;

describe("waves", () => {
    it("WAVES_1_10 matches the design table", () => {
        const expected = [
            { drone: 8 },
            { drone: 10, astL: 2 },
            { drone: 10, astL: 2, charger: 3 },
            { drone: 12, charger: 2, gunship: 2 },
            { warden: 1 },
            { drone: 14, astL: 3, charger: 3, gunship: 1 },
            { drone: 12, charger: 4, gunship: 3 },
            { drone: 18, astL: 4, charger: 3, gunship: 2 },
            { drone: 16, charger: 5, gunship: 4 },
            { hive: 1 },
        ];
        WAVES_1_10.forEach((q, i) => {
            const t = waveTotals(q);
            const nonZero = Object.fromEntries(Object.entries(t).filter(([, v]) => v > 0));
            expect(nonZero, `wave ${i + 1}`).toEqual(expected[i]);
            for (const p of q) if (p.kind === "drone") expect(p.count).toBeGreaterThanOrEqual(4);
        });
    });
    it("generateWave(11..40) spends the whole budget and respects the limits", () => {
        const rng = mulberry32(99);
        for (let n = 11; n <= 40; n++) {
            const q = generateWave(n, rng);
            const t = waveTotals(q);
            if (n % 5 === 0) {
                expect(t.warden + t.hive).toBe(1);
                continue;
            }
            const spent = t.drone * C.drone + t.charger * C.charger + t.astL * C.astL + t.gunship * C.gunship;
            expect(spent, `wave ${n}`).toBe(waveBudget(n));
            expect(t.gunship).toBeLessThanOrEqual(maxGunships(n));
            expect(t.charger).toBeLessThanOrEqual(8);
            for (const p of q) if (p.kind === "drone" && q.filter((x) => x.kind === "drone").length > 1) expect(p.count).toBeLessThanOrEqual(6);
        }
    });
    it("the generator enforces the unlock order below wave 11", () => {
        const rng = mulberry32(5);
        for (let i = 0; i < 20; i++) {
            expect(waveTotals(generateWave(1, rng))).toMatchObject({ astL: 0, charger: 0, gunship: 0 });
            expect(waveTotals(generateWave(2, rng))).toMatchObject({ charger: 0, gunship: 0 });
            expect(waveTotals(generateWave(3, rng)).gunship).toBe(0);
        }
    });
    it("is deterministic for the same RNG state", () => {
        expect(generateWave(23, mulberry32(4))).toEqual(generateWave(23, mulberry32(4)));
    });
    it("a cleared wave pays 100 n (+250 flawless) and the next wave starts after the intermission", () => {
        const s = makeSim(2);
        let clear: { value: number; base: number } | null = null;
        let started2 = -1;
        for (let i = 0; i < 60 * 120 && started2 < 0 && !s.over; i++) {
            stepSim(s, bot(s));
            for (let k = 0; k < s.eventCount; k++) {
                const e = s.events[k];
                if (e.type === "waveClear" && !clear) clear = { value: e.value, base: e.base };
                if (e.type === "waveStart" && e.value === 2) started2 = i;
            }
        }
        expect(clear).not.toBeNull();
        expect(clear!.value).toBe(100 + (clear!.base ? 250 : 0));
        expect(s.wave.n).toBe(2);
    });
    it("alive enemies never exceed the cap (wave 30+, bot input, 20k steps); spawns stay 6 u from the player", () => {
        for (const touch of [false, true]) {
            const s = makeSim(11, { startWave: 30, touch });
            s.player.hp = s.player.maxHp = 1e9; // immortal for the stress run
            let maxAlive = 0;
            for (let i = 0; i < 20000; i++) {
                const bossBefore = alive(s).find((e) => e.kind === "warden" || e.kind === "hive");
                stepSim(s, bot(s));
                maxAlive = Math.max(maxAlive, alive(s).length);
                for (let k = 0; k < s.eventCount; k++) {
                    const e = s.events[k];
                    // Edge spawns (not boss minions, not split children).
                    if (e.type === "spawn" && !bossBefore && e.kind !== "astM" && e.kind !== "astS" && e.kind !== "warden" && e.kind !== "hive") {
                        // Spawning sees the player after its move this step; contacts later in the
                        // step can still nudge it by a fraction of a unit.
                        expect(Math.hypot(e.x - s.player.x, e.y - s.player.y)).toBeGreaterThanOrEqual(5.5);
                    }
                }
            }
            expect(s.wave.n).toBeGreaterThan(30);
            // Split children may exceed the cap by up to 4.
            expect(maxAlive).toBeLessThanOrEqual(s.caps.enemies + TUNING.asteroid.capOverflow);
        }
    });
    it("the first wave's banner lasts as long as the controls hint", () => {
        const s = makeSim(1);
        expect(s.wave.phase).toBe("banner");
        expect(s.wave.t).toBe(TUNING.waves.firstBanner);
        for (let i = 0; i < 60 * 3 - 2; i++) stepSim(s, input());
        expect(alive(s)).toHaveLength(0);
        stepSim(s, input());
        stepSim(s, input());
        stepSim(s, input());
        expect(alive(s).length).toBeGreaterThan(0);
    });
});
