// Balance smoke tests with pinned seeds (deterministic, so not flaky).
import { describe, expect, it } from "vitest";
import { stepSim } from "../sim";
import { bot, input, makeSim } from "./helpers";

const MAX_STEPS = 60 * 600;

function play(seed: number, withBot: boolean) {
    const s = makeSim(seed);
    const idle = input();
    for (let i = 0; i < MAX_STEPS && !s.over; i++) stepSim(s, withBot ? bot(s) : idle);
    return s;
}

describe("balance smoke", () => {
    it("an idle player dies before the end of wave 4", () => {
        for (const seed of [1, 2, 3, 4, 5]) {
            const s = play(seed, false);
            expect(s.over, `seed ${seed}`).toBe(true);
            expect(s.wave.n, `seed ${seed}`).toBeLessThanOrEqual(4);
        }
    });
    it("a kite-and-shoot bot reaches wave 3 on at least 4 of 5 seeds", () => {
        const reached = [1, 2, 3, 4, 5].map((seed) => play(seed, true).wave.n);
        expect(reached.filter((w) => w >= 3).length, reached.join(",")).toBeGreaterThanOrEqual(4);
        // Runs stay short: the bot dies within 10 minutes of sim time.
        for (const seed of [1, 2]) expect(play(seed, true).stats.time).toBeLessThan(600);
    });
});
