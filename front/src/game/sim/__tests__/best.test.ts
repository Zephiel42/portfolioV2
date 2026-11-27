import { afterEach, describe, expect, it, vi } from "vitest";
import { BEST_KEY, _resetBestMemory, loadBest, saveBest } from "../best";
import type { VoyageResult } from "../types";

function stubStorage(impl: Partial<Storage>) {
    vi.stubGlobal("localStorage", impl as Storage);
}

const result = (o: Partial<VoyageResult>): VoyageResult => ({
    complete: true,
    progress: 1,
    score: 0,
    crystals: 0,
    crystalsTotal: 100,
    nearMisses: 0,
    hits: 0,
    shields: 3,
    time: 180,
    stars: 1,
    ...o,
});

afterEach(() => {
    vi.unstubAllGlobals();
    _resetBestMemory();
});

describe("best voyage", () => {
    it("uses its own key", () => {
        expect(BEST_KEY).toBe("cubeworld.voyage.best.v1");
    });

    it("round-trips through localStorage, keeping each best on its own", () => {
        const map = new Map<string, string>();
        stubStorage({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) });
        expect(loadBest()).toBeNull();
        expect(saveBest(result({ score: 1234, stars: 2 }), 1000).newBest).toBe(true);
        expect(JSON.parse(map.get(BEST_KEY)!)).toEqual({ score: 1234, stars: 2, progress: 1, at: 1000 });
        // A lower score is not a new best, but a better star count is still kept.
        const r = saveBest(result({ score: 900, stars: 3 }), 2000);
        expect(r.newBest).toBe(false);
        expect(r.best).toEqual({ score: 1234, stars: 3, progress: 1, at: 1000 });
        expect(saveBest(result({ score: 2000, stars: 1 }), 3000).newBest).toBe(true);
        expect(loadBest()).toEqual({ score: 2000, stars: 3, progress: 1, at: 3000 });
    });

    it("keeps the furthest progress of lost runs", () => {
        const map = new Map<string, string>();
        stubStorage({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) });
        saveBest(result({ complete: false, progress: 0.4, score: 300, stars: 0 }), 1);
        saveBest(result({ complete: false, progress: 0.64, score: 200, stars: 0 }), 2);
        expect(loadBest()).toEqual({ score: 300, stars: 0, progress: 0.64, at: 1 });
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
        expect(saveBest(result({ score: 500 }), 1).newBest).toBe(true);
        expect(loadBest()).toMatchObject({ score: 500, at: 1 });
        expect(saveBest(result({ score: 400 })).newBest).toBe(false);
    });

    it("works without any localStorage, or when touching it throws", () => {
        vi.stubGlobal("localStorage", undefined);
        expect(loadBest()).toBeNull();
        expect(saveBest(result({ score: 10 }), 5).newBest).toBe(true);
        expect(loadBest()!.score).toBe(10);
        _resetBestMemory();
        Object.defineProperty(globalThis, "localStorage", {
            configurable: true,
            get() {
                throw new Error("SecurityError");
            },
        });
        try {
            expect(() => saveBest(result({ score: 20 }))).not.toThrow();
            expect(loadBest()!.score).toBe(20);
        } finally {
            delete (globalThis as { localStorage?: unknown }).localStorage;
        }
    });

    it("ignores corrupt values", () => {
        for (const raw of [
            "{not json",
            '{"score":"x"}',
            "null",
            "42",
            '{"score":-5,"stars":1,"progress":1,"at":1}',
            '{"score":5,"stars":9,"progress":1,"at":1}',
            '{"score":5,"stars":1,"progress":2,"at":1}',
            '{"score":5,"stars":1,"progress":1}',
        ]) {
            stubStorage({ getItem: () => raw, setItem: () => {} });
            expect(loadBest(), raw).toBeNull();
        }
    });

    it("does not record an empty run, nor odd numbers", () => {
        const map = new Map<string, string>();
        stubStorage({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) });
        expect(saveBest(result({ complete: false, score: 0, stars: 0, progress: 0 }))).toEqual({ newBest: false, best: null });
        expect(map.size).toBe(0);
        expect(saveBest(result({ score: NaN, stars: Infinity, progress: -3 })).best).toBeNull();
        saveBest(result({ score: NaN, stars: 2.7, progress: 7 }), 7);
        expect(loadBest()).toEqual({ score: 0, stars: 2, progress: 1, at: 7 });
    });
});
