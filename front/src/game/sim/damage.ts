// Damage rules: player hits (shield, i-frames, knockback, game over), enemy damage, kills (score,
// drops, asteroid splits, boss death).

import { TUNING } from "./constants";
import { aliveEnemies, emit, spawnEnemy } from "./core";
import { rollDrop, spawnPickup } from "./powerups";
import { addKillScore, resetCombo } from "./score";
import { isBoss, type Enemy, type Sim } from "./types";

/**
 * The player takes `dmg` from a source at (sx, sy). Returns true when the hit registered (absorbed by
 * the shield or damage taken), false during i-frames or once dead.
 */
export function hitPlayer(sim: Sim, dmg: number, sx: number, sy: number): boolean {
    const p = sim.player;
    if (!p.alive || p.inv > 0) return false;
    if (p.shieldHits > 0) {
        p.shieldHits--;
        if (p.shieldHits <= 0) p.shieldT = 0;
        emit(sim, "shieldHit", p.x, p.y, p.shieldHits);
        return true;
    }
    p.hp = Math.max(0, p.hp - dmg);
    p.inv = sim.cfg.touch ? TUNING.player.invTouch : TUNING.player.inv;
    resetCombo(sim);
    sim.wave.hit = true;
    // Knockback away from the source.
    let dx = p.x - sx;
    let dy = p.y - sy;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
        dx /= d;
        dy /= d;
    } else {
        dx = 0;
        dy = -1;
    }
    p.vx += dx * TUNING.player.knockback;
    p.vy += dy * TUNING.player.knockback;
    emit(sim, "playerHit", p.x, p.y, p.hp);
    if (p.hp <= 0) {
        p.alive = false;
        p.vx = p.vy = 0;
        sim.over = true;
        emit(sim, "gameOver", p.x, p.y, sim.stats.score);
    }
    return true;
}

/** Damage an enemy (no effect while a boss is still entering). Returns true if it died. */
export function damageEnemy(sim: Sim, e: Enemy, dmg: number): boolean {
    if (e.dead || e.enter > 0) return false;
    e.hp -= dmg;
    e.flash = TUNING.feedback.flash;
    if (e.hp <= 0) {
        killEnemy(sim, e);
        return true;
    }
    emit(sim, "enemyHit", e.x, e.y, e.hp, e.kind);
    if (isBoss(e.kind) && e.st === 0 && e.hp <= e.maxHp * 0.5) {
        e.st = 1;
        emit(sim, "bossPhase", e.x, e.y, 0, e.kind);
    }
    return false;
}

/** Kill an enemy: score + combo, drops, asteroid split, boss rewards. Removed from the pool at step end. */
export function killEnemy(sim: Sim, e: Enemy): void {
    if (e.dead) return;
    e.dead = true;
    e.hp = 0;
    const pts = addKillScore(sim, e.score);
    emit(sim, "kill", e.x, e.y, pts, e.kind, null, e.score);
    if (e.kind === "astL" || e.kind === "astM") splitAsteroid(sim, e);
    if (isBoss(e.kind)) {
        for (const pl of sim.plates) pl.alive = false;
        for (let i = 0; i < TUNING.boss.deathDrops; i++) spawnPickup(sim, e.x + (i === 0 ? -1.2 : 1.2), e.y, true);
        const p = sim.player;
        if (p.alive) p.hp = Math.min(p.maxHp, p.hp + TUNING.boss.deathHeal);
        emit(sim, "bossDead", e.x, e.y, 0, e.kind);
    } else {
        rollDrop(sim, e.kind, e.x, e.y);
    }
}

/** L -> 2 M, M -> 2 S, at +-35 deg from the parent's velocity, offset by the child radius. */
function splitAsteroid(sim: Sim, e: Enemy): void {
    const child = e.kind === "astL" ? "astM" : "astS";
    emit(sim, "split", e.x, e.y, 0, e.kind);
    let dx = e.vx;
    let dy = e.vy;
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) {
        dx = 1;
        dy = 0;
    } else {
        dx /= l;
        dy /= l;
    }
    const a = (TUNING.asteroid.splitDeg * Math.PI) / 180;
    const limit = sim.caps.enemies + TUNING.asteroid.capOverflow;
    for (const s of [-1, 1]) {
        if (aliveEnemies(sim) >= limit) return;
        const c = Math.cos(a * s);
        const sn = Math.sin(a * s);
        const ux = dx * c - dy * sn;
        const uy = dx * sn + dy * c;
        const r = child === "astM" ? TUNING.asteroid.M.radius : TUNING.asteroid.S.radius;
        const k = spawnEnemy(sim, child, e.x + ux * r, e.y + uy * r, sim.wave.n);
        if (!k) return;
        k.vx = ux * k.speed;
        k.vy = uy * k.speed;
        k.inside = e.inside;
    }
}
