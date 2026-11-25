// The space arena's controller. Implements EngineTakeover: the cube world's loop calls frame() every
// frame while it is installed. Owns the state machine
//   takeoff -> playing <-> paused -> dying -> over -> landing -> done      (Retry: over -> playing)
// the fixed-step accumulator (1/60 s, max 6 steps per frame, render interpolation), the sim-event
// dispatch to the view and the HUD, and a small external store for React (useSyncExternalStore).

import type { EngineTakeover, GameBridge, TakeoverCtx } from "../../world/engine/takeover";
import { InputDevices, type StickRings } from "../input/devices";
import { isActing, mapInput, type InputKind } from "../input/mapInput";
import { loadBest, saveBest } from "../sim/best";
import { DT, SHOOTER_BUILD_TAG, TUNING } from "../sim/constants";
import { comboMult } from "../sim/score";
import { arenaFor, capsFor, createSim, currentBoss, resetSim, stepSim } from "../sim/sim";
import type { BossKind, PowerKind, Sim, SimInput } from "../sim/types";
import { landingPose, takeoffPose } from "../view/Flight";
import { GameView } from "../view/GameView";

export type GameState = "loading" | "takeoff" | "playing" | "paused" | "dying" | "over" | "landing" | "done";

export type Banner =
    | { id: number; kind: "wave"; n: number; boss: BossKind | null }
    | { id: number; kind: "cleared"; bonus: number; flawless: boolean }
    | { id: number; kind: "power"; power: PowerKind };

export type Announcement =
    | { id: number; kind: "wave"; n: number }
    | { id: number; kind: "boss"; boss: BossKind }
    | { id: number; kind: "power"; power: PowerKind }
    | { id: number; kind: "over"; score: number; wave: number; newBest: boolean };

export interface OverStats {
    score: number;
    wave: number;
    kills: number;
    time: number;
    maxCombo: number;
    best: number;
    newBest: boolean;
}

export interface HudSnapshot {
    state: GameState;
    hp: number;
    maxHp: number;
    /** Increments on every hull hit (HUD flash). */
    hits: number;
    score: number;
    best: number;
    combo: number;
    mult: number;
    /** Combo timer left 0..1. */
    comboLeft: number;
    wave: number;
    boss: { kind: BossKind; frac: number; entering: boolean } | null;
    spread: number;
    rapid: number;
    shieldHits: number;
    shieldLeft: number;
    kind: InputKind;
    touch: boolean;
    hint: boolean;
    banner: Banner | null;
    announce: Announcement | null;
    over: OverStats | null;
}

export interface GameHostOptions {
    bridge: GameBridge;
    /** Full-screen element that receives pointer input (touch-action: none). */
    layer: HTMLElement;
    /** Warp overlay (opacity driven per frame). */
    warp: HTMLElement | null;
    /** Debug options (URL params, see pages/Home.tsx). */
    debug?: GameDebug;
    onDone(): void;
}

/** Debug entries for screenshots / testing: ?launch[=arena]&wave=N&demo=S. */
export interface GameDebug {
    /** First wave. */
    startWave?: number;
    /** Skip the take-off (straight into the arena). */
    skipTakeoff?: boolean;
    /** Pre-simulate this many seconds with an auto-pilot (headless browsers deliver few frames). */
    demoSeconds?: number;
}

const MAX_STEPS = 6;
const HINT_TIME = 3;
const DEATH_TIME = 1.2;
const DEATH_SCALE = 0.35;
const SLOWMO_TIME = 0.6;
const SLOWMO_SCALE = 0.4;
const BANNER_TIME = { wave: 1.5, cleared: 2.0, power: 1.2 } as const;
const PUBLISH_MS = 100;

const newSeed = (): number => ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;

export class GameHost implements EngineTakeover {
    readonly buildTag = SHOOTER_BUILD_TAG;
    private state: GameState = "loading";
    private ctx: TakeoverCtx | null = null;
    private sim: Sim | null = null;
    private view: GameView | null = null;
    private readonly devices: InputDevices;
    private readonly input: SimInput = { moveX: 0, moveY: 0, aimX: 0, aimY: 1, aimAuto: false, fire: false };
    private readonly aimPoint = { x: 0, y: 0 };
    private acc = 0;
    private t = 0;
    private time = 0;
    private hintT = 0;
    private slowT = 0;
    private dirty = true;
    private installed = false;
    private disposed = false;
    private bestScore = 0;
    /** Best score when the current run started ("New best!" compares against it). */
    private bestAtStart = 0;
    private savedThisRun = false;
    private hits = 0;
    private banner: Banner | null = null;
    private bannerT = 0;
    private announce: Announcement | null = null;
    private ids = 0;
    private over: OverStats | null = null;
    private snapshot: HudSnapshot;
    private lastSig = "";
    private lastPublish = 0;
    private readonly listeners = new Set<() => void>();
    private readonly flightOverride = { x: 0, y: 0 };
    private landFromX = 0;
    private landFromY = 0;
    private width = 1;
    private height = 1;
    private readonly onVisibility = () => {
        if (document.visibilityState === "hidden") this.pause();
    };

    constructor(private readonly opts: GameHostOptions) {
        this.devices = new InputDevices(opts.layer, {
            onPauseKey: () => this.togglePause(),
            onFocusLost: () => this.pause(),
            onKind: () => this.publish(true),
        });
        opts.layer.dataset.build = SHOOTER_BUILD_TAG;
        if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibility);
        this.bestScore = this.bestAtStart = loadBest()?.score ?? 0;
        this.snapshot = this.makeSnapshot();
    }

    /** Hand the canvas over to the arena. Returns false when the cube world is gone. */
    start(): boolean {
        if (this.disposed) return false;
        this.installed = this.opts.bridge.installTakeover(this);
        if (!this.installed) return false;
        this.state = "takeoff";
        this.t = 0;
        this.publish(true);
        return true;
    }

    set rings(r: StickRings) {
        this.devices.rings = r;
    }

    // ── Store (useSyncExternalStore) ───────────────────────────────────────

    readonly subscribe = (fn: () => void): (() => void) => {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    };

    readonly getSnapshot = (): HudSnapshot => this.snapshot;

    private makeSnapshot(): HudSnapshot {
        const s = this.sim;
        const p = s?.player;
        const boss = s ? currentBoss(s) : null;
        return {
            state: this.state,
            hp: p?.hp ?? TUNING.player.hp,
            maxHp: p?.maxHp ?? TUNING.player.maxHp,
            hits: this.hits,
            score: s?.stats.score ?? 0,
            best: this.bestScore,
            combo: s?.combo ?? 0,
            mult: comboMult(s?.combo ?? 0),
            comboLeft: s && s.combo > 0 ? Math.max(0, s.comboT / TUNING.combo.window) : 0,
            wave: s?.wave.n ?? 1,
            boss: boss ? { kind: boss.kind as BossKind, frac: Math.max(0, boss.hp / boss.maxHp), entering: boss.enter > 0 } : null,
            spread: p ? p.spreadT / TUNING.power.spreadTime : 0,
            rapid: p ? p.rapidT / TUNING.power.rapidTime : 0,
            shieldHits: p?.shieldHits ?? 0,
            shieldLeft: p ? p.shieldT / TUNING.power.shieldTime : 0,
            kind: this.devices.raw.kind,
            touch: !!this.ctx?.touch,
            hint: this.hintT > 0,
            banner: this.banner,
            announce: this.announce,
            over: this.over,
        };
    }

    /** Publish to React: at once when something discrete changed, else at most every 100 ms. */
    private publish(force = false): void {
        const s = this.sim;
        const boss = s ? currentBoss(s) : null;
        const sig = [
            this.state,
            s?.player.hp,
            this.hits,
            s?.stats.score,
            s?.combo,
            s?.wave.n,
            boss ? Math.ceil((boss.hp / boss.maxHp) * 100) : -1,
            boss?.enter ? 1 : 0,
            s?.player.shieldHits,
            s && s.player.spreadT > 0 ? 1 : 0,
            s && s.player.rapidT > 0 ? 1 : 0,
            this.devices.raw.kind,
            this.hintT > 0 ? 1 : 0,
            this.banner?.id ?? 0,
            this.announce?.id ?? 0,
            this.over ? 1 : 0,
            this.bestScore,
        ].join("|");
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        const timersRunning = !!s && (s.combo > 0 || s.player.spreadT > 0 || s.player.rapidT > 0 || s.player.shieldT > 0);
        if (!force && sig === this.lastSig && !(timersRunning && now - this.lastPublish >= PUBLISH_MS)) return;
        this.lastSig = sig;
        this.lastPublish = now;
        this.snapshot = this.makeSnapshot();
        for (const fn of this.listeners) fn();
    }

    // ── Commands from the HUD ──────────────────────────────────────────────

    togglePause(): void {
        if (this.state === "playing") this.pause();
        else if (this.state === "paused") this.resume();
    }

    pause(): void {
        if (this.state !== "playing") return;
        this.state = "paused";
        this.devices.enabled = false;
        this.devices.clear();
        this.dirty = true;
        this.publish(true);
    }

    resume(): void {
        if (this.state !== "paused") return;
        this.state = "playing";
        this.devices.enabled = true;
        this.publish(true);
    }

    /** Game over -> a new run in place (new seed, no flight, no controls hint). */
    retry(): void {
        if (this.state !== "over" || !this.sim || !this.view) return;
        resetSim(this.sim, newSeed());
        this.view.clearEffects();
        this.view.shipVisible = true;
        this.acc = 0;
        this.over = null;
        this.savedThisRun = false;
        this.bestAtStart = this.bestScore;
        this.hintT = 0;
        this.slowT = 0;
        this.state = "playing";
        this.devices.enabled = true;
        this.devices.clear();
        this.dispatch();
        this.publish(true);
    }

    /** "Back to the cube" (pause menu or game over): save the best, fly home. */
    quit(): void {
        if (this.state !== "paused" && this.state !== "over" && this.state !== "playing") return;
        this.saveRunBest();
        this.devices.enabled = false;
        this.devices.clear();
        const p = this.sim?.player;
        this.landFromX = p ? p.x : 0;
        this.landFromY = p ? p.y : 0;
        if (this.view) this.view.shipVisible = true;
        this.state = "landing";
        this.t = 0;
        this.publish(true);
    }

    private saveRunBest(): boolean {
        const s = this.sim;
        if (!s || this.savedThisRun) return false;
        this.savedThisRun = true;
        const isNew = saveBest(s.stats.score, s.wave.n);
        if (isNew) this.bestScore = Math.max(this.bestScore, s.stats.score);
        return isNew;
    }

    // ── EngineTakeover ─────────────────────────────────────────────────────

    resize(w: number, h: number): void {
        this.width = w;
        this.height = h;
        this.view?.resize(w, h);
        this.dirty = true;
    }

    frame(dt: number, ctx: TakeoverCtx): void {
        if (this.disposed) return;
        this.ctx = ctx;
        if (!this.sim || !this.view) this.build(ctx);
        const sim = this.sim!;
        const view = this.view!;
        view.reducedMotion = ctx.reducedMotion;
        this.time += dt;
        this.devices.poll();
        if (this.state === "takeoff" && this.opts.debug?.skipTakeoff) this.debugSkip(ctx);

        switch (this.state) {
            case "takeoff":
                this.takeoff(dt, ctx);
                break;
            case "playing":
                this.play(dt, ctx);
                break;
            case "paused":
                if (this.dirty) this.drawArena(0, ctx);
                break;
            case "dying": {
                this.t += dt;
                const scaled = dt * DEATH_SCALE;
                view.update(sim, 1, scaled, this.time, 0);
                this.drawArena(scaled, ctx, false);
                if (this.t >= DEATH_TIME) this.toOver();
                break;
            }
            case "over":
                view.update(sim, 1, dt, this.time, 0);
                this.drawArena(dt, ctx, false);
                break;
            case "landing":
                this.landing(dt, ctx);
                break;
            default:
                break;
        }
        this.tickBanner(dt);
        this.publish();
    }

    private build(ctx: TakeoverCtx): void {
        const w = ctx.width || this.width;
        const h = ctx.height || this.height;
        const arena = arenaFor(w / Math.max(1, h));
        const cfg = { ...arena, touch: ctx.touch, lowQuality: ctx.quality === "low", startWave: this.opts.debug?.startWave };
        this.sim = createSim(cfg, newSeed());
        const caps = capsFor(cfg);
        this.view = new GameView({
            ...arena,
            quality: ctx.quality,
            particles: caps.particles,
            enemyCap: this.sim.enemies.capacity,
            pBulletCap: caps.playerBullets,
            eBulletCap: caps.enemyBullets,
            shipModel: ctx.createShipModel(),
        });
        this.view.resize(w, h);
        this.devices.raw.kind = ctx.touch ? "touch" : "keys";
        this.devices.poll();
        if (this.devices.raw.pad.connected && !ctx.touch) this.devices.raw.kind = "pad";
    }

    private setWarp(k: number): void {
        const el = this.opts.warp;
        if (el) el.style.opacity = k <= 0.001 ? "0" : k.toFixed(3);
    }

    private drawArena(dt: number, ctx: TakeoverCtx, update = false): void {
        if (update && this.sim && this.view) this.view.update(this.sim, 1, dt, this.time, 0);        ctx.renderBackground(dt);
        this.view!.render(ctx.renderer);
        this.dirty = false;
    }

    private takeoff(dt: number, ctx: TakeoverCtx): void {
        const sim = this.sim!;
        const view = this.view!;
        // First let the cube finish turning to the game face (max 0.6 s).
        if (this.t === 0 && ctx.orienting && this.time < 0.6) {
            ctx.setShipFlight(0, 0, 0.2);
            ctx.renderBackground(dt);
            ctx.renderWorld();
            return;
        }
        this.t += dt;
        const pose = takeoffPose(this.t, ctx.reducedMotion);
        this.setWarp(pose.warp);
        if (pose.world) {
            ctx.setShipFlight(pose.lift, pose.follow, pose.thrust);
            ctx.renderBackground(dt);
            ctx.renderWorld();
        } else {
            const startY = sim.player.y;
            const fromY = -sim.cfg.hh - 3;
            this.flightOverride.x = sim.player.x;
            this.flightOverride.y = fromY + (startY - fromY) * pose.arenaK;
            view.shipOverride = this.flightOverride;
            view.update(sim, 1, dt, this.time, 1);
            this.drawArena(dt, ctx);
        }
        if (pose.done) {
            view.shipOverride = null;
            this.setWarp(0);
            ctx.setShipFlight(0, 0, 0); // park the cube's ship again (not drawn while in the arena)
            this.state = "playing";
            this.devices.enabled = true;
            this.hintT = HINT_TIME;
            this.dispatch(); // wave 1 start events from createSim
            this.publish(true);
        }
    }

    /** Debug: jump straight into the arena, optionally after N seconds of auto-pilot play. */
    private debugSkip(ctx: TakeoverCtx): void {
        const sim = this.sim!;
        const view = this.view!;
        ctx.setShipFlight(0, 0, 0);
        this.setWarp(0);
        this.state = "playing";
        this.devices.enabled = true;
        this.hintT = HINT_TIME;
        this.dispatch();
        const steps = Math.min(60 * 120, Math.round((this.opts.debug?.demoSeconds ?? 0) * 60));
        const inp: SimInput = { moveX: 0, moveY: 0, aimX: 0, aimY: 1, aimAuto: true, fire: true };
        for (let i = 0; i < steps && !sim.over; i++) {
            inp.moveX = Math.cos(i / 70) * 0.8;
            inp.moveY = Math.sin(i / 45) * 0.6 - sim.player.y * 0.05;
            stepSim(sim, inp, DT);
            this.dispatch();
            // Keep the last half second of effects alive for the picture.
            if (steps - i < 30) view.update(sim, 1, DT, this.time, 0);
        }
        if (steps > 0) this.hintT = 0;
        this.publish(true);
    }

    private play(dt: number, ctx: TakeoverCtx): void {
        const sim = this.sim!;
        const view = this.view!;
        // Input.
        const raw = this.devices.raw;
        const rect = this.opts.layer.getBoundingClientRect();
        const hasAim = raw.mouseSeen && view.pointerToArena(this.devices.mouse.x, this.devices.mouse.y, rect, this.aimPoint);
        mapInput(raw, hasAim ? this.aimPoint : null, sim.player, this.input);
        if (this.hintT > 0) {
            this.hintT -= dt;
            if (isActing(raw, this.input) && this.hintT < HINT_TIME - 0.4) this.hintT = 0;
            if (this.hintT <= 0) {
                this.hintT = 0;
                this.publish(true);
            }
        }
        // Fixed steps (slow motion after a boss kill).
        let scale = 1;
        if (this.slowT > 0) {
            this.slowT -= dt;
            scale = SLOWMO_SCALE;
        }
        this.acc += dt * scale;
        let n = 0;
        while (this.acc >= DT && n < MAX_STEPS) {
            stepSim(sim, this.input, DT);
            this.acc -= DT;
            n++;
            this.dispatch();
            if (sim.over) break;
        }
        if (n >= MAX_STEPS) this.acc = 0;
        if (sim.over) {
            this.acc = 0;
            this.devices.enabled = false;
            this.devices.clear();
            this.saveRunBest();
            if (ctx.reducedMotion) this.toOver();
            else {
                this.state = "dying";
                this.t = 0;
                this.publish(true);
            }
        }
        const alpha = sim.over ? 1 : this.acc / DT;
        view.update(sim, alpha, dt * scale, this.time, 0);
        this.drawArena(dt, ctx);
    }

    private toOver(): void {
        const s = this.sim!;
        this.saveRunBest();
        const newBest = s.stats.score > 0 && s.stats.score > this.bestAtStart;
        this.over = {
            score: s.stats.score,
            wave: s.wave.n,
            kills: s.stats.kills,
            time: s.stats.time,
            maxCombo: s.stats.maxCombo,
            best: Math.max(this.bestScore, s.stats.score),
            newBest,
        };
        this.state = "over";
        this.announce = { id: ++this.ids, kind: "over", score: s.stats.score, wave: s.wave.n, newBest };
        this.publish(true);
    }

    private landing(dt: number, ctx: TakeoverCtx): void {
        const sim = this.sim!;
        const view = this.view!;
        this.t += dt;
        const pose = landingPose(this.t, ctx.reducedMotion);
        this.setWarp(pose.warp);
        if (pose.world) {
            ctx.setShipFlight(pose.lift, pose.follow, pose.thrust);
            ctx.renderBackground(dt);
            ctx.renderWorld();
        } else {
            const toY = sim.cfg.hh + 4;
            this.flightOverride.x = this.landFromX;
            this.flightOverride.y = this.landFromY + (toY - this.landFromY) * pose.arenaK;
            view.shipOverride = this.flightOverride;
            view.update(sim, 1, dt, this.time, 1);
            this.drawArena(dt, ctx);
        }
        if (pose.done) this.finish();
    }

    /** Ship parked again: give the canvas back, "away" -> "boarded", tell React. */
    private finish(): void {
        if (this.state === "done") return;
        this.state = "done";
        this.setWarp(0);
        this.ctx?.setShipFlight(0, 0, 0);
        if (this.installed) {
            this.opts.bridge.installTakeover(null);
            this.installed = false;
        }
        this.opts.bridge.shipLanded();
        this.publish(true);
        this.opts.onDone();
    }

    // ── Sim events -> view / HUD ──────────────────────────────────────────

    private dispatch(): void {
        const sim = this.sim!;
        const view = this.view!;
        for (let i = 0; i < sim.eventCount; i++) {
            const e = sim.events[i];
            view.onEvent(e, sim);
            switch (e.type) {
                case "playerHit":
                    this.hits++;
                    break;
                case "waveStart":
                    this.showBanner({ id: ++this.ids, kind: "wave", n: e.value, boss: sim.wave.bossKind }, BANNER_TIME.wave + (e.value === 1 && sim.steps === 0 ? 1.5 : 0));
                    this.announce = { id: ++this.ids, kind: "wave", n: e.value };
                    break;
                case "bossIncoming":
                    this.announce = { id: ++this.ids, kind: "boss", boss: e.kind as BossKind };
                    break;
                case "waveClear":
                    this.showBanner({ id: ++this.ids, kind: "cleared", bonus: e.value, flawless: e.base === 1 }, BANNER_TIME.cleared);
                    break;
                case "pickup":
                    this.showBanner({ id: ++this.ids, kind: "power", power: e.power! }, BANNER_TIME.power);
                    this.announce = { id: ++this.ids, kind: "power", power: e.power! };
                    break;
                case "bossDead":
                    if (!this.ctx?.reducedMotion) this.slowT = SLOWMO_TIME;
                    break;
                default:
                    break;
            }
        }
    }

    private showBanner(b: Banner, time: number): void {
        // A power-up toast never hides a wave banner.
        if (b.kind === "power" && this.banner && this.banner.kind !== "power" && this.bannerT > 0.3) return;
        this.banner = b;
        this.bannerT = time;
    }

    private tickBanner(dt: number): void {
        if (!this.banner || this.state === "paused") return;
        this.bannerT -= dt;
        if (this.bannerT <= 0) this.banner = null;
    }

    dispose(): void {
        if (this.disposed) return;
        // An interrupted run (lost WebGL context, page left) still keeps its best score.
        if (this.state !== "done") this.saveRunBest();
        this.disposed = true;
        if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisibility);
        this.devices.dispose();
        this.setWarp(0);
        if (this.installed) {
            this.opts.bridge.installTakeover(null);
            this.installed = false;
        }
        this.view?.dispose();
        this.view = null;
        this.listeners.clear();
    }
}
