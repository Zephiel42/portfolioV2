// Score and combo.
// Each kill: combo + 1 and the 2.5 s combo timer restarts; when it runs out the combo drops to 0.
// Multiplier = min(4, 1 + 0.5 * floor(combo / 5)). Kills and pickups are multiplied, wave bonuses are not.

import { TUNING } from "./constants";
import type { Sim } from "./types";

const C = TUNING.combo;

export const comboMult = (combo: number): number => Math.min(C.maxMult, 1 + C.stepMult * Math.floor(Math.max(0, combo) / C.step));

/** Register a kill: bumps the combo, returns the points gained for `base`. */
export function addKillScore(sim: Sim, base: number): number {
    sim.combo++;
    sim.comboT = C.window;
    if (sim.combo > sim.stats.maxCombo) sim.stats.maxCombo = sim.combo;
    const pts = Math.round(base * comboMult(sim.combo));
    sim.stats.score += pts;
    sim.stats.kills++;
    return pts;
}

/** Points for a pickup (multiplied, does not touch the combo). */
export function addPickupScore(sim: Sim, base: number): number {
    const pts = Math.round(base * comboMult(sim.combo));
    sim.stats.score += pts;
    return pts;
}

/** Wave clear bonus (not multiplied). Returns the bonus. */
export function waveBonus(n: number, flawless: boolean): number {
    return TUNING.waves.bonusPerWave * n + (flawless ? TUNING.waves.flawless : 0);
}

export function resetCombo(sim: Sim): void {
    sim.combo = 0;
    sim.comboT = 0;
}

export function updateCombo(sim: Sim, dt: number): void {
    if (sim.combo <= 0) return;
    sim.comboT -= dt;
    if (sim.comboT <= 0) resetCombo(sim);
}
