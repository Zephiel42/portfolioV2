// The six sectors of a voyage, in flight order, with their voyage-time ranges (about 30 s each).
// The arc-length ranges follow from the fixed pace. Sector boundaries sit on the pace knots, so the
// speed eases into each sector. Pure data plus two lookups: no three, no DOM.

import { VOYAGE_DURATION, paceS } from "./track";
import type { SectorDef, SectorId } from "./types";

export const SECTOR_ORDER: readonly SectorId[] = ["departure", "nebula", "belt", "wreck", "comets", "arrival"];

/** Sector start times (s); the last entry is the gate (end of the arrival sector). */
export const SECTOR_TIMES: readonly number[] = [0, 28, 58, 90, 122, 152, VOYAGE_DURATION];

/** The sector table (a fresh array; the voyage keeps its own frozen copy). */
export function buildSectors(): SectorDef[] {
    const out: SectorDef[] = [];
    for (let i = 0; i < SECTOR_ORDER.length; i++) {
        const t0 = SECTOR_TIMES[i];
        const t1 = SECTOR_TIMES[i + 1];
        out.push(Object.freeze({ id: SECTOR_ORDER[i], t0, t1, s0: paceS(t0), s1: paceS(t1) }));
    }
    return out;
}

/** Index of the sector at voyage time t (clamped to 0 .. 5). */
export function sectorAt(t: number): number {
    let i = 0;
    while (i < SECTOR_ORDER.length - 1 && t >= SECTOR_TIMES[i + 1]) i++;
    return i;
}
