import { describe, expect, it } from "vitest";
import {
    BOARD_TIME,
    EXIT_TIME,
    initialShipState,
    reduceShip,
    shipAnimating,
    shipHoldsCube,
    shipVisuals,
    type ShipEffect,
    type ShipInput,
    type ShipState,
} from "../shipState";

/** Feed inputs in order, collecting every effect. */
function run(inputs: ShipInput[], from: ShipState = initialShipState): { state: ShipState; effects: ShipEffect[] } {
    let state = from;
    const effects: ShipEffect[] = [];
    for (const i of inputs) {
        const r = reduceShip(state, i);
        state = r.state;
        effects.push(...r.effects);
    }
    return { state, effects };
}

const ticks = (seconds: number, dt = 1 / 60): ShipInput[] => Array.from({ length: Math.ceil(seconds / dt) }, () => ({ type: "tick", dt }));

describe("ship state machine", () => {
    it("boards: padEnter -> boarding -> boarded after BOARD_TIME", () => {
        const half = run([{ type: "padEnter" }, ...ticks(BOARD_TIME / 2)]);
        expect(half.state.phase).toBe("boarding");
        expect(half.state.k).toBeGreaterThan(0.4);
        expect(half.state.k).toBeLessThan(0.6);
        expect(shipAnimating(half.state)).toBe(true);

        const done = run(ticks(BOARD_TIME), half.state);
        expect(done.state.phase).toBe("boarded");
        expect(done.state.k).toBe(1);
        expect(done.effects).toEqual([{ type: "phase", phase: "boarded" }, { type: "boarded" }]);
        expect(shipAnimating(done.state)).toBe(false);
        expect(shipHoldsCube(done.state.phase)).toBe(true);
    });

    it("exits back to none and hands over the pending jump", () => {
        const boarded = run([{ type: "padEnter" }, ...ticks(BOARD_TIME + 0.1)]).state;
        const jump = { x: 1, y: 2, z: 3 };
        const r = run([{ type: "exit", jump }, ...ticks(EXIT_TIME + 0.1)], boarded);
        expect(r.state).toEqual(initialShipState);
        expect(r.effects).toEqual([
            { type: "phase", phase: "exiting" },
            { type: "phase", phase: "none" },
            { type: "exited", jump },
        ]);
        expect(shipHoldsCube(r.state.phase)).toBe(false);
    });

    it("an exit during boarding reverses from the current progress (no snap)", () => {
        const mid = run([{ type: "padEnter" }, ...ticks(BOARD_TIME * 0.4)]).state;
        const r = reduceShip(mid, { type: "exit" });
        expect(r.state.phase).toBe("exiting");
        expect(r.state.k).toBeCloseTo(mid.k);
        // Reversing takes proportionally less time.
        const out = run(ticks(EXIT_TIME * mid.k + 0.05), r.state);
        expect(out.state.phase).toBe("none");
        expect(out.effects.at(-1)).toEqual({ type: "exited", jump: null });
    });

    it("a later exit request while exiting updates the jump target", () => {
        const boarded = run([{ type: "padEnter" }, ...ticks(BOARD_TIME + 0.1)]).state;
        const a = { x: 1, y: 0, z: 0 };
        const b = { x: 0, y: 1, z: 0 };
        const r = run([{ type: "exit", jump: a }, { type: "tick", dt: 0.1 }, { type: "exit", jump: b }, ...ticks(EXIT_TIME)], boarded);
        expect(r.effects.at(-1)).toEqual({ type: "exited", jump: b });
    });

    it("launch only from boarded; landed returns to boarded", () => {
        expect(reduceShip(initialShipState, { type: "launch" }).effects).toEqual([]);
        const boarding = reduceShip(initialShipState, { type: "padEnter" }).state;
        expect(reduceShip(boarding, { type: "launch" }).state.phase).toBe("boarding");

        const boarded = run([{ type: "padEnter" }, ...ticks(BOARD_TIME + 0.1)]).state;
        const away = reduceShip(boarded, { type: "launch" });
        expect(away.state.phase).toBe("away");
        expect(away.effects).toEqual([{ type: "phase", phase: "away" }, { type: "launch" }]);
        // While away, the world cannot pull the cube out.
        expect(reduceShip(away.state, { type: "exit" }).state.phase).toBe("away");
        expect(reduceShip(away.state, { type: "padEnter" }).state.phase).toBe("away");

        const back = reduceShip(away.state, { type: "landed" });
        expect(back.state.phase).toBe("boarded");
        expect(back.effects).toEqual([{ type: "phase", phase: "boarded" }, { type: "boarded" }]);
    });

    it("ignores padEnter while busy and exit when not aboard", () => {
        expect(reduceShip(initialShipState, { type: "exit" }).state).toBe(initialShipState);
        const boarding = reduceShip(initialShipState, { type: "padEnter" }).state;
        expect(reduceShip(boarding, { type: "padEnter" }).state).toBe(boarding);
    });

    it("reduced motion boards and exits in one tick", () => {
        const b = run([{ type: "padEnter" }, { type: "tick", dt: 0.016, reducedMotion: true }]);
        expect(b.state.phase).toBe("boarded");
        const e = run([{ type: "exit" }, { type: "tick", dt: 0.016, reducedMotion: true }], b.state);
        expect(e.state.phase).toBe("none");
    });

    it("bad dt never produces NaN", () => {
        const s = run([{ type: "padEnter" }, { type: "tick", dt: NaN }, { type: "tick", dt: -1 }, { type: "tick", dt: Infinity }]).state;
        expect(Number.isFinite(s.k)).toBe(true);
        expect(s.phase).toBe("boarding");
    });

    it("reset always returns to none", () => {
        const boarded = run([{ type: "padEnter" }, ...ticks(BOARD_TIME + 0.1), { type: "launch" }]).state;
        expect(reduceShip(boarded, { type: "reset" }).state).toEqual(initialShipState);
    });

    it("visuals: cube slides in and hides, then the hatch closes and the engines light", () => {
        const at = (k: number) => shipVisuals({ phase: "boarding", k, pendingJump: null });
        expect(at(0)).toMatchObject({ cubeIn: 0, cubeScale: 1, cubeVisible: true, door: 0, glow: 0 });
        expect(at(0.5).cubeVisible).toBe(true);
        expect(at(0.5).door).toBe(0);
        expect(at(0.7).cubeVisible).toBe(false);
        expect(at(1)).toMatchObject({ cubeIn: 1, cubeVisible: false, door: 1, glow: 1 });
        // Monotonic.
        let prev = at(0);
        for (let k = 0.05; k <= 1; k += 0.05) {
            const v = at(k);
            expect(v.cubeIn).toBeGreaterThanOrEqual(prev.cubeIn);
            expect(v.door).toBeGreaterThanOrEqual(prev.door);
            expect(v.glow).toBeGreaterThanOrEqual(prev.glow);
            prev = v;
        }
        // Idle: nothing aboard whatever k says.
        expect(shipVisuals({ phase: "none", k: 1, pendingJump: null }).door).toBe(0);
    });
});
