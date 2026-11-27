// Pure parts of the Voyage host (no DOM, no three: vitest-tested).
//
// 1. The state machine, as a reducer over named transitions:
//
//      loading -> takeoff -> intro -> playing <-> paused
//                            (intro <-> paused too; resuming always goes to playing)
//      playing  --destroyed--> destroyed (slow-mo breakup) --breakupDone--> over
//      playing  --complete---> outro (into the gate's light) --outroDone--> over
//      over / paused --retry--> retry (quick warp, a fresh voyage) --retryDone--> intro
//      over / paused --quit---> landing --landed--> done
//
//    Anything else is ignored (the state is returned unchanged), so a stray click or key never
//    breaks the flow. "skip" (debug) jumps from loading / takeoff straight into the intro.
//
// 2. StepClock: the fixed-step accumulator (DT steps, at most MAX_STEPS per frame, the excess is
//    dropped rather than spiralling) and the render interpolation factor.
//
// 3. presimulate(): the ?demo=S pre-simulation, flying the autopilot for S seconds.

import { autopilot } from "../sim/autopilot";
import { DT } from "../sim/constants";
import { stepSim } from "../sim/sim";
import type { Sim, SimInput } from "../sim/types";

export type GameState =
    | "loading"
    | "takeoff"
    | "intro"
    | "playing"
    | "paused"
    | "destroyed"
    | "outro"
    | "over"
    | "retry"
    | "landing"
    | "done";

export type FlowEvent =
    | "start"
    | "skip"
    | "takeoffDone"
    | "introDone"
    | "pause"
    | "resume"
    | "destroyed"
    | "complete"
    | "breakupDone"
    | "outroDone"
    | "retry"
    | "retryDone"
    | "quit"
    | "landed";

/** The next state after `ev` in `state` (unchanged when the transition does not exist). */
export function nextState(state: GameState, ev: FlowEvent): GameState {
    switch (ev) {
        case "start":
            return state === "loading" ? "takeoff" : state;
        case "skip":
            return state === "loading" || state === "takeoff" ? "intro" : state;
        case "takeoffDone":
            return state === "takeoff" ? "intro" : state;
        case "introDone":
            return state === "intro" ? "playing" : state;
        case "pause":
            return state === "intro" || state === "playing" ? "paused" : state;
        case "resume":
            return state === "paused" ? "playing" : state;
        case "destroyed":
            return state === "intro" || state === "playing" ? "destroyed" : state;
        case "complete":
            return state === "intro" || state === "playing" ? "outro" : state;
        case "breakupDone":
            return state === "destroyed" ? "over" : state;
        case "outroDone":
            return state === "outro" ? "over" : state;
        case "retry":
            return state === "over" || state === "paused" ? "retry" : state;
        case "retryDone":
            return state === "retry" ? "intro" : state;
        case "quit":
            return state === "over" || state === "paused" ? "landing" : state;
        case "landed":
            return state === "landing" ? "done" : state;
        default:
            return state;
    }
}

/** The ship is under the player's control (input read, sim stepped at full speed, pausable). */
export const isFlying = (s: GameState): boolean => s === "intro" || s === "playing";

/** The voyage scene is on screen (HUD shown), as opposed to the cube world or the warp. */
export const inVoyage = (s: GameState): boolean =>
    s === "intro" || s === "playing" || s === "paused" || s === "destroyed" || s === "outro" || s === "over";

/** Most fixed steps run in one frame; after a long stall the rest of the backlog is dropped. */
export const MAX_STEPS = 6;

/** Fixed-step accumulator with render interpolation. */
export class StepClock {
    acc = 0;

    /** Add `dt` (s, already time-scaled) and return how many DT steps to run now (0..MAX_STEPS). */
    advance(dt: number): number {
        if (dt > 0 && Number.isFinite(dt)) this.acc += dt;
        let n = Math.floor(this.acc / DT + 1e-9);
        if (n > MAX_STEPS) {
            n = MAX_STEPS;
            this.acc = 0;
        } else this.acc -= n * DT;
        if (this.acc < 0) this.acc = 0;
        return n;
    }

    /** Interpolation factor 0..1 between the last two steps. */
    get alpha(): number {
        const a = this.acc / DT;
        return a < 0 ? 0 : a > 1 ? 1 : a;
    }

    reset(): void {
        this.acc = 0;
    }
}

/** Longest ?demo pre-simulation (s): more than a whole voyage. */
export const DEMO_MAX = 200;

/**
 * Fly the autopilot for `seconds` of voyage time (stopping early if the voyage ends). `onStep` runs
 * after every step (to forward its events). Returns the number of steps run.
 */
export function presimulate(sim: Sim, seconds: number, input: SimInput, onStep?: (sim: Sim) => void): number {
    const steps = Math.round(Math.min(DEMO_MAX, Math.max(0, Number.isFinite(seconds) ? seconds : 0)) / DT);
    let n = 0;
    while (n < steps && sim.phase === "flying") {
        autopilot(sim, input);
        stepSim(sim, input, DT);
        n++;
        onStep?.(sim);
    }
    return n;
}
