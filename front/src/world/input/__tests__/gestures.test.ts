import { describe, expect, it } from "vitest";
import {
    DRAG_PX_MOUSE,
    DRAG_PX_TOUCH,
    HOLD_MS,
    TAP_MS,
    initialGestureState,
    reduceGesture,
    type GestureAction,
    type GestureInput,
    type GestureState,
} from "../gestures";

function run(inputs: GestureInput[], state: GestureState = initialGestureState) {
    const actions: GestureAction[] = [];
    for (const i of inputs) {
        const r = reduceGesture(state, i);
        state = r.state;
        actions.push(...r.actions);
    }
    return { state, actions, types: actions.map((a) => a.type) };
}

describe("gestures", () => {
    it("a short press without movement is a click", () => {
        const r = run([
            { type: "down", id: 1, x: 100, y: 100, t: 0, pointerType: "mouse", button: 0 },
            { type: "move", id: 1, x: 103, y: 102, t: 50 },
            { type: "up", id: 1, x: 103, y: 102, t: 120 },
        ]);
        expect(r.types).toEqual(["press", "click"]);
        expect(r.state.phase).toBe("idle");
    });

    it("mouse becomes a drag at 6 px, touch only at 10 px", () => {
        const m = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "mouse", button: 0 },
            { type: "move", id: 1, x: DRAG_PX_MOUSE, y: 0, t: 30 },
            { type: "up", id: 1, x: DRAG_PX_MOUSE, y: 0, t: 60 },
        ]);
        expect(m.types).toEqual(["press", "dragStart", "drag", "dragEnd"]);

        const tch = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "touch" },
            { type: "move", id: 1, x: DRAG_PX_MOUSE + 1, y: 0, t: 30 },
            { type: "up", id: 1, x: DRAG_PX_MOUSE + 1, y: 0, t: 60 },
        ]);
        expect(tch.types).toEqual(["press", "click"]);

        const tch2 = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "touch" },
            { type: "move", id: 1, x: 0, y: DRAG_PX_TOUCH, t: 30 },
        ]);
        expect(tch2.types).toContain("dragStart");
    });

    it("a slow stationary tap is still a click; moving after 220 ms drags; very long presses do nothing", () => {
        const slow = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "touch" },
            { type: "up", id: 1, x: 0, y: 0, t: HOLD_MS + 150 },
        ]);
        expect(slow.types).toEqual(["press", "click"]);
        const r = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "mouse", button: 0 },
            { type: "up", id: 1, x: 0, y: 0, t: TAP_MS + 1 },
        ]);
        expect(r.types).not.toContain("click");
        const r2 = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "mouse", button: 0 },
            { type: "move", id: 1, x: 1, y: 0, t: HOLD_MS + 5 },
        ]);
        expect(r2.types).toContain("dragStart");
    });

    it("drag deltas are incremental", () => {
        const r = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "mouse", button: 0 },
            { type: "move", id: 1, x: 10, y: 0, t: 16 },
            { type: "move", id: 1, x: 15, y: 4, t: 32 },
        ]);
        const drags = r.actions.filter((a) => a.type === "drag") as Extract<GestureAction, { type: "drag" }>[];
        expect(drags.reduce((s, d) => s + d.dx, 0)).toBe(15);
        expect(drags.reduce((s, d) => s + d.dy, 0)).toBe(4);
    });

    it("two fingers pinch, and no click fires afterwards", () => {
        const r = run([
            { type: "down", id: 1, x: 100, y: 100, t: 0, pointerType: "touch" },
            { type: "down", id: 2, x: 200, y: 100, t: 10, pointerType: "touch" },
            { type: "move", id: 2, x: 300, y: 100, t: 40 },
            { type: "up", id: 2, x: 300, y: 100, t: 60 },
            { type: "up", id: 1, x: 100, y: 100, t: 70 },
        ]);
        expect(r.types).toEqual(["press", "pinchStart", "pinch", "pinchEnd"]);
        const pinch = r.actions.find((a) => a.type === "pinch") as Extract<GestureAction, { type: "pinch" }>;
        expect(pinch.scale).toBeCloseTo(2, 6);
        expect(r.state.phase).toBe("idle");
    });

    it("ignores secondary mouse buttons and unknown pointers", () => {
        const r = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "mouse", button: 2 },
            { type: "up", id: 1, x: 0, y: 0, t: 10 },
            { type: "move", id: 9, x: 5, y: 5, t: 20 },
        ]);
        expect(r.types).toEqual([]);
    });

    it("cancel never clicks", () => {
        const r = run([
            { type: "down", id: 1, x: 0, y: 0, t: 0, pointerType: "touch" },
            { type: "cancel", id: 1, t: 10 },
        ]);
        expect(r.types).toEqual(["press"]);
        expect(r.state.phase).toBe("idle");
    });
});
