// Spaceship boarding state machine. Pure (no three, no DOM): WorldEngine feeds it inputs and
// applies the returned effects; render/ShipView.ts and the little cube read shipVisuals().
//
// One continuous progress value `k` drives everything, so boarding can be reversed half way:
//   k = 0  the little cube stands on the boarding pad, hatch open, engines cold
//   k = 1  the cube is inside, hatch closed, engines glowing
// Phases:
//   none      -> (padEnter)            -> boarding    physics frozen from here on
//   boarding  -> (k reaches 1)         -> boarded     effect "boarded"
//   boarding / boarded -> (exit)       -> exiting     optional jump target kept for afterwards
//   exiting   -> (k reaches 0)         -> none        effect "exited": engine resets the body on the
//                                                    pad, re-latches pads, then jumps if asked to
//   boarded   -> (launch)              -> away        effect "launch": the space game owns the ship now
//   away      -> (landed)              -> boarded     effect "boarded" (Launch / Exit available again)
// The cube world ignores physics while phase !== "none".

import type { Vec3 } from "../physics/vec3";

export type ShipPhase = "none" | "boarding" | "boarded" | "exiting" | "away";

/** Seconds for a full board / exit animation (reduced motion: instant). */
export const BOARD_TIME = 0.95;
export const EXIT_TIME = 0.7;

export interface ShipState {
    readonly phase: ShipPhase;
    /** Boarding progress 0..1 (see header). */
    readonly k: number;
    /** Landing centroid to jump to once the cube is back out (a click elsewhere while aboard). */
    readonly pendingJump: Vec3 | null;
}

export type ShipInput =
    | { type: "padEnter" }
    | { type: "tick"; dt: number; reducedMotion?: boolean }
    | { type: "exit"; jump?: Vec3 | null }
    | { type: "launch" }
    | { type: "landed" }
    /** Hard reset (e.g. a new engine after a lost WebGL context). */
    | { type: "reset" };

export type ShipEffect =
    | { type: "phase"; phase: ShipPhase }
    | { type: "boarded" }
    | { type: "exited"; jump: Vec3 | null }
    | { type: "launch" };

export const initialShipState: ShipState = { phase: "none", k: 0, pendingJump: null };

export interface ShipStep {
    state: ShipState;
    effects: ShipEffect[];
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

function to(state: ShipState, phase: ShipPhase, extra: Partial<ShipState>, effects: ShipEffect[]): ShipStep {
    const next: ShipState = { ...state, ...extra, phase };
    return { state: next, effects: next.phase !== state.phase ? [{ type: "phase", phase }, ...effects] : effects };
}

export function reduceShip(state: ShipState, input: ShipInput): ShipStep {
    switch (input.type) {
        case "reset":
            return to(state, "none", { k: 0, pendingJump: null }, []);

        case "padEnter":
            if (state.phase !== "none") return { state, effects: [] };
            return to(state, "boarding", { k: 0, pendingJump: null }, []);

        case "exit":
            if (state.phase !== "boarding" && state.phase !== "boarded" && state.phase !== "exiting") return { state, effects: [] };
            return to(state, "exiting", { pendingJump: input.jump ?? state.pendingJump ?? null }, []);

        case "launch":
            if (state.phase !== "boarded") return { state, effects: [] };
            return to(state, "away", { k: 1 }, [{ type: "launch" }]);

        case "landed":
            if (state.phase !== "away") return { state, effects: [] };
            return to(state, "boarded", { k: 1 }, [{ type: "boarded" }]);

        case "tick": {
            const dt = Number.isFinite(input.dt) && input.dt > 0 ? input.dt : 0;
            if (state.phase === "boarding") {
                const k = input.reducedMotion ? 1 : clamp01(state.k + dt / BOARD_TIME);
                if (k >= 1) return to(state, "boarded", { k: 1 }, [{ type: "boarded" }]);
                return { state: { ...state, k }, effects: [] };
            }
            if (state.phase === "exiting") {
                const k = input.reducedMotion ? 0 : clamp01(state.k - dt / EXIT_TIME);
                if (k <= 0) {
                    const jump = state.pendingJump;
                    return to(state, "none", { k: 0, pendingJump: null }, [{ type: "exited", jump }]);
                }
                return { state: { ...state, k }, effects: [] };
            }
            return { state, effects: [] };
        }
    }
}

/** True while the cube world must not step physics or take world input (jumps, hover). */
export const shipHoldsCube = (phase: ShipPhase): boolean => phase !== "none";

/** True while the ship animates on its own (the engine keeps rendering at full rate). */
export const shipAnimating = (s: ShipState): boolean => s.phase === "boarding" || s.phase === "exiting";

const smooth = (a: number, b: number, x: number) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};

export interface ShipVisuals {
    /** 0 = cube on the pad, 1 = cube at the hatch (slide + shrink). */
    cubeIn: number;
    /** Cube scale (1 on the pad, small at the hatch). */
    cubeScale: number;
    cubeVisible: boolean;
    /** Hatch: 0 open (ramp down), 1 closed. */
    door: number;
    /** Engine glow 0..1. */
    glow: number;
}

/** Hatch scale the cube shrinks to as it slides in. */
export const CUBE_INSIDE_SCALE = 0.3;

export function shipVisuals(s: ShipState): ShipVisuals {
    const k = s.phase === "none" ? 0 : s.k;
    const cubeIn = smooth(0, 0.62, k);
    return {
        cubeIn,
        cubeScale: 1 - (1 - CUBE_INSIDE_SCALE) * cubeIn,
        cubeVisible: k < 0.62,
        door: smooth(0.55, 0.85, k),
        glow: smooth(0.7, 1, k),
    };
}
