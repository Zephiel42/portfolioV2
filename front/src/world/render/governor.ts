// Frame-rate governor: when frames come too slowly, step down a ladder of cheaper settings.
//
// The ladder (best first) is built once from the device: on a desktop with the high pipeline it is
//   full quality -> no MSAA -> pixel ratio down to 1 -> low quality -> pixel ratio down to 0.75.
// MSAA and the quality level only matter to the voyage (GameView reads them through the takeover
// context); the pixel ratio applies to everything.
//
// "Too slowly" is judged against the display: the shortest frame interval seen this session is the
// refresh interval (16.7 ms at 60 Hz, 20.8 ms on a 48 Hz power-saving panel), taken as at most 20 ms
// so that a machine stuck at 30 fps from its first frame still counts as slow. (A browser capping
// frames at 30 to save battery is then treated as slow too: cheaper settings, also less power.)
// A window (0.6 s of frames) is slow when its average is above max(SLOW_MS, 1.15 x refresh); three
// slow windows in a row take one step down (two steps when frames are very slow), so a one-second
// hiccup changes nothing. Steps back up only on clearly fast windows, and never across an MSAA or quality
// switch: those rebuild render targets / shaders and would flicker if they went back and forth.
// Pure (no DOM, no three.js): unit-tested.

export interface PerfStep {
    readonly dpr: number;
    /** The voyage may use MSAA on its HDR target. */
    readonly msaa: boolean;
    /** The voyage switches to its low pipeline (no HDR target, no bloom). */
    readonly low: boolean;
}

export const DPR_STEP = 0.25;
export const DPR_MIN = 0.75;
/** Window length (ms of frames) and the fewest frames a window needs. */
export const WINDOW_MS = 600;
/** Consecutive slow windows before a step down (about 1.8 s of sustained slowness). */
const SLOW_WINDOWS = 3;
const WINDOW_MIN_FRAMES = 8;
/** Slow: average interval above max(SLOW_MS, SLOW_FACTOR x refresh). Very slow: two steps at once. */
export const SLOW_MS = 18;
const SLOW_FACTOR = 1.15;
const VERY_SLOW_MS = 32;
/** Fast enough to step back up (only reachable on high-refresh displays). */
const FAST_MS = 12.5;
const FAST_WINDOWS = 3;
/**
 * The refresh interval is taken as at most this (displays run at 50 Hz or more): a machine too slow
 * to ever reach the display rate must not pass for a 30 Hz screen and escape the governor.
 */
const REFRESH_MAX = 20;
/** Intervals outside this range are not frames (stalls, tab switches, duplicate callbacks). */
const MIN_INTERVAL = 4;
const MAX_INTERVAL = 400;

export interface LadderOptions {
    /** Highest pixel ratio (device ratio, capped). */
    maxDpr: number;
    /** Start on the high pipeline (else the ladder begins at "low"). */
    high: boolean;
    /** MSAA is used at all (not on touch devices). */
    msaa: boolean;
}

const round = (v: number): number => Math.round(v * 100) / 100;

/** The ladder of settings, best first. */
export function buildLadder(o: LadderOptions): PerfStep[] {
    const max = round(Math.max(DPR_MIN, o.maxDpr));
    const steps: PerfStep[] = [];
    // DPR values from `from` down to `to` (inclusive), DPR_STEP apart.
    const dprs = (from: number, to: number): number[] => {
        const out: number[] = [];
        for (let d = from; d >= to - 1e-6; d = round(d - DPR_STEP)) out.push(round(d));
        if (out.length === 0 || out[out.length - 1] > to + 1e-6) out.push(round(to));
        return out;
    };
    let lowFrom = max;
    if (o.high) {
        if (o.msaa) steps.push({ dpr: max, msaa: true, low: false });
        // High pipeline: lower the resolution, but not below 1 (or the device ratio, if lower).
        const floor = Math.min(max, 1);
        for (const d of dprs(max, floor)) steps.push({ dpr: d, msaa: false, low: false });
        lowFrom = floor;
    }
    for (const d of dprs(lowFrom, Math.min(lowFrom, DPR_MIN))) steps.push({ dpr: d, msaa: false, low: true });
    return steps;
}

export class FrameGovernor {
    private i = 0;
    private sum = 0;
    private count = 0;
    private slowWindows = 0;
    private fastWindows = 0;
    /** Skip the window after a change: new targets and shaders make its first frames slow. */
    private settle = false;
    /** Shortest frame interval seen: the display's refresh interval. */
    private refresh = Infinity;

    constructor(readonly ladder: readonly PerfStep[]) {
        if (ladder.length === 0) throw new Error("empty ladder");
    }

    get step(): PerfStep {
        return this.ladder[this.i];
    }

    get index(): number {
        return this.i;
    }

    /** Feed one frame interval (ms). Returns true when the step changed. */
    sample(ms: number): boolean {
        if (!(ms >= MIN_INTERVAL) || ms > MAX_INTERVAL) return false;
        if (ms < this.refresh) this.refresh = ms;
        this.sum += ms;
        this.count++;
        if (this.sum < WINDOW_MS || this.count < WINDOW_MIN_FRAMES) return false;
        const avg = this.sum / this.count;
        this.sum = 0;
        this.count = 0;
        if (this.settle) {
            this.settle = false;
            return false;
        }
        const refresh = Math.min(this.refresh, REFRESH_MAX);
        const slow = avg > Math.max(SLOW_MS, SLOW_FACTOR * refresh);
        if (slow) {
            this.fastWindows = 0;
            if (++this.slowWindows < SLOW_WINDOWS) return false;
            this.slowWindows = 0;
            return this.move(avg > Math.max(VERY_SLOW_MS, 2 * refresh) ? 2 : 1);
        }
        this.slowWindows = 0;
        if (avg < FAST_MS && this.i > 0) {
            const up = this.ladder[this.i - 1];
            const cur = this.ladder[this.i];
            if (up.msaa === cur.msaa && up.low === cur.low && ++this.fastWindows >= FAST_WINDOWS) {
                this.fastWindows = 0;
                return this.move(-1);
            }
            return false;
        }
        this.fastWindows = 0;
        return false;
    }

    private move(by: number): boolean {
        const next = Math.max(0, Math.min(this.ladder.length - 1, this.i + by));
        if (next === this.i) return false;
        this.i = next;
        this.settle = true;
        return true;
    }
}
