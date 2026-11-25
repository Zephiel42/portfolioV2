import { describe, expect, it } from "vitest";
import type { SimInput } from "../../sim/types";
import { codeToDir, deadzone, emptyRaw, mapInput, stickVector } from "../mapInput";

const out = (): SimInput => ({ moveX: 0, moveY: 0, aimX: 0, aimY: 1, aimAuto: false, fire: false });
const P = { x: 0, y: 0 };

describe("mapInput", () => {
    it("KeyZ / KeyQ and KeyW / KeyA map to the same directions", () => {
        expect(codeToDir("KeyZ")).toBe(codeToDir("KeyW"));
        expect(codeToDir("KeyQ")).toBe(codeToDir("KeyA"));
        expect(codeToDir("KeyW")).toBe("up");
        expect(codeToDir("KeyA")).toBe("left");
        expect(codeToDir("ArrowRight")).toBe("right");
        expect(codeToDir("KeyX")).toBeNull();
    });
    it("normalises diagonal keys", () => {
        const r = emptyRaw();
        r.up = r.right = true;
        const o = mapInput(r, null, P, out());
        expect(Math.hypot(o.moveX, o.moveY)).toBeCloseTo(1, 9);
        expect(o.moveX).toBeGreaterThan(0);
        expect(o.moveY).toBeGreaterThan(0);
    });
    it("gamepad deadzones and radial rescale", () => {
        const v = { x: 0, y: 0 };
        expect(deadzone(0.15, 0.1, 0.2, v)).toEqual({ x: 0, y: 0 });
        deadzone(0.6, 0, 0.2, v);
        expect(v.x).toBeCloseTo(0.5, 9);
        deadzone(1, 1, 0.2, v);
        expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 9);
        const r = emptyRaw();
        r.kind = "pad";
        r.pad.connected = true;
        r.pad.ly = -1; // stick pushed up
        r.pad.rx = 0.25; // inside the 0.3 aim deadzone
        const o = mapInput(r, null, P, out());
        expect(o.moveY).toBeCloseTo(1, 9);
        expect(o.aimAuto).toBe(true); // right stick idle while moving
        expect(o.fire).toBe(false); // still needs RT
        r.pad.rx = 1;
        r.pad.fire = true;
        const o2 = mapInput(r, null, P, out());
        expect(o2.aimAuto).toBe(false);
        expect(o2.aimX).toBeCloseTo(1, 9);
        expect(o2.fire).toBe(true);
    });
    it("the touch stick is at full deflection at 56 px", () => {
        const v = { x: 0, y: 0 };
        stickVector({ active: true, dx: 28, dy: 0 }, v);
        expect(v.x).toBeCloseTo(0.5, 9);
        stickVector({ active: true, dx: 0, dy: -56 }, v);
        expect(v.y).toBeCloseTo(1, 9); // screen up = sim +y
        stickVector({ active: true, dx: 200, dy: 0 }, v);
        expect(v.x).toBeCloseTo(1, 9);
        const r = emptyRaw();
        r.kind = "touch";
        r.move = { active: true, dx: 56, dy: 0 };
        const o = mapInput(r, null, P, out());
        expect(o.moveX).toBeCloseTo(1, 9);
        expect(o.aimAuto).toBe(true);
        expect(o.fire).toBe(true);
        r.aim = { active: true, dx: 0, dy: 40 };
        const o2 = mapInput(r, null, P, out());
        expect(o2.aimAuto).toBe(false);
        expect(o2.aimY).toBeCloseTo(-1, 9);
    });
    it("the mouse aim comes from the ray point; before any mouse move it aims up", () => {
        const r = emptyRaw();
        const o = mapInput(r, { x: 5, y: 0 }, { x: 1, y: 0 }, { ...out(), aimX: 0, aimY: 0 });
        expect([o.aimX, o.aimY]).toEqual([0, 1]);
        r.mouseSeen = true;
        r.mouseDown = true;
        const o2 = mapInput(r, { x: 5, y: 3 }, { x: 1, y: 0 }, out());
        expect(o2.aimX).toBeCloseTo(0.8, 9);
        expect(o2.aimY).toBeCloseTo(0.6, 9);
        expect(o2.fire).toBe(true);
    });
});
