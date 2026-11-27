import { describe, expect, it } from "vitest";
import { DT, EDGE_SOFT, SHIP_LIMIT, SHIP_MAX_ACCEL, SHIP_MAX_SPEED } from "../constants";
import { newShip, resetShip, stepShip } from "../ship";
import type { ShipState, SimInput } from "../types";
import { input } from "./fixtures";

/** Step n times, checking the caps on every step; returns the max speed seen. */
function fly(ship: ShipState, inp: SimInput, n: number): number {
    let maxV = 0;
    for (let i = 0; i < n; i++) {
        const vx = ship.vx;
        const vy = ship.vy;
        stepShip(ship, inp, DT);
        const v = Math.hypot(ship.vx, ship.vy);
        maxV = Math.max(maxV, v);
        expect(v).toBeLessThanOrEqual(SHIP_MAX_SPEED + 1e-9);
        // The accel cap holds everywhere but the edge cushion.
        if (Math.hypot(ship.x, ship.y) < SHIP_LIMIT - EDGE_SOFT - 0.3) {
            expect(Math.hypot(ship.vx - vx, ship.vy - vy) / DT).toBeLessThanOrEqual(SHIP_MAX_ACCEL + 1e-6);
        }
        expect(Math.hypot(ship.x, ship.y)).toBeLessThanOrEqual(SHIP_LIMIT + 1e-9);
    }
    return maxV;
}

describe("ship control", () => {
    it("target: reaches the target, quickly and without overshoot", () => {
        const ship = newShip();
        const inp = input({ mode: "target", tx: 0.5, ty: -0.25 });
        const gx = 0.5 * SHIP_LIMIT;
        const gy = -0.25 * SHIP_LIMIT;
        let maxProj = 0;
        let arrived = -1;
        for (let i = 0; i < 120; i++) {
            fly(ship, inp, 1);
            const proj = (ship.x * gx + ship.y * gy) / Math.hypot(gx, gy);
            maxProj = Math.max(maxProj, proj);
            if (arrived < 0 && Math.hypot(ship.x - gx, ship.y - gy) < 0.1) arrived = i * DT;
        }
        expect(arrived).toBeGreaterThan(0.2); // it has weight
        expect(arrived).toBeLessThan(0.9); // but answers fast
        expect(maxProj).toBeLessThan(Math.hypot(gx, gy) + 0.05);
        expect(ship.x).toBeCloseTo(gx, 2);
        expect(ship.y).toBeCloseTo(gy, 2);
        // A far target is reached at full speed (a 12 u crossing in about a second).
        resetShip(ship, -SHIP_LIMIT * 0.9, 0);
        const maxV = fly(ship, input({ mode: "target", tx: 0.9, ty: 0 }), 70);
        expect(maxV).toBeGreaterThan(SHIP_MAX_SPEED * 0.95);
        expect(ship.x).toBeGreaterThan(SHIP_LIMIT * 0.85);
    });

    it("target: the target is clamped to the disc", () => {
        const ship = newShip();
        fly(ship, input({ mode: "target", tx: 3, ty: 3 }), 240);
        expect(Math.hypot(ship.x, ship.y)).toBeCloseTo(SHIP_LIMIT, 2);
        expect(ship.x).toBeCloseTo(ship.y, 3);
    });

    it("axis: accelerates to full speed in the given direction", () => {
        const ship = newShip();
        fly(ship, input({ mode: "axis", ax: 1, ay: 0 }), 20);
        expect(ship.vx).toBeGreaterThan(SHIP_MAX_SPEED * 0.9);
        expect(Math.abs(ship.vy)).toBeLessThan(1e-9);
        // Diagonal input is normalised: no faster diagonally.
        resetShip(ship);
        fly(ship, input({ mode: "axis", ax: 1, ay: 1 }), 15);
        expect(Math.hypot(ship.vx, ship.vy)).toBeLessThanOrEqual(SHIP_MAX_SPEED + 1e-9);
        // Reversing takes a moment (max accel).
        resetShip(ship);
        ship.vx = SHIP_MAX_SPEED;
        stepShip(ship, input({ mode: "axis", ax: -1, ay: 0 }), DT);
        expect(ship.vx).toBeCloseTo(SHIP_MAX_SPEED - SHIP_MAX_ACCEL * DT, 6);
    });

    it("none: coasts to a stop where it is", () => {
        const ship = newShip();
        ship.vx = 10;
        ship.vy = -6;
        fly(ship, input(), 90);
        expect(Math.hypot(ship.vx, ship.vy)).toBeLessThan(0.01);
        expect(Math.hypot(ship.x, ship.y)).toBeLessThan(2.5);
    });

    it("soft edge: pushing outwards slows down before the hard clamp", () => {
        const ship = newShip();
        let crossedSoft = -1;
        const steps: number[] = [];
        for (let i = 0; i < 240; i++) {
            fly(ship, input({ mode: "axis", ax: 1, ay: 0 }), 1);
            steps.push(ship.vx);
            if (crossedSoft < 0 && ship.x > SHIP_LIMIT - EDGE_SOFT) crossedSoft = i;
        }
        expect(crossedSoft).toBeGreaterThan(0);
        // Outward speed fades inside the soft band.
        expect(steps[crossedSoft + 6]).toBeLessThan(steps[crossedSoft - 1] * 0.75);
        expect(ship.x).toBeLessThanOrEqual(SHIP_LIMIT);
        expect(ship.x).toBeGreaterThan(SHIP_LIMIT - 0.05);
        // Sliding along the edge stays clamped.
        fly(ship, input({ mode: "axis", ax: 0.7, ay: 0.7 }), 240);
        expect(Math.hypot(ship.x, ship.y)).toBeLessThanOrEqual(SHIP_LIMIT + 1e-9);
        expect(ship.y).toBeGreaterThan(2);
        // A ship placed outside (e.g. by a bad state) is pulled back in.
        resetShip(ship, 20, 0);
        stepShip(ship, input(), DT);
        expect(Math.hypot(ship.x, ship.y)).toBeLessThanOrEqual(SHIP_LIMIT + 1e-9);
    });

    it("banks into horizontal moves and pitches with vertical ones", () => {
        const ship = newShip();
        fly(ship, input({ mode: "axis", ax: 1, ay: 0 }), 20);
        expect(ship.bank).toBeGreaterThan(0.2);
        expect(Math.abs(ship.pitch)).toBeLessThan(1e-6);
        resetShip(ship);
        fly(ship, input({ mode: "axis", ax: 0, ay: -1 }), 20);
        expect(ship.pitch).toBeLessThan(-0.1);
        // Settles back to level when it stops.
        fly(ship, input(), 180);
        expect(Math.abs(ship.bank) + Math.abs(ship.pitch)).toBeLessThan(0.01);
    });

    it("never produces NaN, whatever the input", () => {
        const ship = newShip();
        const bad = [
            input({ mode: "target", tx: NaN, ty: Infinity }),
            input({ mode: "axis", ax: -Infinity, ay: NaN }),
            input({ mode: "target", tx: 1e300, ty: -1e300 }),
        ];
        for (const b of bad) fly(ship, b, 30);
        stepShip(ship, input({ mode: "axis", ax: 1 }), 0);
        stepShip(ship, input({ mode: "axis", ax: 1 }), NaN);
        for (const v of [ship.x, ship.y, ship.vx, ship.vy, ship.bank, ship.pitch]) expect(Number.isFinite(v)).toBe(true);
    });
});
