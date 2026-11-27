// End-of-run figures. The score itself accumulates live in the sim (crystals, near misses, and on
// completion the bonus plus SHIELD_BONUS per shield left); this module turns a finished (or lost)
// run into the result screen's figures and its stars:
//   1 star   finished the voyage
//   2 stars  and caught >= 60 % of the crystals with at most 1 hit
//   3 stars  and caught >= 85 % of the crystals with no hit
// A run that did not finish has 0 stars.

import { STARS_2, STARS_3 } from "./constants";
import type { Sim, VoyageResult } from "./types";

/** Stars for a run (0 when not complete). */
export function starsFor(complete: boolean, crystals: number, crystalsTotal: number, hits: number): number {
    if (!complete) return 0;
    const ratio = crystalsTotal > 0 ? crystals / crystalsTotal : 1;
    if (ratio >= STARS_3.crystals && hits <= STARS_3.hits) return 3;
    if (ratio >= STARS_2.crystals && hits <= STARS_2.hits) return 2;
    return 1;
}

/** Result of a run: final figures if it ended, the figures so far otherwise. */
export function resultOf(sim: Sim): VoyageResult {
    const v = sim.voyage;
    const ended = sim as Sim & { endT?: number; endS?: number };
    const complete = sim.phase === "complete";
    const t = Number.isFinite(ended.endT) ? ended.endT! : sim.t;
    const s = Number.isFinite(ended.endS) ? ended.endS! : sim.s;
    const progress = complete ? 1 : Math.min(1, Math.max(0, v.gateS > 0 ? s / v.gateS : 0));
    return {
        complete,
        progress,
        score: sim.score,
        crystals: sim.crystals,
        crystalsTotal: v.crystalsTotal,
        nearMisses: sim.nearMisses,
        hits: sim.hits,
        shields: sim.shields,
        time: t,
        stars: starsFor(complete, sim.crystals, v.crystalsTotal, sim.hits),
    };
}
