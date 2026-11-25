// Shared simulation helpers: events, enemy creation and scaling, enemy bullets.

import { TUNING } from "./constants";
import { isBoss, type BossKind, type Enemy, type EnemyKind, type PowerKind, type Sim, type SimEventType } from "./types";

export const MAX_EVENTS = 512;

export function emit(
    sim: Sim,
    type: SimEventType,
    x = 0,
    y = 0,
    value = 0,
    kind: EnemyKind | null = null,
    power: PowerKind | null = null,
    base = 0,
): void {
    if (sim.eventCount >= MAX_EVENTS) return;
    const e = sim.events[sim.eventCount++];
    e.type = type;
    e.x = x;
    e.y = y;
    e.value = value;
    e.kind = kind;
    e.power = power;
    e.base = base;
}

export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

// ── Scaling (wave n > 10) ────────────────────────────────────────────────────

const S = TUNING.scaling;
export const speedScale = (n: number): number => 1 + Math.min(S.speedMax, S.speedPer * Math.max(0, n - S.from));
export const burstScale = (n: number): number => 1 - Math.min(S.burstMax, S.burstPer * Math.max(0, n - S.from));
export const hpScale = (n: number): number => 1 + Math.floor(Math.max(0, n - S.from) / S.hpEvery) * S.hpStep;

/** Boss HP: base * (1 + 0.35 c), c = earlier appearances of the same boss (Warden 5, 15, 25 ...; Hive 10, 20 ...). */
export function bossHp(kind: BossKind, wave: number): number {
    const base = TUNING.boss[kind].hp;
    const c = Math.max(0, Math.floor((Math.floor(wave / 5) - 1) / 2));
    return Math.round(base * (1 + TUNING.boss.hpPerCycle * c));
}

export const bossForWave = (wave: number): BossKind | null => (wave > 0 && wave % 5 === 0 ? (wave % 10 === 5 ? "warden" : "hive") : null);

// ── Enemies ──────────────────────────────────────────────────────────────────

function stats(kind: EnemyKind): { hp: number; r: number; speed: number; score: number } {
    const T = TUNING;
    switch (kind) {
        case "drone":
            return { hp: T.drone.hp, r: T.drone.radius, speed: T.drone.speed, score: T.drone.score };
        case "charger":
            return { hp: T.charger.hp, r: T.charger.radius, speed: T.charger.approachSpeed, score: T.charger.score };
        case "gunship":
            return { hp: T.gunship.hp, r: T.gunship.radius, speed: T.gunship.strafe, score: T.gunship.score };
        case "astL":
            return { hp: T.asteroid.L.hp, r: T.asteroid.L.radius, speed: T.asteroid.L.speed, score: T.asteroid.L.score };
        case "astM":
            return { hp: T.asteroid.M.hp, r: T.asteroid.M.radius, speed: T.asteroid.M.speed, score: T.asteroid.M.score };
        case "astS":
            return { hp: T.asteroid.S.hp, r: T.asteroid.S.radius, speed: T.asteroid.S.speed, score: T.asteroid.S.score };
        case "warden":
            return { hp: T.boss.warden.hp, r: T.boss.warden.radius, speed: T.boss.warden.speedA, score: T.boss.warden.score };
        case "hive":
            return { hp: T.boss.hive.hp, r: T.boss.hive.radius, speed: 0, score: T.boss.hive.score };
    }
}

/**
 * Create an enemy at (x, y) for wave `n` (scaled stats). Null when the pool is full. Every field is
 * (re)initialised: pool objects are reused.
 */
export function spawnEnemy(sim: Sim, kind: EnemyKind, x: number, y: number, n: number): Enemy | null {
    const e = sim.enemies.acquire();
    if (!e) return null;
    const s = stats(kind);
    const boss = isBoss(kind);
    const hp = boss ? bossHp(kind as BossKind, n) : Math.ceil(s.hp * hpScale(n));
    let speed = s.speed * speedScale(n);
    if (kind === "drone") speed = Math.min(speed, TUNING.drone.speedCap);
    e.id = sim.nextId++;
    e.kind = kind;
    e.x = e.px = x;
    e.y = e.py = y;
    e.vx = e.vy = 0;
    e.r = s.r;
    e.hp = e.maxHp = hp;
    e.score = s.score;
    e.speed = speed;
    e.inside = false;
    e.st = 0;
    e.t0 = e.t1 = e.t2 = e.t3 = 0;
    e.dir = 1;
    e.tx = e.ty = 0;
    e.angle = sim.rng.next() * Math.PI * 2;
    e.flash = 0;
    e.enter = boss ? TUNING.boss.enterTime : 0;
    e.dead = false;
    emit(sim, "spawn", x, y, 0, kind);
    return e;
}

export function aliveEnemies(sim: Sim): number {
    let n = 0;
    const items = sim.enemies.items;
    for (let i = 0; i < sim.enemies.count; i++) if (!items[i].dead) n++;
    return n;
}

/** Enemy bullet from (x, y) along the unit direction (dx, dy). Skipped when the pool is full. */
export function fireEnemyBullet(sim: Sim, x: number, y: number, dx: number, dy: number, speed: number): void {
    const b = sim.eBullets.acquire();
    if (!b) return;
    const k = sim.cfg.touch ? TUNING.enemyBullet.speedTouch / TUNING.enemyBullet.speed : 1;
    b.x = b.px = x;
    b.y = b.py = y;
    b.vx = dx * speed * k;
    b.vy = dy * speed * k;
    b.r = TUNING.enemyBullet.radius;
    b.life = TUNING.enemyBullet.life;
    b.dmg = TUNING.enemyBullet.damage;
}

/** Inside test used for the "inside" latch. */
export function isInside(sim: Sim, x: number, y: number): boolean {
    const m = TUNING.arena.insideMargin;
    return Math.abs(x) < sim.cfg.hw - m && Math.abs(y) < sim.cfg.hh - m;
}
