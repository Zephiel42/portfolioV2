import { describe, expect, it } from "vitest";
import { DT } from "../../sim/constants";
import { SECTOR_TIMES } from "../../sim/sectors";
import { createSim } from "../../sim/sim";
import type { SimInput } from "../../sim/types";
import { DEMO_MAX, MAX_STEPS, StepClock, inVoyage, isFlying, nextState, presimulate, type FlowEvent, type GameState } from "../flow";
import { progressAt, sectorTicks } from "../hud";

const run = (from: GameState, ...evs: FlowEvent[]): GameState => evs.reduce(nextState, from);

describe("state machine", () => {
    it("launch: loading -> takeoff -> intro -> playing", () => {
        expect(run("loading", "start")).toBe("takeoff");
        expect(run("loading", "start", "takeoffDone")).toBe("intro");
        expect(run("loading", "start", "takeoffDone", "introDone")).toBe("playing");
        expect(run("loading", "skip")).toBe("intro");
        expect(run("takeoff", "skip")).toBe("intro");
    });
    it("pause from intro or playing; resume goes to playing", () => {
        expect(run("playing", "pause")).toBe("paused");
        expect(run("intro", "pause")).toBe("paused");
        expect(run("intro", "pause", "resume")).toBe("playing");
        expect(run("playing", "pause", "resume")).toBe("playing");
        expect(run("takeoff", "pause")).toBe("takeoff");
        expect(run("over", "pause")).toBe("over");
        expect(run("landing", "pause")).toBe("landing");
    });
    it("destroyed -> breakup -> over; complete -> outro -> over", () => {
        expect(run("playing", "destroyed")).toBe("destroyed");
        expect(run("playing", "destroyed", "breakupDone")).toBe("over");
        expect(run("playing", "complete")).toBe("outro");
        expect(run("playing", "complete", "outroDone")).toBe("over");
        // A pause request during the breakup or the outro is ignored.
        expect(run("playing", "destroyed", "pause")).toBe("destroyed");
        expect(run("playing", "complete", "pause")).toBe("outro");
    });
    it("retry without landing; quit lands", () => {
        expect(run("over", "retry")).toBe("retry");
        expect(run("over", "retry", "retryDone")).toBe("intro");
        expect(run("paused", "retry", "retryDone")).toBe("intro");
        expect(run("over", "quit")).toBe("landing");
        expect(run("paused", "quit", "landed")).toBe("done");
        // Not mid-flight, not twice.
        expect(run("playing", "quit")).toBe("playing");
        expect(run("playing", "retry")).toBe("playing");
        expect(run("landing", "quit")).toBe("landing");
        expect(run("done", "start")).toBe("done");
    });
    it("helpers", () => {
        expect(isFlying("intro") && isFlying("playing")).toBe(true);
        expect(isFlying("paused") || isFlying("outro")).toBe(false);
        for (const s of ["intro", "playing", "paused", "destroyed", "outro", "over"] as GameState[]) expect(inVoyage(s)).toBe(true);
        for (const s of ["loading", "takeoff", "retry", "landing", "done"] as GameState[]) expect(inVoyage(s)).toBe(false);
    });
});

describe("StepClock", () => {
    it("runs whole steps and keeps the remainder for interpolation", () => {
        const c = new StepClock();
        expect(c.advance(DT * 0.5)).toBe(0);
        expect(c.alpha).toBeCloseTo(0.5, 6);
        expect(c.advance(DT * 0.5)).toBe(1);
        expect(c.alpha).toBeCloseTo(0, 6);
        expect(c.advance(DT * 2.25)).toBe(2);
        expect(c.alpha).toBeCloseTo(0.25, 6);
    });
    it("caps a stall at MAX_STEPS and drops the backlog", () => {
        const c = new StepClock();
        expect(c.advance(1)).toBe(MAX_STEPS);
        expect(c.acc).toBe(0);
        expect(c.advance(NaN)).toBe(0);
        expect(c.advance(-1)).toBe(0);
    });
    it("a 60 Hz frame is one step on average", () => {
        const c = new StepClock();
        let n = 0;
        for (let i = 0; i < 600; i++) n += c.advance(1 / 60);
        expect(Math.abs(n - 600)).toBeLessThanOrEqual(1);
    });
});

describe("demo pre-simulation", () => {
    const input = (): SimInput => ({ mode: "none", tx: 0, ty: 0, ax: 0, ay: 0 });
    it("flies the autopilot for S seconds without a hit (sector 3 jump)", () => {
        const sim = createSim({ startT: SECTOR_TIMES[2] });
        let events = 0;
        const n = presimulate(sim, 8, input(), (s) => (events += s.nEvents));
        expect(n).toBe(Math.round(8 / DT));
        expect(sim.t).toBeCloseTo(SECTOR_TIMES[2] + 8, 6);
        expect(sim.hits).toBe(0);
        expect(sim.phase).toBe("flying");
        expect(events).toBeGreaterThan(0); // crystals at least
    });
    it("stops at the end of the voyage and clamps silly values", () => {
        const sim = createSim({ startT: SECTOR_TIMES[5] });
        const n = presimulate(sim, 1e9, input());
        expect(sim.phase).toBe("complete");
        expect(n).toBeLessThan(Math.round(DEMO_MAX / DT));
        const other = createSim();
        expect(presimulate(other, NaN, input())).toBe(0);
        expect(presimulate(other, -5, input())).toBe(0);
    });
});

describe("HUD helpers", () => {
    it("sector ticks start at 0 and rise to the arrival", () => {
        const sim = createSim();
        const ticks = sectorTicks(sim.voyage.sectors, sim.voyage.gateS);
        expect(ticks.length).toBe(6);
        expect(ticks[0]).toBe(0);
        for (let i = 1; i < ticks.length; i++) expect(ticks[i]).toBeGreaterThan(ticks[i - 1]);
        expect(ticks[5]).toBeLessThan(1);
    });
    it("progress is clamped", () => {
        expect(progressAt(50, 100)).toBe(0.5);
        expect(progressAt(-5, 100)).toBe(0);
        expect(progressAt(500, 100)).toBe(1);
        expect(progressAt(5, 0)).toBe(0);
    });
});
