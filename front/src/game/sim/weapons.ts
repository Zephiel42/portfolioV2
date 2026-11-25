// Player blaster: fire cadence (first shot immediate), spread / rapid modes, bullet pool (recycles the
// oldest bullet when full), bullet flight and hits on enemies and Hive plates.

import { TUNING } from "./constants";
import { emit } from "./core";
import { damageEnemy } from "./damage";
import type { Bullet, Sim, SimInput } from "./types";

const B = TUNING.blaster;
const DEG = Math.PI / 180;
interface Mode {
    readonly angles: readonly number[];
    readonly interval: number;
}
const MODE_BASE: Mode = { angles: [0], interval: B.interval };
const MODE_SPREAD: Mode = { angles: [-B.spreadDeg, 0, B.spreadDeg], interval: B.interval };
const MODE_RAPID: Mode = { angles: [0], interval: B.rapidInterval };
const MODE_BOTH: Mode = { angles: B.spreadRapidDeg, interval: B.spreadRapidInterval };

/** Angles (deg) and interval for the current power-up state. */
export function weaponMode(spread: boolean, rapid: boolean): Mode {
    if (spread && rapid) return MODE_BOTH;
    if (spread) return MODE_SPREAD;
    if (rapid) return MODE_RAPID;
    return MODE_BASE;
}

function acquireBullet(sim: Sim): Bullet {
    const pool = sim.pBullets;
    const b = pool.acquire();
    if (b) return b;
    // Full: recycle the oldest (least life left; every player bullet starts with the same life).
    let oldest = 0;
    for (let i = 1; i < pool.count; i++) if (pool.items[i].life < pool.items[oldest].life) oldest = i;
    return pool.items[oldest];
}

export function updateWeapon(sim: Sim, input: SimInput, dt: number): void {
    const p = sim.player;
    if (p.fireCd > 0) p.fireCd -= dt;
    const want = p.alive && input.fire && (!input.aimAuto || sim.target >= 0);
    p.firing = want;
    if (!want) {
        if (p.fireCd < 0) p.fireCd = 0;
        return;
    }
    if (p.fireCd > 1e-9) return;
    const mode = weaponMode(p.spreadT > 0, p.rapidT > 0);
    p.fireCd += mode.interval;
    if (p.fireCd < 0) p.fireCd = 0;
    const base = Math.atan2(p.aimY, p.aimX);
    const mx = p.x + p.aimX * B.muzzle;
    const my = p.y + p.aimY * B.muzzle;
    for (const deg of mode.angles) {
        const a = base + deg * DEG;
        const b = acquireBullet(sim);
        b.x = b.px = mx;
        b.y = b.py = my;
        b.vx = Math.cos(a) * B.speed;
        b.vy = Math.sin(a) * B.speed;
        b.r = B.radius;
        b.life = B.life;
        b.dmg = B.damage;
    }
    emit(sim, "shot", mx, my, mode.angles.length);
}

/** Move player bullets, expire them, and resolve hits (plates block before the Hive core). */
export function updatePlayerBullets(sim: Sim, dt: number): void {
    const pool = sim.pBullets;
    const hw = sim.cfg.hw + TUNING.arena.playerBulletOut;
    const hh = sim.cfg.hh + TUNING.arena.playerBulletOut;
    const enemies = sim.enemies.items;
    outer: for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        b.px = b.x;
        b.py = b.y;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (b.life <= 1e-9 || Math.abs(b.x) > hw || Math.abs(b.y) > hh) {
            pool.release(i);
            continue;
        }
        for (const pl of sim.plates) {
            if (!pl.alive) continue;
            const rr = TUNING.boss.hive.plateRadius + b.r;
            if ((pl.x - b.x) ** 2 + (pl.y - b.y) ** 2 <= rr * rr) {
                pl.hp -= b.dmg;
                pl.flash = TUNING.feedback.flash;
                if (pl.hp <= 0) {
                    pl.alive = false;
                    pl.regrow = TUNING.boss.hive.plateRegrow;
                    emit(sim, "plateBreak", pl.x, pl.y);
                } else emit(sim, "plateHit", pl.x, pl.y);
                pool.release(i);
                continue outer;
            }
        }
        for (let j = 0; j < sim.enemies.count; j++) {
            const e = enemies[j];
            if (e.dead) continue;
            const rr = e.r + b.r;
            if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 <= rr * rr) {
                damageEnemy(sim, e, b.dmg);
                pool.release(i);
                continue outer;
            }
        }
    }
}
