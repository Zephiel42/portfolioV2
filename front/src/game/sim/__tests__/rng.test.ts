import { describe, expect, it } from "vitest";
import { mulberry32 } from "../rng";

describe("rng", () => {
    it("same seed gives the same sequence", () => {
        const a = mulberry32(42);
        const b = mulberry32(42);
        for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
        expect(mulberry32(1).next()).not.toBe(mulberry32(2).next());
    });
    it("range and int stay in bounds", () => {
        const r = mulberry32(7);
        for (let i = 0; i < 5000; i++) {
            const x = r.range(-3, 5);
            expect(x).toBeGreaterThanOrEqual(-3);
            expect(x).toBeLessThan(5);
            expect([4, 5, 6]).toContain(r.int(4, 6));
        }
    });
    it("pick respects zero weights", () => {
        const r = mulberry32(3);
        const seen = new Set<number>();
        for (let i = 0; i < 2000; i++) seen.add(r.pick([0, 5, 0, 1]));
        expect([...seen].sort()).toEqual([1, 3]);
        expect(r.pick([0, 0])).toBe(-1);
    });
    it("state is serialisable", () => {
        const a = mulberry32(9);
        a.next();
        const b = mulberry32(0);
        b.state = a.state;
        expect(b.next()).toBe(a.next());
    });
});
