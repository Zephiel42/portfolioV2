import { afterEach, describe, expect, it, vi } from "vitest";
import { BEST_KEY, _resetBestMemory, loadBest, saveBest } from "../best";

function stubStorage(impl: Partial<Storage>) {
    vi.stubGlobal("localStorage", impl as Storage);
}

afterEach(() => {
    vi.unstubAllGlobals();
    _resetBestMemory();
});

describe("best score", () => {
    it("round-trips through localStorage", () => {
        const map = new Map<string, string>();
        stubStorage({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) });
        expect(loadBest()).toBeNull();
        expect(saveBest(1234, 4, 1000)).toBe(true);
        expect(JSON.parse(map.get(BEST_KEY)!)).toEqual({ score: 1234, wave: 4, at: 1000 });
        expect(loadBest()).toEqual({ score: 1234, wave: 4, at: 1000 });
        expect(saveBest(1000, 9)).toBe(false);
        expect(loadBest()!.score).toBe(1234);
        expect(saveBest(2000, 6, 2000)).toBe(true);
        expect(loadBest()).toEqual({ score: 2000, wave: 6, at: 2000 });
    });
    it("falls back to memory when localStorage throws", () => {
        stubStorage({
            getItem: () => {
                throw new Error("blocked");
            },
            setItem: () => {
                throw new Error("blocked");
            },
        });
        expect(() => loadBest()).not.toThrow();
        expect(loadBest()).toBeNull();
        expect(saveBest(500, 2, 1)).toBe(true);
        expect(loadBest()).toEqual({ score: 500, wave: 2, at: 1 });
        expect(saveBest(400, 2)).toBe(false);
    });
    it("works without any localStorage", () => {
        vi.stubGlobal("localStorage", undefined);
        expect(loadBest()).toBeNull();
        expect(saveBest(10, 1, 5)).toBe(true);
        expect(loadBest()!.score).toBe(10);
    });
    it("ignores corrupt values", () => {
        for (const raw of ["{not json", '{"score":"x"}', "null", '{"score":-5,"wave":1,"at":1}', "42"]) {
            stubStorage({ getItem: () => raw, setItem: () => {} });
            expect(loadBest(), raw).toBeNull();
        }
    });
});
