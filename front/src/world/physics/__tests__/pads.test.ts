import { describe, expect, it } from "vitest";
import { faceToLocal } from "../../layout/faceFrames";
import { DT, HALF_S, PAD_DWELL } from "../constants";
import { PadTrigger, type PadBodyState, type PadEvent } from "../pads";
import { PhysicsWorld } from "../PhysicsWorld";
import { run } from "./helpers";

const pad = { face: "top" as const, u: 1, v: 1, r: 0.5, id: "/about" };
const on: PadBodyState = { face: "top", u: 1.1, v: 0.9, h: HALF_S, grounded: true, speed: 0 };

function feed(t: PadTrigger, state: PadBodyState, seconds: number): PadEvent[] {
    const out: PadEvent[] = [];
    for (let i = 0; i < Math.round(seconds / DT); i++) out.push(...t.update(DT, state));
    return out;
}
const enters = (e: PadEvent[]) => e.filter((x) => x.type === "padEnter").length;

describe("pads", () => {
    it("fires exactly once after the dwell time", () => {
        const t = new PadTrigger([pad]);
        const before = feed(t, on, PAD_DWELL - 0.05);
        expect(enters(before)).toBe(0);
        const prog = before.filter((e) => e.type === "padProgress").map((e) => (e as { progress: number }).progress);
        expect(prog.length).toBeGreaterThan(10);
        expect(prog[prog.length - 1]).toBeGreaterThan(0.7);
        const after = feed(t, on, 2);
        expect(enters(after)).toBe(1);
        expect(after.find((e) => e.type === "padEnter")).toEqual({ type: "padEnter", id: "/about" });
    });

    it("never fires in the air, while moving fast, or off the pad", () => {
        for (const s of [
            { ...on, grounded: false },
            { ...on, speed: 0.8 },
            { ...on, u: 2 },
            { ...on, face: "front" as const },
            { ...on, h: 1.1 }, // on top of something above the pad
        ]) {
            const t = new PadTrigger([pad]);
            expect(enters(feed(t, s, 2))).toBe(0);
        }
    });

    it("resets progress when the dwell is interrupted", () => {
        const t = new PadTrigger([pad]);
        feed(t, on, PAD_DWELL * 0.8);
        feed(t, { ...on, grounded: false }, 0.05);
        expect(t.progress("/about")).toBe(0);
        expect(enters(feed(t, on, PAD_DWELL * 0.8))).toBe(0);
    });

    it("re-arms only after leaving 1.3 r", () => {
        const t = new PadTrigger([pad]);
        expect(enters(feed(t, on, 1))).toBe(1);
        // wander inside 1.3 r: no re-trigger
        expect(enters(feed(t, { ...on, u: 1 + 0.6 }, 0.5))).toBe(0);
        expect(enters(feed(t, on, 1))).toBe(0);
        // leave beyond 1.3 r, come back: fires again
        feed(t, { ...on, u: 1 + 0.7 }, 0.1);
        expect(t.isArmed("/about")).toBe(true);
        expect(enters(feed(t, on, 1))).toBe(1);
    });

    it("integrates with PhysicsWorld: landing on a pad fires once, after the dwell", () => {
        const w = new PhysicsWorld({ shapes: [], pads: [pad] }, { start: { face: "top", u: -2, v: -2 } });
        run(w, 0.3);
        w.jumpTo(faceToLocal("top", pad.u, pad.v, HALF_S));
        const events = run(w, 3);
        const landAt = events.findIndex((e) => e.type === "land");
        const enterAt = events.findIndex((e) => e.type === "padEnter");
        expect(landAt).toBeGreaterThanOrEqual(0);
        expect(enterAt).toBeGreaterThan(landAt);
        expect(events.filter((e) => e.type === "padEnter").length).toBe(1);
        // No progress while airborne: every progress event comes after the landing.
        const firstProg = events.findIndex((e) => e.type === "padProgress");
        expect(firstProg).toBeGreaterThan(landAt);
    });
});

describe("PhysicsWorld stepping", () => {
    it("fixed-step accumulator: steps, cap and interpolation alpha", () => {
        const w = new PhysicsWorld({ shapes: [], pads: [] });
        const t0 = w.time;
        w.step(DT * 2.5);
        expect(w.time - t0).toBeCloseTo(DT * 2, 9);
        const s = w.snapshot();
        expect(s.alpha).toBeCloseTo(0.5, 6);
        expect(s.prev.length).toBe(81);
        expect(s.curr.length).toBe(81);
        // A huge frame is capped at MAX_STEPS_PER_FRAME steps.
        const t1 = w.time;
        w.step(1);
        expect(Math.round((w.time - t1) / DT)).toBe(6);
        expect(w.snapshot().alpha).toBeLessThan(1);
    });
});
