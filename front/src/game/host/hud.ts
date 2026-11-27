// What the React overlay sees of the Voyage: the HUD snapshot published by GameHost through
// useSyncExternalStore (throttled to ~10 Hz while flying, immediate on discrete changes), plus the
// announcement and result shapes. Pure types and two small helpers: no DOM, no three.

import type { InputKind } from "../input/mapInput";
import type { SectorDef, SectorId, VoyageResult } from "../sim/types";
import type { GameState } from "./flow";

export type ToastKind = "shield" | "shieldFull" | "magnet";

export interface Toast {
    id: number;
    kind: ToastKind;
}

/** Centre-top banner when a sector starts ("Sector 3 · Asteroid belt"). */
export interface SectorBanner {
    id: number;
    /** Sector index 0..5. */
    index: number;
    sector: SectorId;
}

/** Result screen figures: the run's result plus the best record. */
export interface ResultView extends VoyageResult {
    /** Best score after this run was recorded. */
    best: number;
    /** Best stars ever. */
    bestStars: number;
    newBest: boolean;
}

/** One message for the aria-live region (never per crystal). */
export type Announcement =
    | { id: number; kind: "sector"; index: number; sector: SectorId }
    | { id: number; kind: "hit"; shields: number; max: number }
    | { id: number; kind: "shield"; full: boolean; shields: number; max: number }
    | { id: number; kind: "magnet" }
    | { id: number; kind: "end"; result: ResultView };

export interface HudSnapshot {
    state: GameState;
    /** Device steering the ship (hint text). */
    kind: InputKind;
    /** Coarse pointer device (bigger buttons). */
    touch: boolean;
    muted: boolean;
    shields: number;
    maxShields: number;
    /** Increments on every hit (red edge flash). */
    hitId: number;
    /** 0..1 along the voyage (to the gate). */
    progress: number;
    /** Current sector index and id. */
    index: number;
    sector: SectorId;
    /** Sector start positions along the progress bar (0..1), one per sector. Stable per launch. */
    ticks: readonly number[];
    crystals: number;
    crystalsTotal: number;
    score: number;
    /** Magnet time left, 0..1 (0 = no magnet). */
    magnet: number;
    banner: SectorBanner | null;
    toast: Toast | null;
    /** Show the controls hint. */
    hint: boolean;
    /** Hands-free flight (?autopilot): no hint. */
    autopilot: boolean;
    announce: Announcement | null;
    result: ResultView | null;
}

/** Progress-bar tick positions: each sector's start as a fraction of the way to the gate. */
export function sectorTicks(sectors: readonly SectorDef[], gateS: number): number[] {
    const out: number[] = [];
    for (const s of sectors) out.push(gateS > 0 ? Math.min(1, Math.max(0, s.s0 / gateS)) : 0);
    return out;
}

/** Voyage progress 0..1 for an arc length (clamped). */
export function progressAt(s: number, gateS: number): number {
    if (!(gateS > 0)) return 0;
    const k = s / gateS;
    return k < 0 ? 0 : k > 1 ? 1 : k;
}
