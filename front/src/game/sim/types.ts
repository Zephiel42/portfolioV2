// Simulation data model. Plain mutable objects, preallocated in pools (no allocation per step).
// Coordinates: 2D arena plane, x right, y "up the screen"; the view maps (x, y) to three (x, 0, -y).

import type { Pool } from "./pool";
import type { Rng } from "./rng";

export interface Vec2 {
    x: number;
    y: number;
}

export type EnemyKind = "drone" | "charger" | "gunship" | "astL" | "astM" | "astS" | "warden" | "hive";
export type BossKind = "warden" | "hive";
export type PowerKind = "spread" | "rapid" | "shield" | "heal";
/** What a wave packet spawns. */
export type SpawnKind = "drone" | "charger" | "gunship" | "astL" | "warden" | "hive";

export const ENEMY_KINDS: readonly EnemyKind[] = ["drone", "charger", "gunship", "astL", "astM", "astS", "warden", "hive"];
export const POWER_KINDS: readonly PowerKind[] = ["spread", "rapid", "shield", "heal"];

export const isBoss = (k: EnemyKind): k is BossKind => k === "warden" || k === "hive";
export const isAsteroid = (k: EnemyKind): boolean => k === "astL" || k === "astM" || k === "astS";

export interface Player {
    x: number;
    y: number;
    px: number;
    py: number;
    vx: number;
    vy: number;
    /** Aim direction (unit). Bullets use it exactly. */
    aimX: number;
    aimY: number;
    /** Visual heading (rad, 0 = +x), turns toward the aim at a limited rate. */
    facing: number;
    hp: number;
    maxHp: number;
    /** Invulnerability time left (s). */
    inv: number;
    fireCd: number;
    /** Seconds left on each timed power-up. */
    spreadT: number;
    rapidT: number;
    shieldHits: number;
    shieldT: number;
    alive: boolean;
    /** True while the trigger is held this step (for the view's muzzle flash / HUD). */
    firing: boolean;
}

/** Charger states. */
export const CH_APPROACH = 0;
export const CH_TELEGRAPH = 1;
export const CH_DASH = 2;
export const CH_RECOVER = 3;

export interface Enemy {
    id: number;
    kind: EnemyKind;
    x: number;
    y: number;
    px: number;
    py: number;
    vx: number;
    vy: number;
    r: number;
    hp: number;
    maxHp: number;
    /** Base score (before the combo multiplier). */
    score: number;
    speed: number;
    /** 0.5 u past the wall at least once. */
    inside: boolean;
    /** AI state (charger states, boss phase 0 = A / 1 = B, gunship shots left in the burst). */
    st: number;
    /** AI timers (meaning per kind; see enemies.ts / boss.ts). */
    t0: number;
    t1: number;
    t2: number;
    t3: number;
    /** Strafe direction (+1 / -1) or ring rotation offset. */
    dir: number;
    /** Locked target (charger dash) / spiral angle. */
    tx: number;
    ty: number;
    /** Visual spin seed / angle. */
    angle: number;
    /** Hit flash time left. */
    flash: number;
    /** Boss: entering (invulnerable) time left. */
    enter: number;
    dead: boolean;
}

export interface Bullet {
    x: number;
    y: number;
    px: number;
    py: number;
    vx: number;
    vy: number;
    r: number;
    life: number;
    dmg: number;
}

export interface Pickup {
    kind: PowerKind;
    x: number;
    y: number;
    px: number;
    py: number;
    life: number;
}

/** Hive shield plate (not an enemy: never counts toward the cap or the wave clear). */
export interface Plate {
    alive: boolean;
    hp: number;
    regrow: number;
    x: number;
    y: number;
    px: number;
    py: number;
    flash: number;
}

export interface Packet {
    kind: SpawnKind;
    count: number;
}

export type WavePhase = "banner" | "spawning" | "intermission";

export interface WaveState {
    n: number;
    phase: WavePhase;
    /** Time left in the banner / intermission, or until the next packet while spawning. */
    t: number;
    queue: Packet[];
    qi: number;
    /** A player hit (not absorbed) happened during this wave. */
    hit: boolean;
    bossKind: BossKind | null;
}

export type SimEventType =
    | "shot" // player fired (x, y = muzzle; value = bullets)
    | "enemyShot" // x, y
    | "enemyHit" // enemy damaged, alive (kind, x, y)
    | "kill" // kind, x, y, value = points gained, base = base score
    | "spawn" // kind, x, y
    | "playerHit" // x, y, value = hp left
    | "shieldHit" // x, y, value = hits left
    | "pickup" // power, x, y, value = points
    | "drop" // power, x, y
    | "plateHit" // x, y
    | "plateBreak" // x, y
    | "split" // x, y (asteroid broke)
    | "bossIncoming" // kind
    | "bossPhase" // kind, x, y
    | "bossDead" // kind, x, y
    | "waveStart" // value = wave
    | "waveClear" // value = bonus, flawless 0/1 in base
    | "chargerDash" // x, y
    | "gameOver";

export interface SimEvent {
    type: SimEventType;
    kind: EnemyKind | null;
    power: PowerKind | null;
    x: number;
    y: number;
    value: number;
    base: number;
}

export interface SimConfig {
    /** Arena half extents (fixed for the whole run). */
    hw: number;
    hh: number;
    /** Touch controls: longer i-frames, slower enemy bullets, lower caps. */
    touch: boolean;
    /** Low quality tier: lower caps. */
    lowQuality?: boolean;
    /** First wave (debug / tests). Default 1. */
    startWave?: number;
}

export interface SimCaps {
    enemies: number;
    playerBullets: number;
    enemyBullets: number;
}

export interface SimInput {
    /** Movement, length <= 1. */
    moveX: number;
    moveY: number;
    /** Manual aim direction (unit) when aimAuto is false. */
    aimX: number;
    aimY: number;
    /** Aim at the auto-aim target (touch / gamepad without right stick). */
    aimAuto: boolean;
    /** Trigger held. With aimAuto, shots only go out while a target exists. */
    fire: boolean;
}

export interface Stats {
    score: number;
    kills: number;
    /** Sim seconds alive. */
    time: number;
    maxCombo: number;
}

export interface Sim {
    readonly cfg: Readonly<SimConfig>;
    readonly caps: SimCaps;
    rng: Rng;
    seed: number;
    time: number;
    steps: number;
    player: Player;
    enemies: Pool<Enemy>;
    pBullets: Pool<Bullet>;
    eBullets: Pool<Bullet>;
    pickups: Pool<Pickup>;
    plates: Plate[];
    wave: WaveState;
    stats: Stats;
    combo: number;
    comboT: number;
    killsSinceDrop: number;
    nextId: number;
    over: boolean;
    /** Current auto-aim target id (-1 none), for the view's reticle. */
    target: number;
    /** Events of the last step: events[0..eventCount). Objects are reused. */
    events: SimEvent[];
    eventCount: number;
}
