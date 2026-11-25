// Power-ups: drops on kill (per-kind chance + pity), field limit, lifetime, magnet, pickup effects.

import { TUNING } from "./constants";
import { emit } from "./core";
import { addPickupScore } from "./score";
import { POWER_KINDS, type EnemyKind, type PowerKind, type Sim } from "./types";

const P = TUNING.power;
const weights = [0, 0, 0, 0];

/** Type weights for the current player state (heal 0 at full HP, doubled at HP <= 2). */
export function powerWeights(sim: Sim, out: number[] = weights): number[] {
    const p = sim.player;
    out[0] = P.weights.spread;
    out[1] = P.weights.rapid;
    out[2] = P.weights.shield;
    out[3] = p.hp >= p.maxHp ? 0 : p.hp <= 2 ? P.weights.heal * 2 : P.weights.heal;
    return out;
}

export function dropChance(kind: EnemyKind): number {
    switch (kind) {
        case "drone":
        case "charger":
        case "gunship":
        case "astS":
        case "astM":
        case "astL":
            return P.drop[kind];
        default:
            return 1;
    }
}

/** Roll a drop for a regular kill at (x, y) (pity after 25 kills without a drop). */
export function rollDrop(sim: Sim, kind: EnemyKind, x: number, y: number): void {
    sim.killsSinceDrop++;
    const forced = sim.killsSinceDrop >= P.pity;
    const chance = dropChance(kind);
    // Always consume one random number so drop rolls do not shift the RNG stream.
    const roll = sim.rng.next();
    if (!forced && roll >= chance) return;
    if (sim.pickups.count >= P.maxOnField) return; // field full: skip (pity stays armed)
    spawnPickup(sim, x, y, false);
}

/** Spawn a pickup of a random type. `force` evicts the oldest pickup when the field is full (boss drops). */
export function spawnPickup(sim: Sim, x: number, y: number, force: boolean): void {
    if (sim.pickups.count >= P.maxOnField) {
        if (!force) return;
        let oldest = 0;
        for (let i = 1; i < sim.pickups.count; i++) if (sim.pickups.items[i].life < sim.pickups.items[oldest].life) oldest = i;
        sim.pickups.release(oldest);
    }
    const i = sim.rng.pick(powerWeights(sim));
    const kind: PowerKind = POWER_KINDS[i < 0 ? 0 : i];
    const pk = sim.pickups.acquire();
    if (!pk) return;
    const hw = sim.cfg.hw - 1;
    const hh = sim.cfg.hh - 1;
    pk.kind = kind;
    pk.x = pk.px = Math.max(-hw, Math.min(hw, x));
    pk.y = pk.py = Math.max(-hh, Math.min(hh, y));
    pk.life = P.life;
    sim.killsSinceDrop = 0;
    emit(sim, "drop", pk.x, pk.y, 0, null, kind);
}

export function applyPower(sim: Sim, kind: PowerKind): void {
    const p = sim.player;
    switch (kind) {
        case "spread":
            p.spreadT = P.spreadTime;
            break;
        case "rapid":
            p.rapidT = P.rapidTime;
            break;
        case "shield":
            p.shieldHits = P.shieldHits;
            p.shieldT = P.shieldTime;
            break;
        case "heal":
            p.hp = Math.min(p.maxHp, p.hp + 1);
            break;
    }
}

/** Lifetime, magnet and pickup by the player. */
export function updatePickups(sim: Sim, dt: number): void {
    const p = sim.player;
    const pool = sim.pickups;
    for (let i = pool.count - 1; i >= 0; i--) {
        const k = pool.items[i];
        k.px = k.x;
        k.py = k.y;
        k.life -= dt;
        if (k.life <= 0) {
            pool.release(i);
            continue;
        }
        const dx = p.x - k.x;
        const dy = p.y - k.y;
        const d = Math.hypot(dx, dy);
        if (d < P.magnetDist && d > 1e-6) {
            const step = Math.min(d, P.magnetSpeed * dt);
            k.x += (dx / d) * step;
            k.y += (dy / d) * step;
        }
        const rr = P.radius + TUNING.player.radius;
        if ((p.x - k.x) ** 2 + (p.y - k.y) ** 2 <= rr * rr && p.alive) {
            applyPower(sim, k.kind);
            const pts = addPickupScore(sim, P.score);
            emit(sim, "pickup", k.x, k.y, pts, null, k.kind);
            pool.release(i);
        }
    }
}

/** Timed power-ups count down. */
export function updatePowerTimers(sim: Sim, dt: number): void {
    const p = sim.player;
    if (p.spreadT > 0) p.spreadT = Math.max(0, p.spreadT - dt);
    if (p.rapidT > 0) p.rapidT = Math.max(0, p.rapidT - dt);
    if (p.shieldT > 0) {
        p.shieldT = Math.max(0, p.shieldT - dt);
        if (p.shieldT === 0) p.shieldHits = 0;
    }
}
