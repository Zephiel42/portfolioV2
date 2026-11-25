// Deterministic PRNG (mulberry32). The whole simulation draws from one Rng, so a seed and an input
// tape reproduce a run exactly. State is a single uint32 (serializable).

export interface Rng {
    state: number;
    /** [0, 1) */
    next(): number;
    /** [a, b) */
    range(a: number, b: number): number;
    /** Integer in [a, b] (inclusive). */
    int(a: number, b: number): number;
    /** Index picked by weight (weights >= 0; zero weights are never picked). -1 if all are zero. */
    pick(weights: readonly number[]): number;
}

export function mulberry32(seed: number): Rng {
    const rng: Rng = {
        state: seed >>> 0,
        next() {
            let t = (rng.state = (rng.state + 0x6d2b79f5) >>> 0);
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        },
        range(a, b) {
            return a + (b - a) * rng.next();
        },
        int(a, b) {
            return a + Math.floor(rng.next() * (b - a + 1));
        },
        pick(weights) {
            let total = 0;
            for (const w of weights) if (w > 0) total += w;
            if (total <= 0) return -1;
            let r = rng.next() * total;
            let last = -1;
            for (let i = 0; i < weights.length; i++) {
                const w = weights[i];
                if (!(w > 0)) continue;
                last = i;
                if (r < w) return i;
                r -= w;
            }
            return last;
        },
    };
    return rng;
}
