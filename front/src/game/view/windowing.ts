// What the view draws along the track, and how it appears (pure, no three).
//
// Everything in a voyage is sorted by arc length, and the ship only ever sees the stretch from
// VIEW_BEHIND behind it to VIEW_AHEAD ahead of it (the fog is opaque at VIEW_AHEAD). ViewWindow keeps
// the index range of that stretch with two monotonic cursors (O(1) per frame while flying forward,
// a binary search after a jump back such as Retry). maxInWindow() sizes the instanced meshes at load:
// the largest number of items any window of that length can ever hold. emergeScale() is the slight
// scale-in of objects emerging from the fog, rangeWeight() the soft visibility of view-only scenery
// over a stretch of the track.

import { VIEW_AHEAD } from "../sim/constants";

/** First index i with keys[i] >= v (keys sorted ascending); keys.length if none. */
export function lowerBound(keys: ArrayLike<number>, v: number): number {
    let lo = 0;
    let hi = keys.length;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (keys[mid] < v) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

/** First index i with keys[i] > v (keys sorted ascending); keys.length if none. */
export function upperBound(keys: ArrayLike<number>, v: number): number {
    let lo = 0;
    let hi = keys.length;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (keys[mid] <= v) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

/** Index range [lo, hi) of the sorted keys inside [s0, s1]. */
export class ViewWindow {
    lo = 0;
    hi = 0;
    private s0 = -Infinity;
    private s1 = -Infinity;

    constructor(readonly keys: ArrayLike<number>) {}

    /** Move the window to [s0, s1]. Cheap when it moves forward; exact after any jump. */
    update(s0: number, s1: number): void {
        const k = this.keys;
        const n = k.length;
        if (s0 < this.s0 || s1 < this.s1 || !(s0 - this.s0 < 400)) {
            this.lo = lowerBound(k, s0);
            this.hi = Math.max(this.lo, upperBound(k, s1));
        } else {
            let lo = this.lo;
            while (lo < n && k[lo] < s0) lo++;
            let hi = Math.max(lo, this.hi);
            while (hi < n && k[hi] <= s1) hi++;
            this.lo = lo;
            this.hi = hi;
        }
        this.s0 = s0;
        this.s1 = s1;
    }

    /** Forget the position (the next update searches). */
    reset(): void {
        this.lo = this.hi = 0;
        this.s0 = this.s1 = -Infinity;
    }
}

/** Largest number of sorted keys inside any closed interval of length `len`. */
export function maxInWindow(keys: ArrayLike<number>, len: number): number {
    let best = 0;
    let lo = 0;
    for (let hi = 0; hi < keys.length; hi++) {
        while (keys[hi] - keys[lo] > len) lo++;
        if (hi - lo + 1 > best) best = hi - lo + 1;
    }
    return best;
}

export const smoothstep = (e0: number, e1: number, x: number): number => {
    const t = (x - e0) / (e1 - e0);
    const c = t < 0 ? 0 : t > 1 ? 1 : t;
    return c * c * (3 - 2 * c);
};

/** Objects scale in over the last EMERGE_LEN u of the view distance, from EMERGE_MIN to full size. */
export const EMERGE_LEN = 60;
export const EMERGE_MIN = 0.55;

/** Scale factor of an object `ahead` u in front of the ship (1 when close, EMERGE_MIN at VIEW_AHEAD). */
export function emergeScale(ahead: number): number {
    return EMERGE_MIN + (1 - EMERGE_MIN) * (1 - smoothstep(VIEW_AHEAD - EMERGE_LEN, VIEW_AHEAD, ahead));
}

/** 0 before s0 - ramp, eases to 1 at s0, stays 1 until s1, eases back to 0 at s1 + ramp. */
export function rangeWeight(s: number, s0: number, s1: number, ramp: number): number {
    if (s < s0) return smoothstep(s0 - ramp, s0, s);
    if (s > s1) return 1 - smoothstep(s1, s1 + ramp, s);
    return 1;
}
