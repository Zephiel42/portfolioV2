// Mini-bosses (every 5th wave): Warden (waves 5, 15, ...) and Hive (10, 20, ...).
// Both enter from the top edge over 1.5 s (invulnerable), then fight in two phases (B at <= 50 % HP,
// entered once: damage.ts flips e.st to 1 and emits "bossPhase").
// Field use:
//   warden  t0 = ring timer, t1 = drone timer, t2 = fan timer, dir = ring rotation (rad)
//   hive    t0 = volley timer, t1 = time left in the current fire / rest segment, dir = 1 firing / 0
//           resting, t2 = drone timer, tx = plate orbit angle, ty = spiral angle, t3 = bob clock

import { TUNING } from "./constants";
import { aliveEnemies, emit, fireEnemyBullet, spawnEnemy } from "./core";
import type { BossKind, Enemy, Sim } from "./types";

const EPS = 1e-9;
const DEG = Math.PI / 180;

/** Spawn a boss above the top edge; it glides in during `enter`. */
export function spawnBoss(sim: Sim, kind: BossKind): Enemy | null {
    const r = TUNING.boss[kind].radius;
    const e = spawnEnemy(sim, kind, 0, sim.cfg.hh + r + 0.5, sim.wave.n);
    if (!e) return null;
    e.inside = true; // bosses never use the wall latch
    if (kind === "warden") {
        e.t0 = 1.2;
        e.t1 = TUNING.boss.warden.dronesEvery;
        e.t2 = TUNING.boss.warden.fanEvery;
        e.dir = 0;
    } else {
        const H = TUNING.boss.hive;
        e.t0 = 0;
        e.t1 = 1.0; // short rest before the first spiral
        e.dir = 0;
        e.t2 = H.dronesEvery;
        e.tx = 0;
        e.ty = 0;
        e.t3 = 0;
        for (const pl of sim.plates) {
            pl.alive = true;
            pl.hp = H.plateHp;
            pl.regrow = 0;
            pl.flash = 0;
        }
        placePlates(sim, e);
        for (const pl of sim.plates) {
            pl.px = pl.x;
            pl.py = pl.y;
        }
    }
    return e;
}

export function updateBoss(sim: Sim, e: Enemy, dt: number): void {
    if (e.enter > 0) {
        // Glide from the spawn point to the home point (x 0, top band), arriving when `enter` reaches 0.
        const hy = sim.cfg.hh * (e.kind === "warden" ? TUNING.boss.warden.bandY : TUNING.boss.hive.anchorY);
        const k = Math.min(1, dt / e.enter);
        e.vx = -e.x / Math.max(e.enter, dt);
        e.vy = (hy - e.y) / Math.max(e.enter, dt);
        e.x -= e.x * k;
        e.y += (hy - e.y) * k;
        e.enter = Math.max(0, e.enter - dt);
        if (e.kind === "hive") placePlates(sim, e);
        return;
    }
    if (e.kind === "warden") updateWarden(sim, e, dt);
    else updateHive(sim, e, dt);
}

function spawnMinions(sim: Sim, e: Enemy, n: number): void {
    if (aliveEnemies(sim) + n > sim.caps.enemies) return;
    for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.8;
        const d = spawnEnemy(sim, "drone", e.x + Math.cos(a) * (e.r + 0.6), e.y + Math.sin(a) * (e.r + 0.6), sim.wave.n);
        if (d) {
            d.inside = true;
            d.vx = Math.cos(a) * 3;
            d.vy = Math.sin(a) * 3;
        }
    }
}

function ring(sim: Sim, e: Enemy, count: number, offset: number, speed: number): void {
    for (let i = 0; i < count; i++) {
        const a = offset + (i / count) * Math.PI * 2;
        fireEnemyBullet(sim, e.x + Math.cos(a) * e.r * 0.8, e.y + Math.sin(a) * e.r * 0.8, Math.cos(a), Math.sin(a), speed);
    }
    emit(sim, "enemyShot", e.x, e.y, count, e.kind);
}

function updateWarden(sim: Sim, e: Enemy, dt: number): void {
    const W = TUNING.boss.warden;
    const p = sim.player;
    const phaseB = e.st === 1;
    // Move toward (playerX * 0.6, top band).
    const tx = Math.max(-sim.cfg.hw + e.r, Math.min(sim.cfg.hw - e.r, p.x * W.follow));
    const ty = sim.cfg.hh * W.bandY;
    const dx = tx - e.x;
    const dy = ty - e.y;
    const d = Math.hypot(dx, dy);
    const sp = phaseB ? W.speedB : W.speedA;
    if (d > 0.05) {
        const s = Math.min(sp, d / dt);
        e.vx = (dx / d) * s;
        e.vy = (dy / d) * s;
    } else e.vx = e.vy = 0;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.angle += dt * 0.6;

    // Rings.
    e.t0 -= dt;
    if (e.t0 <= EPS) {
        ring(sim, e, W.ringCount, e.dir, phaseB ? W.ringSpeedB : W.ringSpeedA);
        e.dir += W.ringRotateDeg * DEG;
        e.t0 += phaseB ? W.ringEveryB : W.ringEveryA;
    }
    if (!phaseB) {
        e.t1 -= dt;
        if (e.t1 <= EPS) {
            spawnMinions(sim, e, W.drones);
            e.t1 += W.dronesEvery;
        }
    } else {
        e.t2 -= dt;
        if (e.t2 <= EPS) {
            let ax = p.x - e.x;
            let ay = p.y - e.y;
            const l = Math.hypot(ax, ay) || 1;
            ax /= l;
            ay /= l;
            const base = Math.atan2(ay, ax);
            for (let i = 0; i < W.fanCount; i++) {
                const a = base + (-W.fanDeg + (2 * W.fanDeg * i) / (W.fanCount - 1)) * DEG;
                fireEnemyBullet(sim, e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, Math.cos(a), Math.sin(a), W.fanSpeed);
            }
            emit(sim, "enemyShot", e.x, e.y, W.fanCount, e.kind);
            e.t2 += W.fanEvery;
        }
    }
}

function placePlates(sim: Sim, e: Enemy): void {
    const H = TUNING.boss.hive;
    const n = sim.plates.length;
    for (let i = 0; i < n; i++) {
        const pl = sim.plates[i];
        const a = e.tx + (i / n) * Math.PI * 2;
        pl.x = e.x + Math.cos(a) * H.plateOrbit;
        pl.y = e.y + Math.sin(a) * H.plateOrbit;
    }
}

function updateHive(sim: Sim, e: Enemy, dt: number): void {
    const H = TUNING.boss.hive;
    const phaseB = e.st === 1;
    // Anchor + bob.
    e.t3 += dt;
    const ax = 0;
    const ay = sim.cfg.hh * H.anchorY + Math.sin(e.t3 * 0.9) * H.bob;
    e.vx = (ax - e.x) / dt;
    e.vy = (ay - e.y) / dt;
    e.x = ax;
    e.y = ay;
    e.angle += dt * 0.4;

    // Plates: orbit, regrow.
    e.tx += dt * (phaseB ? H.plateSpinB : H.plateSpinA);
    for (const pl of sim.plates) {
        pl.px = pl.x;
        pl.py = pl.y;
        if (pl.flash > 0) pl.flash = Math.max(0, pl.flash - dt);
        if (!pl.alive) {
            pl.regrow -= dt;
            if (pl.regrow <= EPS) {
                pl.alive = true;
                pl.hp = H.plateHp;
            }
        }
    }
    placePlates(sim, e);

    // Spiral: fire for volleyTime, then rest.
    e.t1 -= dt;
    if (e.t1 <= EPS) {
        if (e.dir === 1) {
            e.dir = 0;
            e.t1 += phaseB ? H.restB : H.restA;
        } else {
            e.dir = 1;
            e.t1 += H.volleyTime;
            e.t0 = 0;
        }
    }
    if (e.dir === 1) {
        e.t0 -= dt;
        if (e.t0 <= EPS) {
            const arms = phaseB ? H.armsB : H.armsA;
            for (let i = 0; i < arms; i++) {
                const a = e.ty + (i / arms) * Math.PI * 2;
                fireEnemyBullet(sim, e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, Math.cos(a), Math.sin(a), H.spiralSpeed);
            }
            emit(sim, "enemyShot", e.x, e.y, arms, e.kind);
            e.ty += H.spiralTurn;
            e.t0 += H.volleyEvery;
        }
    }
    e.t2 -= dt;
    if (e.t2 <= EPS) {
        spawnMinions(sim, e, H.drones);
        e.t2 += H.dronesEvery;
    }
}
