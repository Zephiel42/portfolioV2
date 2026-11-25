// Simulation entry points: createSim / stepSim / resetSim / hashSim.
// Pure TypeScript (no three, no DOM). Deterministic: one seeded RNG, fixed dt, no allocation per step
// (pools and the event array are preallocated; only a new wave's queue is built once per wave).

import { DT, TUNING } from "./constants";
import { MAX_EVENTS } from "./core";
import { updateContacts, updateEnemies, updateEnemyBullets } from "./enemies";
import { resetPlayer, updatePlayer } from "./player";
import { Pool } from "./pool";
import { updatePickups, updatePowerTimers } from "./powerups";
import { mulberry32 } from "./rng";
import { updateCombo } from "./score";
import type { Bullet, Enemy, Pickup, Plate, Sim, SimCaps, SimConfig, SimEvent, SimInput } from "./types";
import { startWave, updateWaves } from "./waves";
import { updatePlayerBullets, updateWeapon } from "./weapons";

const newEnemy = (): Enemy => ({
    id: 0,
    kind: "drone",
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    vx: 0,
    vy: 0,
    r: 0,
    hp: 0,
    maxHp: 0,
    score: 0,
    speed: 0,
    inside: false,
    st: 0,
    t0: 0,
    t1: 0,
    t2: 0,
    t3: 0,
    dir: 1,
    tx: 0,
    ty: 0,
    angle: 0,
    flash: 0,
    enter: 0,
    dead: false,
});
const newBullet = (): Bullet => ({ x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, r: 0, life: 0, dmg: 0 });
const newPickup = (): Pickup => ({ kind: "spread", x: 0, y: 0, px: 0, py: 0, life: 0 });
const newPlate = (): Plate => ({ alive: false, hp: 0, regrow: 0, x: 0, y: 0, px: 0, py: 0, flash: 0 });
const newEvent = (): SimEvent => ({ type: "shot", kind: null, power: null, x: 0, y: 0, value: 0, base: 0 });

export function capsFor(cfg: SimConfig): SimCaps & { particles: number } {
    const c = cfg.touch || cfg.lowQuality ? TUNING.caps.low : TUNING.caps.desktop;
    return { enemies: c.enemies, playerBullets: c.playerBullets, enemyBullets: c.enemyBullets, particles: c.particles };
}

/** Arena half extents for a viewport aspect (fixed for the whole run). */
export function arenaFor(aspect: number): { hw: number; hh: number } {
    const a = TUNING.arena;
    return aspect >= a.portraitBelow ? { ...a.landscape } : { ...a.portrait };
}

export function createSim(cfg: SimConfig, seed: number): Sim {
    const caps = capsFor(cfg);
    const sim: Sim = {
        cfg: { ...cfg },
        caps: { enemies: caps.enemies, playerBullets: caps.playerBullets, enemyBullets: caps.enemyBullets },
        rng: mulberry32(seed),
        seed,
        time: 0,
        steps: 0,
        player: {
            x: 0,
            y: 0,
            px: 0,
            py: 0,
            vx: 0,
            vy: 0,
            aimX: 0,
            aimY: 1,
            facing: Math.PI / 2,
            hp: 0,
            maxHp: 0,
            inv: 0,
            fireCd: 0,
            spreadT: 0,
            rapidT: 0,
            shieldHits: 0,
            shieldT: 0,
            alive: true,
            firing: false,
        },
        // Room for split children over the cap and a boss.
        enemies: new Pool(caps.enemies + TUNING.asteroid.capOverflow + 2, newEnemy),
        pBullets: new Pool(caps.playerBullets, newBullet),
        eBullets: new Pool(caps.enemyBullets, newBullet),
        pickups: new Pool(TUNING.caps.pickups, newPickup),
        plates: Array.from({ length: TUNING.boss.hive.plates }, newPlate),
        wave: { n: 0, phase: "banner", t: 0, queue: [], qi: 0, hit: false, bossKind: null },
        stats: { score: 0, kills: 0, time: 0, maxCombo: 0 },
        combo: 0,
        comboT: 0,
        killsSinceDrop: 0,
        nextId: 1,
        over: false,
        target: -1,
        events: Array.from({ length: MAX_EVENTS }, newEvent),
        eventCount: 0,
    };
    resetSim(sim, seed);
    return sim;
}

/** Restart in place with a new seed (reuses every pool). Events of the reset (wave 1 start) are kept. */
export function resetSim(sim: Sim, seed: number): void {
    sim.rng.state = seed >>> 0;
    sim.seed = seed;
    sim.time = 0;
    sim.steps = 0;
    sim.enemies.clear();
    sim.pBullets.clear();
    sim.eBullets.clear();
    sim.pickups.clear();
    for (const p of sim.plates) p.alive = false;
    sim.stats.score = sim.stats.kills = sim.stats.time = sim.stats.maxCombo = 0;
    sim.combo = 0;
    sim.comboT = 0;
    sim.killsSinceDrop = 0;
    sim.nextId = 1;
    sim.over = false;
    sim.target = -1;
    sim.eventCount = 0;
    resetPlayer(sim);
    startWave(sim, Math.max(1, Math.floor(sim.cfg.startWave ?? 1)), true);
}

/** One fixed step. sim.events[0..eventCount) holds what happened during it. */
export function stepSim(sim: Sim, input: SimInput, dt: number = DT): void {
    sim.eventCount = 0;
    if (sim.over) return;
    sim.time += dt;
    sim.steps++;
    sim.stats.time += dt;

    updatePlayer(sim, input, dt);
    updateWeapon(sim, input, dt);
    updateWaves(sim, dt);
    updateEnemies(sim, dt);
    updatePlayerBullets(sim, dt);
    updateEnemyBullets(sim, dt);
    updateContacts(sim);
    updatePickups(sim, dt);
    updatePowerTimers(sim, dt);
    updateCombo(sim, dt);

    // Remove the dead (swap-remove, from the end so indices stay valid).
    const pool = sim.enemies;
    for (let i = pool.count - 1; i >= 0; i--) if (pool.items[i].dead) pool.release(i);
}

/** The alive boss, if any. */
export function currentBoss(sim: Sim): Enemy | null {
    const items = sim.enemies.items;
    for (let i = 0; i < sim.enemies.count; i++) {
        const e = items[i];
        if (!e.dead && (e.kind === "warden" || e.kind === "hive")) return e;
    }
    return null;
}

/** FNV-1a over the quantised state (tests: determinism). */
export function hashSim(sim: Sim): number {
    let h = 0x811c9dc5;
    const mix = (v: number) => {
        const q = Math.round(v * 1000) | 0;
        h ^= q & 0xff;
        h = Math.imul(h, 0x01000193);
        h ^= (q >>> 8) & 0xff;
        h = Math.imul(h, 0x01000193);
        h ^= (q >>> 16) & 0xffff;
        h = Math.imul(h, 0x01000193);
    };
    const p = sim.player;
    mix(p.x);
    mix(p.y);
    mix(p.vx);
    mix(p.vy);
    mix(p.hp);
    mix(sim.stats.score);
    mix(sim.stats.kills);
    mix(sim.wave.n);
    mix(sim.rng.state);
    for (let i = 0; i < sim.enemies.count; i++) {
        const e = sim.enemies.items[i];
        mix(e.id);
        mix(e.x);
        mix(e.y);
        mix(e.hp);
    }
    for (let i = 0; i < sim.eBullets.count; i++) {
        mix(sim.eBullets.items[i].x);
        mix(sim.eBullets.items[i].y);
    }
    for (let i = 0; i < sim.pBullets.count; i++) mix(sim.pBullets.items[i].x);
    return h >>> 0;
}

export const IDLE_INPUT: Readonly<SimInput> = Object.freeze({ moveX: 0, moveY: 0, aimX: 0, aimY: 1, aimAuto: false, fire: false });
