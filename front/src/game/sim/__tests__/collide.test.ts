import { describe, expect, it } from "vitest";
import { hitTest, lateralDistance, obstaclePos, surfaceDistance } from "../collide";
import { SHIP_RADIUS } from "../constants";
import { paceS } from "../track";
import { obstacle } from "./fixtures";

describe("collisions", () => {
    it("spheres: hit inside r + ship radius, in all three path-space axes", () => {
        const o = obstacle({ t: 10, x: 1, y: -1, r: 1 });
        const s = o.s;
        const reach = 1 + SHIP_RADIUS;
        expect(hitTest(o, 10, s, 1, -1)).toBe(true);
        expect(hitTest(o, 10, s, 1 + reach - 0.01, -1)).toBe(true);
        expect(hitTest(o, 10, s, 1 + reach + 0.01, -1)).toBe(false);
        expect(hitTest(o, 10, s, 1, -1 - reach + 0.01)).toBe(true);
        expect(hitTest(o, 10, s - reach + 0.01, 1, -1)).toBe(true);
        expect(hitTest(o, 10, s + reach + 0.01, 1, -1)).toBe(false);
        // Diagonal in (ds, dx): 3D distance, not a box.
        const d = reach / Math.SQRT2;
        expect(hitTest(o, 10, s + d * 0.98, 1 + d * 0.98, -1)).toBe(true);
        expect(hitTest(o, 10, s + d * 1.02, 1 + d * 1.02, -1)).toBe(false);
        expect(surfaceDistance(o, 10, s, 4, -1)).toBeCloseTo(3 - 1 - SHIP_RADIUS, 9);
        expect(surfaceDistance(o, 10, s, 1, -1)).toBeLessThan(0);
        // A custom radius (a pickup's, say).
        expect(hitTest(o, 10, s, 2.4, -1, 0.5)).toBe(true);
        expect(hitTest(o, 10, s, 2.6, -1, 0.5)).toBe(false);
    });

    it("drift: the position moves linearly from (x, y) at tRef", () => {
        const o = obstacle({ t: 20, x: 2, y: 0, vx: -3, vy: 1, r: 0.8 });
        const p = { x: 0, y: 0 };
        expect(obstaclePos(o, 20, p)).toEqual({ x: 2, y: 0 });
        obstaclePos(o, 21, p);
        expect(p.x).toBeCloseTo(-1, 9);
        expect(p.y).toBeCloseTo(1, 9);
        obstaclePos(o, 18, p);
        expect(p.x).toBeCloseTo(8, 9);
        // The collision follows the drift.
        expect(hitTest(o, 21, o.s, -1, 1)).toBe(true);
        expect(hitTest(o, 21, o.s, 2, 0)).toBe(false);
        expect(lateralDistance(o, 20.5, 0.5, 0.5)).toBeCloseTo(0, 9);
    });

    it("beams: a capsule across the cross-section", () => {
        // Along x, centred at (0, 1), half length 4, thickness radius 0.5.
        const b = obstacle({ t: 30, kind: "beam", x: 0, y: 1, r: 0.5, len: 4, angle: 0 });
        const s = b.s;
        const reach = 0.5 + SHIP_RADIUS;
        expect(hitTest(b, 30, s, 3.9, 1)).toBe(true); // on the segment
        expect(hitTest(b, 30, s, -3.9, 1 + reach - 0.02)).toBe(true); // just above it
        expect(hitTest(b, 30, s, 0, 1 + reach + 0.02)).toBe(false);
        expect(hitTest(b, 30, s, 4 + reach - 0.02, 1)).toBe(true); // end cap
        expect(hitTest(b, 30, s, 4 + reach + 0.02, 1)).toBe(false);
        expect(hitTest(b, 30, s + reach - 0.02, 2, 1)).toBe(true); // thickness along s
        expect(hitTest(b, 30, s + reach + 0.02, 2, 1)).toBe(false);
        expect(lateralDistance(b, 30, 2, 4)).toBeCloseTo(3, 9);
        expect(lateralDistance(b, 30, 7, 5)).toBeCloseTo(5, 9); // from the end point (4, 1)
    });

    it("beams: rotated and sweeping", () => {
        const b = obstacle({ t: 40, kind: "beam", x: 0, y: 0, r: 0.4, len: 5, angle: Math.PI / 2, vx: 2, vy: 0 });
        expect(hitTest(b, 40, b.s, 0, 4.5)).toBe(true); // vertical beam
        expect(hitTest(b, 40, b.s, 2, 0)).toBe(false);
        expect(hitTest(b, 41, b.s, 2, 0)).toBe(true); // it swept over to x = 2
        expect(surfaceDistance(b, 41, b.s, 5, -3)).toBeCloseTo(3 - 0.4 - SHIP_RADIUS, 9);
    });

    it("uses the obstacle's own arc length", () => {
        const o = obstacle({ t: 50, r: 1 });
        expect(o.s).toBeCloseTo(paceS(50), 9);
        expect(hitTest(o, 50, paceS(49), 0, 0)).toBe(false);
    });
});
