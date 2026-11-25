// Touch / gamepad auto-aim: nearest enemy within 16 u, preferring targets in front of the ship
// (score = dist - 3 * dot(forward, dir)); bosses are always targetable. Linear lead, clamped.

import { TUNING } from "./constants";
import { isBoss, type Enemy, type Sim, type Vec2 } from "./types";

const A = TUNING.autoAim;

/** Best target among the alive enemies, or null. `fx, fy` is the ship's forward (unit). */
export function pickTarget(sim: Sim, fx: number, fy: number): Enemy | null {
    const p = sim.player;
    let best: Enemy | null = null;
    let bestScore = Infinity;
    const items = sim.enemies.items;
    for (let i = 0; i < sim.enemies.count; i++) {
        const e = items[i];
        if (e.dead) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > A.range && !isBoss(e.kind)) continue;
        const dot = d > 1e-6 ? (fx * dx + fy * dy) / d : 1;
        const s = d - A.frontWeight * dot;
        if (s < bestScore) {
            bestScore = s;
            best = e;
        }
    }
    return best;
}

/**
 * Lead-aimed unit direction from the player to `e` into `out`: aim at pos + vel * min(maxLead, dist / bulletSpeed).
 */
export function leadAim(sim: Sim, e: Enemy, out: Vec2): Vec2 {
    const p = sim.player;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    const t = Math.min(A.maxLead, d / TUNING.blaster.speed);
    const ax = e.x + e.vx * t - p.x;
    const ay = e.y + e.vy * t - p.y;
    const l = Math.hypot(ax, ay);
    if (l < 1e-6) {
        out.x = p.aimX;
        out.y = p.aimY;
    } else {
        out.x = ax / l;
        out.y = ay / l;
    }
    return out;
}
