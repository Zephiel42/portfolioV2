import { describe, expect, it } from "vitest";
import { FACE_FRAMES, FACE_IDS, faceToLocal, localToFace } from "../../layout/faceFrames";
import { G, H } from "../constants";
import { faceOf, gravityAt } from "../gravity";

describe("face frames", () => {
    it("U x V = n and frames are orthonormal", () => {
        for (const id of FACE_IDS) {
            const { n, U, V } = FACE_FRAMES[id];
            const c = { x: U.y * V.z - U.z * V.y, y: U.z * V.x - U.x * V.z, z: U.x * V.y - U.y * V.x };
            expect([c.x + 0, c.y + 0, c.z + 0]).toEqual([n.x + 0, n.y + 0, n.z + 0]);
            expect(U.x * V.x + U.y * V.y + U.z * V.z).toBe(0);
        }
    });
    it("faceToLocal / localToFace round-trip", () => {
        for (const id of FACE_IDS) {
            const p = faceToLocal(id, 1.25, -2.5, 0.3);
            const l = localToFace(id, p);
            expect(l.u).toBeCloseTo(1.25, 12);
            expect(l.v).toBeCloseTo(-2.5, 12);
            expect(l.h).toBeCloseTo(0.3, 12);
        }
    });
});

describe("gravity", () => {
    it("is exactly -G*n above every face interior", () => {
        for (const id of FACE_IDS) {
            const n = FACE_FRAMES[id].n;
            for (const [u, v, h] of [
                [0, 0, 0.3],
                [3.9, -4.2, 0.1],
                [-4.5, 4.5, 3],
            ]) {
                const g = gravityAt(faceToLocal(id, u, v, h));
                expect(g.x + 0).toBe(-G * n.x + 0);
                expect(g.y + 0).toBe(-G * n.y + 0);
                expect(g.z + 0).toBe(-G * n.z + 0);
            }
        }
    });

    it("has constant magnitude G outside the core", () => {
        for (const p of [
            { x: 7, y: 7, z: 0 },
            { x: 6, y: -6, z: 6 },
            { x: 0.1, y: 5.01, z: -4.9 },
        ]) {
            const g = gravityAt(p);
            expect(Math.hypot(g.x, g.y, g.z)).toBeCloseTo(G, 9);
        }
    });

    it("rotates continuously around an edge (no jumps)", () => {
        // Walk a quarter circle of radius 0.8 around the top/right edge line.
        const c = H - 0.4;
        let prev = gravityAt({ x: c - 1, y: c + 0.8, z: 0 });
        for (let i = 0; i <= 400; i++) {
            const a = (i / 400) * (Math.PI / 2);
            const p = i === 0 ? { x: c - 1, y: c + 0.8, z: 0 } : { x: c + 0.8 * Math.sin(a), y: c + 0.8 * Math.cos(a), z: 0 };
            const g = gravityAt(p);
            expect(Math.hypot(g.x - prev.x, g.y - prev.y, g.z - prev.z)).toBeLessThan(0.1 * G);
            prev = g;
        }
        // Ends pointing at -x (right face gravity).
        expect(prev.x).toBeCloseTo(-G, 6);
    });

    it("also continuous across a corner", () => {
        const c = H - 0.4;
        let prev = gravityAt({ x: c + 0.5, y: c + 0.5, z: c - 0.5 });
        for (let i = 1; i <= 200; i++) {
            const p = { x: c + 0.5, y: c + 0.5, z: c - 0.5 + i * 0.005 };
            const g = gravityAt(p);
            expect(Math.hypot(g.x - prev.x, g.y - prev.y, g.z - prev.z)).toBeLessThan(0.05 * G);
            prev = g;
        }
    });

    it("faceOf picks the dominant face with hysteresis", () => {
        const up = (a: number) => ({ x: Math.sin(a), y: Math.cos(a), z: 0 });
        expect(faceOf(up(0.1))).toBe("top");
        expect(faceOf(up(1.4))).toBe("right");
        const just = Math.PI / 4 + 0.01; // right wins by ~0.014 on dot
        expect(faceOf(up(just))).toBe("right");
        expect(faceOf(up(just), "top")).toBe("top");
        const clear = Math.PI / 4 + 0.03; // right wins by ~0.042
        expect(faceOf(up(clear), "top")).toBe("right");
        // and back
        expect(faceOf(up(Math.PI / 4 - 0.01), "right")).toBe("right");
        expect(faceOf(up(Math.PI / 4 - 0.03), "right")).toBe("top");
    });
});
