import { describe, expect, it } from "vitest";
import { SHIP_LIMIT } from "../../sim/constants";
import type { SimInput } from "../../sim/types";
import { clearHeld, codeToDir, deadzone, emptyRaw, keyAction, mapInput, pointerRadius, TOUCH_GAIN } from "../mapInput";

const out = (): SimInput => ({ mode: "none", tx: 0, ty: 0, ax: 0, ay: 0 });
const L = { width: 1000, height: 800 }; // pointer radius: 0.8 * 400 = 320 px
const ORIGIN = { x: 0, y: 0 };

describe("keys", () => {
    it("WASD, ZQSD and arrows map to the same directions", () => {
        expect(codeToDir("KeyZ")).toBe(codeToDir("KeyW"));
        expect(codeToDir("KeyQ")).toBe(codeToDir("KeyA"));
        expect(codeToDir("KeyW")).toBe("up");
        expect(codeToDir("KeyA")).toBe("left");
        expect(codeToDir("ArrowRight")).toBe("right");
        expect(codeToDir("ArrowDown")).toBe("down");
        expect(codeToDir("KeyX")).toBeNull();
    });
    it("pause and mute keys (M by character, so AZERTY works)", () => {
        expect(keyAction("Escape", "Escape")).toBe("pause");
        expect(keyAction("KeyP", "p")).toBe("pause");
        expect(keyAction("Semicolon", "m")).toBe("mute"); // AZERTY M
        expect(keyAction("KeyM", ",")).toBeNull(); // AZERTY comma
        expect(keyAction("KeyM", "M")).toBe("mute");
        expect(keyAction("KeyM", "Unidentified")).toBe("mute");
        expect(keyAction("KeyW", "w")).toBeNull();
    });
    it("axis mode with normalised diagonals; no key = coast", () => {
        const r = emptyRaw("keys");
        expect(mapInput(r, L, ORIGIN, out()).mode).toBe("none");
        r.up = r.right = true;
        const o = mapInput(r, L, ORIGIN, out());
        expect(o.mode).toBe("axis");
        expect(Math.hypot(o.ax, o.ay)).toBeCloseTo(1, 9);
        expect(o.ax).toBeGreaterThan(0);
        expect(o.ay).toBeGreaterThan(0);
        r.left = true; // left + right cancel
        const o2 = mapInput(r, L, ORIGIN, out());
        expect(o2.ax).toBe(0);
        expect(o2.ay).toBe(1);
    });
});

describe("mouse (absolute)", () => {
    it("does nothing until the mouse has moved", () => {
        const r = emptyRaw("mouse");
        expect(mapInput(r, L, ORIGIN, out()).mode).toBe("none");
    });
    it("maps the cursor's offset from the centre, y up, clamped to the disc", () => {
        const r = emptyRaw("mouse");
        r.pointer.seen = true;
        r.pointer.x = 500;
        r.pointer.y = 400;
        let o = mapInput(r, L, ORIGIN, out());
        expect(o.mode).toBe("target");
        expect(o.tx).toBeCloseTo(0, 9);
        expect(o.ty).toBeCloseTo(0, 9);
        expect(pointerRadius(L)).toBe(320);
        r.pointer.x = 500 + 160; // half way to the right edge of the circle
        r.pointer.y = 400 - 160; // and up
        o = mapInput(r, L, ORIGIN, out());
        expect(o.tx).toBeCloseTo(0.5, 9);
        expect(o.ty).toBeCloseTo(0.5, 9);
        r.pointer.x = 1000;
        r.pointer.y = 400;
        o = mapInput(r, L, ORIGIN, out());
        expect(o.tx).toBeCloseTo(1, 9);
        expect(o.ty).toBeCloseTo(0, 9);
    });
    it("ignores where the ship is (absolute)", () => {
        const r = emptyRaw("mouse");
        r.pointer.seen = true;
        r.pointer.x = 600;
        r.pointer.y = 400;
        const a = mapInput(r, L, ORIGIN, out());
        const b = mapInput(r, L, { x: 3, y: -2 }, out());
        expect(b.tx).toBe(a.tx);
        expect(b.ty).toBe(a.ty);
    });
});

describe("touch (relative drag)", () => {
    it("anchors on the ship at touch start and adds travel x gain", () => {
        const r = emptyRaw("touch");
        const ship = { x: SHIP_LIMIT * 0.25, y: -SHIP_LIMIT * 0.1 };
        r.touch.active = r.touch.fresh = true;
        let o = mapInput(r, L, ship, out());
        expect(o.mode).toBe("target");
        expect(o.tx).toBeCloseTo(0.25, 9);
        expect(o.ty).toBeCloseTo(-0.1, 9);
        expect(r.touch.fresh).toBe(false);
        // 32 px right and 16 px up.
        r.touch.dx = 32;
        r.touch.dy = -16;
        o = mapInput(r, L, { x: 0, y: 0 }, out()); // the ship moving does not move the anchor
        expect(o.tx).toBeCloseTo(0.25 + (32 * TOUCH_GAIN) / 320, 9);
        expect(o.ty).toBeCloseTo(-0.1 + (16 * TOUCH_GAIN) / 320, 9);
    });
    it("holds the last target once the finger lifts; nothing before the first touch", () => {
        const r = emptyRaw("touch");
        expect(mapInput(r, L, ORIGIN, out()).mode).toBe("none");
        r.touch.active = r.touch.fresh = true;
        mapInput(r, L, ORIGIN, out());
        r.touch.dx = 40;
        mapInput(r, L, ORIGIN, out());
        r.touch.active = false;
        const o = mapInput(r, L, ORIGIN, out());
        expect(o.mode).toBe("target");
        expect(o.tx).toBeCloseTo((40 * TOUCH_GAIN) / 320, 9);
        clearHeld(r);
        expect(mapInput(r, L, ORIGIN, out()).mode).toBe("none");
    });
    it("slides the anchor at the edge, so reversing responds at once", () => {
        const r = emptyRaw("touch");
        r.touch.active = r.touch.fresh = true;
        mapInput(r, L, ORIGIN, out());
        r.touch.dx = 2000; // far past the edge
        let o = mapInput(r, L, ORIGIN, out());
        expect(o.tx).toBeCloseTo(1, 9);
        r.touch.dx = 2000 - 32; // back 32 px
        o = mapInput(r, L, ORIGIN, out());
        expect(o.tx).toBeCloseTo(1 - (32 * TOUCH_GAIN) / 320, 9);
    });
});

describe("gamepad", () => {
    it("radial deadzone with rescale", () => {
        const v = { x: 0, y: 0 };
        expect(deadzone(0.15, 0.1, 0.2, v)).toEqual({ x: 0, y: 0 });
        deadzone(0.6, 0, 0.2, v);
        expect(v.x).toBeCloseTo(0.5, 9);
        deadzone(1, 1, 0.2, v);
        expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 9);
    });
    it("left stick -> axis, y flipped; idle stick coasts", () => {
        const r = emptyRaw("pad");
        r.pad.connected = true;
        expect(mapInput(r, L, ORIGIN, out()).mode).toBe("none");
        r.pad.ly = -1; // pushed up
        const o = mapInput(r, L, ORIGIN, out());
        expect(o.mode).toBe("axis");
        expect(o.ay).toBeCloseTo(1, 9);
        expect(o.ax).toBeCloseTo(0, 9);
    });
});
