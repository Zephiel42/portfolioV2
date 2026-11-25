// Waves: the fixed table for waves 1-10, the budget generator for wave 11+, and the wave flow
// (banner -> spawning packets every 1.2 s under the enemy cap -> clear -> intermission -> next wave).

import { spawnBoss } from "./boss";
import { TUNING } from "./constants";
import { aliveEnemies, bossForWave, emit, spawnEnemy } from "./core";
import type { Rng } from "./rng";
import { waveBonus } from "./score";
import type { Packet, Sim, SpawnKind } from "./types";

const W = TUNING.waves;
const A = TUNING.arena;

const pk = (kind: SpawnKind, count: number): Packet => ({ kind, count });
const drones = (...sizes: number[]): Packet[] => sizes.map((n) => pk("drone", n));
const ones = (kind: SpawnKind, n: number): Packet[] => Array.from({ length: n }, () => pk(kind, 1));

/** Interleave packets: a drone packet, then up to two others, repeated. */
function interleave(dronePackets: Packet[], others: Packet[]): Packet[] {
    const out: Packet[] = [];
    let i = 0;
    let j = 0;
    while (i < dronePackets.length || j < others.length) {
        if (i < dronePackets.length) out.push(dronePackets[i++]);
        for (let k = 0; k < 2 && j < others.length; k++) out.push(others[j++]);
    }
    return out;
}

/** Waves 1-10 (section 6 of the spec). */
export const WAVES_1_10: readonly (readonly Packet[])[] = [
    drones(4, 4),
    interleave(drones(5, 5), ones("astL", 2)),
    interleave(drones(5, 5), [...ones("astL", 2), ...ones("charger", 3)]),
    interleave(drones(4, 4, 4), [...ones("charger", 2), ...ones("gunship", 2)]),
    [pk("warden", 1)],
    interleave(drones(5, 5, 4), [...ones("astL", 3), ...ones("charger", 3), ...ones("gunship", 1)]),
    interleave(drones(4, 4, 4), [...ones("charger", 4), ...ones("gunship", 3)]),
    interleave(drones(6, 6, 6), [...ones("astL", 4), ...ones("charger", 3), ...ones("gunship", 2)]),
    interleave(drones(6, 5, 5), [...ones("charger", 5), ...ones("gunship", 4)]),
    [pk("hive", 1)],
];

export const waveBudget = (n: number): number => W.budgetBase + W.budgetPerWave * (n - 10);
export const maxGunships = (n: number): number => 2 + Math.floor(n / 6);

type Drawable = "drone" | "charger" | "astL" | "gunship";
const DRAW_KINDS: readonly Drawable[] = ["drone", "charger", "astL", "gunship"];

/** Wave composition for wave n (boss waves: just the boss). Deterministic for a given RNG state. */
export function generateWave(n: number, rng: Rng): Packet[] {
    const boss = bossForWave(n);
    if (boss) return [pk(boss, 1)];
    let budget = Math.max(8, n >= 11 ? waveBudget(n) : 8 + 4 * n);
    const counts = { drone: 0, charger: 0, astL: 0, gunship: 0 };
    const weights = [0, 0, 0, 0];
    while (budget > 0) {
        for (let i = 0; i < DRAW_KINDS.length; i++) {
            const k = DRAW_KINDS[i];
            const unlocked = k === "drone" || n >= W.unlock[k];
            const capped = (k === "gunship" && counts.gunship >= maxGunships(n)) || (k === "charger" && counts.charger >= W.maxChargers);
            weights[i] = unlocked && !capped && W.cost[k] <= budget ? W.weight[k] : 0;
        }
        const i = rng.pick(weights);
        const k = DRAW_KINDS[i < 0 ? 0 : i];
        counts[k]++;
        budget -= W.cost[k];
    }
    // Drones in packets of 4-6 (a remainder below 4 stays a small packet).
    const dp: Packet[] = [];
    let d = counts.drone;
    while (d > 6) {
        let s = rng.int(W.dronePacketMin, W.dronePacketMax);
        if (d - s < W.dronePacketMin && d - W.dronePacketMin >= W.dronePacketMin) s = d - W.dronePacketMin;
        dp.push(pk("drone", s));
        d -= s;
    }
    if (d > 0) dp.push(pk("drone", d));
    const others: Packet[] = [];
    const order: Drawable[] = ["astL", "charger", "gunship"];
    // Round-robin the other kinds so a wave mixes them.
    let left = counts.astL + counts.charger + counts.gunship;
    const c = { ...counts };
    while (left > 0) {
        for (const k of order) {
            if (c[k] > 0) {
                others.push(pk(k, 1));
                c[k]--;
                left--;
            }
        }
    }
    return interleave(dp, others);
}

/** Total units per kind in a wave queue. */
export function waveTotals(q: readonly Packet[]): Record<SpawnKind, number> {
    const t: Record<SpawnKind, number> = { drone: 0, charger: 0, gunship: 0, astL: 0, warden: 0, hive: 0 };
    for (const p of q) t[p.kind] += p.count;
    return t;
}

/** Begin wave n: build its queue and show the banner. */
export function startWave(sim: Sim, n: number, firstOfRun = false): void {
    const w = sim.wave;
    w.n = n;
    w.phase = "banner";
    w.t = firstOfRun ? W.firstBanner : W.banner;
    w.queue = n <= WAVES_1_10.length ? WAVES_1_10[n - 1].map((p) => pk(p.kind, p.count)) : generateWave(n, sim.rng);
    w.qi = 0;
    w.hit = false;
    w.bossKind = bossForWave(n);
    emit(sim, "waveStart", 0, 0, n);
    if (w.bossKind) emit(sim, "bossIncoming", 0, 0, n, w.bossKind);
}

export function updateWaves(sim: Sim, dt: number): void {
    const w = sim.wave;
    switch (w.phase) {
        case "banner":
            w.t -= dt;
            if (w.t <= 1e-9) {
                w.phase = "spawning";
                w.t = 0;
            }
            return;
        case "spawning": {
            if (w.qi < w.queue.length) {
                w.t -= dt;
                if (w.t > 1e-9) return;
                const p = w.queue[w.qi];
                const boss = p.kind === "warden" || p.kind === "hive";
                if (!boss && aliveEnemies(sim) + p.count > sim.caps.enemies) {
                    w.t = 0; // wait for room
                    return;
                }
                spawnPacket(sim, p);
                w.qi++;
                w.t = W.packetEvery;
                return;
            }
            if (aliveEnemies(sim) > 0) return;
            const bonus = waveBonus(w.n, !w.hit);
            sim.stats.score += bonus;
            emit(sim, "waveClear", 0, 0, bonus, null, null, w.hit ? 0 : 1);
            w.phase = "intermission";
            w.t = W.intermission;
            return;
        }
        case "intermission":
            w.t -= dt;
            if (w.t <= 1e-9) startWave(sim, w.n + 1);
            return;
    }
}

// ── Spawning ────────────────────────────────────────────────────────────────

/** Edge 0 top, 1 bottom, 2 left, 3 right. Fills spawnPt with the packet centre outside that edge. */
const spawnPt = { x: 0, y: 0, edge: 0 };

function edgePoint(sim: Sim, edge: number, along: number): void {
    const hw = sim.cfg.hw;
    const hh = sim.cfg.hh;
    const o = A.spawnOutside;
    spawnPt.edge = edge;
    switch (edge) {
        case 0:
            spawnPt.x = along * (hw - 1.5);
            spawnPt.y = hh + o;
            break;
        case 1:
            spawnPt.x = along * (hw - 1.5);
            spawnPt.y = -hh - o;
            break;
        case 2:
            spawnPt.x = -hw - o;
            spawnPt.y = along * (hh - 1.5);
            break;
        default:
            spawnPt.x = hw + o;
            spawnPt.y = along * (hh - 1.5);
    }
}

/** Offset of member i of an n-member packet along the edge. */
const memberOffset = (i: number, n: number): number => (i - (n - 1) / 2) * 1.1;

function memberPos(sim: Sim, i: number, n: number, out: { x: number; y: number }): void {
    const off = memberOffset(i, n);
    const horizontal = spawnPt.edge <= 1;
    out.x = spawnPt.x + (horizontal ? off : 0);
    out.y = spawnPt.y + (horizontal ? 0 : off);
    // Members stay outside the edge (clamped along it).
    if (horizontal) out.x = Math.max(-sim.cfg.hw, Math.min(sim.cfg.hw, out.x));
    else out.y = Math.max(-sim.cfg.hh, Math.min(sim.cfg.hh, out.y));
}

const mp = { x: 0, y: 0 };

function packetClear(sim: Sim, n: number): boolean {
    const p = sim.player;
    for (let i = 0; i < n; i++) {
        memberPos(sim, i, n, mp);
        if (Math.hypot(mp.x - p.x, mp.y - p.y) < A.spawnMinDist) return false;
    }
    return true;
}

/** Choose a spawn edge (rejecting edges near the player; then the farthest edge). */
export function chooseSpawn(sim: Sim, n: number): void {
    for (let tries = 0; tries <= A.spawnRerolls; tries++) {
        edgePoint(sim, sim.rng.int(0, 3), sim.rng.range(-1, 1));
        if (packetClear(sim, n)) return;
    }
    const p = sim.player;
    const dist = [sim.cfg.hh - p.y, p.y + sim.cfg.hh, p.x + sim.cfg.hw, sim.cfg.hw - p.x];
    let best = 0;
    for (let e = 1; e < 4; e++) if (dist[e] > dist[best]) best = e;
    edgePoint(sim, best, sim.rng.range(-1, 1));
}

function spawnPacket(sim: Sim, p: Packet): void {
    if (p.kind === "warden" || p.kind === "hive") {
        spawnBoss(sim, p.kind);
        return;
    }
    chooseSpawn(sim, p.count);
    const pl = sim.player;
    for (let i = 0; i < p.count; i++) {
        memberPos(sim, i, p.count, mp);
        const e = spawnEnemy(sim, p.kind, mp.x, mp.y, sim.wave.n);
        if (!e) return;
        if (p.kind === "astL") {
            // Drift toward a random point within 6 u of the centre.
            const a = sim.rng.range(0, Math.PI * 2);
            const r = sim.rng.range(0, TUNING.asteroid.aimSpread);
            const dx = Math.cos(a) * r - e.x;
            const dy = Math.sin(a) * r - e.y;
            const l = Math.hypot(dx, dy) || 1;
            e.vx = (dx / l) * e.speed;
            e.vy = (dy / l) * e.speed;
            e.dir = sim.rng.next() < 0.5 ? -1 : 1;
        } else {
            const dx = pl.x - e.x;
            const dy = pl.y - e.y;
            const l = Math.hypot(dx, dy) || 1;
            e.vx = (dx / l) * e.speed * 0.6;
            e.vy = (dy / l) * e.speed * 0.6;
        }
    }
}
