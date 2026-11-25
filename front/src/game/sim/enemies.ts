// Enemy AI (one update per kind), arena walls, enemy bullets, and player contacts.
// Per-kind use of the generic Enemy fields:
//   charger  st = CH_* state, t0 = state timer, (tx, ty) = locked dash target, (dir unused)
//   gunship  t0 = time to the next burst, t1 = strafe flip timer, st = shots left in the burst,
//            t2 = gap to the next shot of the burst, dir = strafe direction (+1 / -1)
//   asteroid angle = spin, dir = spin speed sign
//   bosses   see boss.ts

import { TUNING } from "./constants";
import { burstScale, emit, fireEnemyBullet, isInside } from "./core";
import { damageEnemy, hitPlayer, killEnemy } from "./damage";
import { updateBoss } from "./boss";
import { CH_APPROACH, CH_DASH, CH_RECOVER, CH_TELEGRAPH, isAsteroid, isBoss, type Enemy, type Sim } from "./types";

const EPS = 1e-9;

export function updateEnemies(sim: Sim, dt: number): void {
    const items = sim.enemies.items;
    for (let i = 0; i < sim.enemies.count; i++) {
        const e = items[i];
        if (e.dead) continue;
        e.px = e.x;
        e.py = e.y;
        if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
        if (!e.inside && isInside(sim, e.x, e.y)) {
            e.inside = true;
            if (e.kind === "gunship") e.t0 = TUNING.gunship.firstBurst;
        }
        switch (e.kind) {
            case "drone":
                updateDrone(sim, e, dt);
                break;
            case "charger":
                updateCharger(sim, e, dt);
                break;
            case "gunship":
                updateGunship(sim, e, dt);
                break;
            case "astL":
            case "astM":
            case "astS":
                e.angle += dt * (0.4 + (e.id % 5) * 0.15) * e.dir;
                break;
            case "warden":
            case "hive":
                updateBoss(sim, e, dt);
                continue; // bosses move themselves
        }
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.inside) walls(sim, e);
    }
}

/** Keep an "inside" enemy in the arena: asteroids bounce, ships are soft-clamped. */
function walls(sim: Sim, e: Enemy): void {
    const mx = sim.cfg.hw - e.r;
    const my = sim.cfg.hh - e.r;
    const bounce = isAsteroid(e.kind);
    let hit = false;
    if (e.x > mx) {
        e.x = mx;
        if (e.vx > 0) e.vx = bounce ? -e.vx : 0;
        hit = true;
    } else if (e.x < -mx) {
        e.x = -mx;
        if (e.vx < 0) e.vx = bounce ? -e.vx : 0;
        hit = true;
    }
    if (e.y > my) {
        e.y = my;
        if (e.vy > 0) e.vy = bounce ? -e.vy : 0;
        hit = true;
    } else if (e.y < -my) {
        e.y = -my;
        if (e.vy < 0) e.vy = bounce ? -e.vy : 0;
        hit = true;
    }
    if (!hit) return;
    if (e.kind === "charger" && e.st === CH_DASH) {
        e.st = CH_RECOVER;
        e.t0 = TUNING.charger.recover;
    } else if (e.kind === "gunship") {
        // Flip the strafe when pressed against a wall (at most once per flip window).
        if (e.t1 < TUNING.gunship.flipMin - 0.5) {
            e.dir = -e.dir;
            e.t1 = sim.rng.range(TUNING.gunship.flipMin, TUNING.gunship.flipMax);
        }
    }
}

function updateDrone(sim: Sim, e: Enemy, dt: number): void {
    const D = TUNING.drone;
    const p = sim.player;
    let dx = p.x - e.x;
    let dy = p.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
        dx /= d;
        dy /= d;
    }
    // Separation from nearby drones.
    let sx = 0;
    let sy = 0;
    const items = sim.enemies.items;
    for (let j = 0; j < sim.enemies.count; j++) {
        const o = items[j];
        if (o === e || o.dead || o.kind !== "drone") continue;
        const ox = e.x - o.x;
        const oy = e.y - o.y;
        const od = Math.hypot(ox, oy);
        if (od < D.sepDist && od > 1e-6) {
            const w = 1 - od / D.sepDist;
            sx += (ox / od) * w;
            sy += (oy / od) * w;
        }
    }
    const wx = (dx + sx * D.sepWeight) * e.speed;
    const wy = (dy + sy * D.sepWeight) * e.speed;
    steer(e, wx, wy, D.steer * dt);
    capSpeed(e, e.speed);
}

function steer(e: Enemy, wx: number, wy: number, maxDv: number): void {
    const dvx = wx - e.vx;
    const dvy = wy - e.vy;
    const l = Math.hypot(dvx, dvy);
    if (l <= maxDv) {
        e.vx = wx;
        e.vy = wy;
    } else {
        e.vx += (dvx / l) * maxDv;
        e.vy += (dvy / l) * maxDv;
    }
}

function capSpeed(e: Enemy, max: number): void {
    const s = Math.hypot(e.vx, e.vy);
    if (s > max) {
        e.vx *= max / s;
        e.vy *= max / s;
    }
}

function moveToward(e: Enemy, x: number, y: number, speed: number): void {
    const dx = x - e.x;
    const dy = y - e.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) {
        e.vx = e.vy = 0;
        return;
    }
    e.vx = (dx / d) * speed;
    e.vy = (dy / d) * speed;
}

function updateCharger(sim: Sim, e: Enemy, dt: number): void {
    const C = TUNING.charger;
    const p = sim.player;
    const scale = e.speed / C.approachSpeed; // wave speed scaling
    switch (e.st) {
        case CH_APPROACH: {
            moveToward(e, p.x, p.y, e.speed);
            if (e.inside && Math.hypot(p.x - e.x, p.y - e.y) < C.triggerDist) {
                e.st = CH_TELEGRAPH;
                e.t0 = C.telegraph;
                e.tx = p.x;
                e.ty = p.y;
                e.vx = e.vy = 0;
            }
            break;
        }
        case CH_TELEGRAPH:
            e.vx = e.vy = 0;
            e.t0 -= dt;
            if (e.t0 <= EPS) {
                e.st = CH_DASH;
                e.t0 = C.dashTime;
                let dx = e.tx - e.x;
                let dy = e.ty - e.y;
                const d = Math.hypot(dx, dy);
                if (d < 1e-6) {
                    dx = 0;
                    dy = -1;
                } else {
                    dx /= d;
                    dy /= d;
                }
                e.vx = dx * C.dashSpeed * scale;
                e.vy = dy * C.dashSpeed * scale;
                emit(sim, "chargerDash", e.x, e.y, 0, "charger");
            }
            break;
        case CH_DASH:
            e.t0 -= dt;
            if (e.t0 <= EPS) {
                e.st = CH_RECOVER;
                e.t0 = C.recover;
            }
            break;
        case CH_RECOVER:
            moveToward(e, p.x, p.y, C.recoverSpeed * scale);
            e.t0 -= dt;
            if (e.t0 <= EPS) {
                e.st = CH_APPROACH;
                e.t0 = 0;
            }
            break;
    }
}

function updateGunship(sim: Sim, e: Enemy, dt: number): void {
    const G = TUNING.gunship;
    const p = sim.player;
    let dx = p.x - e.x;
    let dy = p.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
        dx /= d;
        dy /= d;
    }
    if (!e.inside) {
        e.vx = dx * e.speed;
        e.vy = dy * e.speed;
        return;
    }
    // Hold the 10-13 u ring and strafe tangentially.
    const radial = d < G.ringMin ? -1 : d > G.ringMax ? 1 : 0;
    const tx = -dy * e.dir;
    const ty = dx * e.dir;
    e.vx = tx * e.speed + dx * radial * e.speed * 0.8;
    e.vy = ty * e.speed + dy * radial * e.speed * 0.8;
    e.t1 -= dt;
    if (e.t1 <= EPS) {
        e.dir = -e.dir;
        e.t1 = sim.rng.range(G.flipMin, G.flipMax);
    }
    // Burst fire.
    e.t0 -= dt;
    if (e.t0 <= EPS && e.st === 0) {
        e.st = G.burstShots;
        e.t2 = 0;
        e.t0 += G.burstEvery * burstScale(sim.wave.n);
    }
    if (e.st > 0) {
        e.t2 -= dt;
        if (e.t2 <= EPS) {
            fireEnemyBullet(sim, e.x, e.y, dx, dy, TUNING.enemyBullet.speed);
            emit(sim, "enemyShot", e.x, e.y, 0, "gunship");
            e.st--;
            e.t2 += G.burstGap;
        }
    }
}

/** Enemy bullets: flight, expiry, hits on the player (pass through during i-frames). */
export function updateEnemyBullets(sim: Sim, dt: number): void {
    const pool = sim.eBullets;
    const p = sim.player;
    const hw = sim.cfg.hw + TUNING.arena.enemyBulletOut;
    const hh = sim.cfg.hh + TUNING.arena.enemyBulletOut;
    const pr = TUNING.player.radius;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        b.px = b.x;
        b.py = b.y;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (b.life <= EPS || Math.abs(b.x) > hw || Math.abs(b.y) > hh) {
            pool.release(i);
            continue;
        }
        if (!p.alive) continue;
        const rr = pr + b.r;
        if ((p.x - b.x) ** 2 + (p.y - b.y) ** 2 <= rr * rr) {
            if (hitPlayer(sim, b.dmg, b.x - b.vx * 0.05, b.y - b.vy * 0.05)) pool.release(i);
        }
    }
}

/** Player <-> enemy contacts. Kamikaze kinds (drone, charger) die on contact, even during i-frames. */
export function updateContacts(sim: Sim): void {
    const p = sim.player;
    if (!p.alive) return;
    const pr = TUNING.player.radius;
    const items = sim.enemies.items;
    for (let i = 0; i < sim.enemies.count; i++) {
        const e = items[i];
        if (e.dead || e.enter > 0) continue;
        const rr = e.r + pr;
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        if (dx * dx + dy * dy > rr * rr) continue;
        if (e.kind === "drone" || e.kind === "charger") {
            hitPlayer(sim, 1, e.x, e.y);
            killEnemy(sim, e);
            continue;
        }
        const boss = isBoss(e.kind);
        const hit = hitPlayer(sim, boss ? TUNING.boss.contactDamage : 1, e.x, e.y);
        if (hit && !boss) {
            damageEnemy(sim, e, e.kind === "gunship" ? TUNING.gunship.contactSelfDamage : TUNING.asteroid.contactSelfDamage);
        }
        // Push the ship out of solid bodies.
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 1e-6 && p.alive) {
            const push = rr - d;
            p.x += (dx / d) * push;
            p.y += (dy / d) * push;
            const mx = sim.cfg.hw - pr;
            const my = sim.cfg.hh - pr;
            p.x = Math.max(-mx, Math.min(mx, p.x));
            p.y = Math.max(-my, Math.min(my, p.y));
        }
        if (sim.over) return;
    }
}
