// Scheduling of the sky bakes (pure, no three). The sky of each sector is baked into a cube render
// target in BAKE_STEPS small steps (the six faces of the sky cube, the six faces of a small cube for
// the environment, then its PMREM), so the next sector can be prepared one step per frame without a
// hitch. Two slots are enough: the sector being shown (a) and the next one (b), which is baked
// ahead of time while a is on screen and fades in near the boundary (see palette.skyBlend).
//
// planBake() decides what to do this frame:
//   - a is not in a slot, or not finished: bake it NOW (all remaining steps: at load or after a jump);
//   - b is not in the other slot, or not finished: one step, or NOW when it is already fading in;
//   - otherwise nothing.

/** Steps of one sector bake: 6 sky faces, 6 environment faces, the PMREM. */
export const BAKE_STEPS = 13;

export interface SkySlot {
    /** Sector baked (or being baked) in this slot; -1 when empty. */
    sector: number;
    /** Steps done, 0..BAKE_STEPS (ready at BAKE_STEPS). */
    step: number;
}

export interface BakeJob {
    slot: number;
    sector: number;
    /** Finish the whole bake this frame (it is needed on screen right now). */
    now: boolean;
}

export const newBakeJob = (): BakeJob => ({ slot: 0, sector: 0, now: false });

const ready = (s: SkySlot): boolean => s.step >= BAKE_STEPS;

function slotOf(slots: readonly SkySlot[], sector: number): number {
    for (let i = 0; i < slots.length; i++) if (slots[i].sector === sector) return i;
    return -1;
}

/**
 * The bake to run this frame for the visible pair (a, b, cross-fade k), or null when both are ready.
 * When the job's sector differs from its slot's, the caller restarts that slot (step = 0) for it.
 */
export function planBake(slots: readonly SkySlot[], a: number, b: number, k: number, out: BakeJob): BakeJob | null {
    let sa = slotOf(slots, a);
    if (sa < 0) {
        // Take a slot that does not hold b (b is likely half baked already).
        const sb = b !== a ? slotOf(slots, b) : -1;
        sa = sb === 0 ? 1 : 0;
        out.slot = sa;
        out.sector = a;
        out.now = true;
        return out;
    }
    if (!ready(slots[sa])) {
        out.slot = sa;
        out.sector = a;
        out.now = true;
        return out;
    }
    if (b === a || slots.length < 2) return null;
    let sb = slotOf(slots, b);
    if (sb < 0) sb = sa === 0 ? 1 : 0;
    else if (ready(slots[sb])) return null;
    out.slot = sb;
    out.sector = b;
    out.now = k > 0;
    return out;
}
