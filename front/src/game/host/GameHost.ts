// The Voyage's controller. Implements EngineTakeover: while installed, the cube world's loop calls
// frame() every frame and the host draws either the cube world (take-off, landing) or the voyage.
// It owns:
//   - the state machine (flow.ts):
//       loading -> takeoff -> intro -> playing <-> paused
//       playing -> destroyed (slow-mo breakup) -> over      playing -> outro (into the gate) -> over
//       over / paused -> retry (quick warp, fresh voyage) -> intro      over / paused -> landing -> done
//   - the fixed step (DT, at most 6 steps per frame) with render interpolation (StepClock);
//   - input (devices + mapInput, or the autopilot), audio (VoyageAudio) and the sim-event dispatch
//     to the view, the audio and the HUD;
//   - a small external store for React (useSyncExternalStore): the snapshot is rebuilt at most every
//     100 ms while flying, and at once on discrete changes (events, state, device, mute).
// Pauses on Escape / P / gamepad Start, the HUD button, window blur and a hidden page.
// Debug (GameDebug, from URL params in pages/Home.tsx): skip the take-off, start in a sector, pre-
// simulate S seconds with the autopilot, fly hands-free, pick the seed, force the quality.
// Hot path (frame while flying): no allocation; the snapshot is the only object built (<= 10 Hz).

import type { EngineTakeover, GameBridge, TakeoverCtx } from "../../world/engine/takeover";
import { VoyageAudio } from "../audio/VoyageAudio";
import { InputDevices } from "../input/devices";
import { mapInput, type InputKind } from "../input/mapInput";
import { autopilot } from "../sim/autopilot";
import { saveBest } from "../sim/best";
import { obstaclePos } from "../sim/collide";
import { DT, MAGNET_TIME, VOYAGE_BUILD_TAG } from "../sim/constants";
import { SECTOR_ORDER, SECTOR_TIMES } from "../sim/sectors";
import { resultOf } from "../sim/score";
import { createSim, resetSim, stepSim, type VoyageSim } from "../sim/sim";
import type { SimEvent, SimInput } from "../sim/types";
import { landingPose, takeoffPose } from "../view/Flight";
import { GameView } from "../view/GameView";
import { StepClock, isFlying, nextState, presimulate, type FlowEvent, type GameState } from "./flow";
import { progressAt, sectorTicks, type Announcement, type HudSnapshot, type ResultView, type SectorBanner, type Toast, type ToastKind } from "./hud";

export type { GameState } from "./flow";
export type { Announcement, HudSnapshot, ResultView, SectorBanner, Toast, ToastKind } from "./hud";

export interface GameHostOptions {
    bridge: GameBridge;
    /** Full-screen element that receives pointer input (touch-action: none). */
    layer: HTMLElement;
    /** Warp overlay (opacity driven per frame). */
    warp: HTMLElement | null;
    /** Debug options (URL params, see pages/Home.tsx). */
    debug?: GameDebug;
    /**
     * Launched from the card view: the cube is never shown, so there is no take-off (straight into
     * the voyage) and the "landing" is a short fade-out instead of the flight back to the deck.
     */
    solo?: boolean;
    onDone(): void;
}

/** Debug entries for screenshots and testing (?launch[=arena]&sector=N&demo=S&autopilot&seed=N&quality=). */
export interface GameDebug {
    /** Skip the take-off (straight into the voyage). */
    skipTakeoff?: boolean;
    /** Start in this sector (1..6). */
    startSector?: number;
    /** Pre-simulate this many seconds with the autopilot (headless browsers deliver few frames). */
    demoSeconds?: number;
    /** Keep flying hands-free. */
    autopilot?: boolean;
    /** Voyage seed (default: the curated one). */
    seed?: number;
    /** Force the game's quality level. */
    quality?: "low" | "high";
}

/** Card-view launch: fade-out instead of the landing flight (s). */
const SOLO_FADE = 0.6;
/** Intro: sector title and hint, flying already (s). */
const INTRO_TIME = 2.2;
/** Controls hint: shown at most this long, at least HINT_MIN once the player steers (s). */
const HINT_TIME = 5;
const HINT_MIN = 1.2;
/** Breakup slow motion: real duration (s) and time scale. */
const BREAKUP_TIME = 1.5;
const BREAKUP_SCALE = 0.35;
/** Outro: the ship flies into the gate's light (s). */
const OUTRO_TIME = 2.5;
/** Retry warp (s): out, reset at the peak, back in. Reduced motion: a quick fade. */
const RETRY_TIME = 0.9;
const RETRY_TIME_REDUCED = 0.3;
const BANNER_TIME = 2.8;
const TOAST_TIME = 1.5;
/** Crystals caught less than this apart (voyage s) build a streak (the chime climbs). */
const STREAK_GAP = 1.1;
const PUBLISH_MS = 100;
/** Pace range, for the engine sound (u/s). */
const PACE_MIN = 22;
const PACE_MAX = 40;

const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
const coarsePointer = (): boolean => {
    try {
        return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    } catch {
        return false;
    }
};

export class GameHost implements EngineTakeover {
    /** Survives minification: scripts/check-bundle.mjs looks for it to locate the game's chunk. */
    readonly buildTag = VOYAGE_BUILD_TAG;
    private state: GameState = "loading";
    private ctx: TakeoverCtx | null = null;
    private sim: VoyageSim | null = null;
    private view: GameView | null = null;
    private readonly devices: InputDevices;
    private readonly audio = new VoyageAudio();
    private readonly input: SimInput = { mode: "none", tx: 0, ty: 0, ax: 0, ay: 0 };
    private readonly layout = { width: 1, height: 1 };
    private readonly clock = new StepClock();
    private readonly debug: GameDebug;
    /** The reduced-motion setting the view was last given. */
    private viewRm = false;
    private readonly hp = { x: 0, y: 0 };
    private ticks: readonly number[] = [];
    /** Real time (s) since launch, and in the current state. */
    private time = 0;
    private phaseT = 0;
    private hintT = 0;
    private retried = false;
    private dirty = true;
    private installed = false;
    private disposed = false;
    private touch: boolean;
    // Run bookkeeping.
    private savedThisRun = false;
    private saved: { newBest: boolean; best: number; bestStars: number } | null = null;
    private shieldsSeen = 0;
    private streak = 0;
    private lastCrystalT = -1e9;
    private hitId = 0;
    // HUD.
    private ids = 0;
    private banner: SectorBanner | null = null;
    private bannerT = 0;
    private toast: Toast | null = null;
    private toastT = 0;
    private announce: Announcement | null = null;
    private result: ResultView | null = null;
    private snapshot: HudSnapshot;
    private version = 1;
    private publishedVersion = 0;
    private lastPublish = 0;
    private readonly listeners = new Set<() => void>();

    private readonly onVisibility = (): void => {
        if (document.visibilityState === "hidden") {
            this.pause();
            this.audio.suspend();
        } else if (this.state !== "paused") this.audio.resume();
    };

    constructor(private readonly opts: GameHostOptions) {
        this.debug = opts.solo ? { ...opts.debug, skipTakeoff: true } : (opts.debug ?? {});
        this.touch = coarsePointer();
        this.devices = new InputDevices(
            opts.layer,
            {
                onPause: () => this.togglePause(),
                onMute: () => this.toggleMute(),
                onFocusLost: () => this.pause(),
                onKind: () => this.bump(),
                onGesture: () => this.audio.unlock(),
            },
            this.touch ? "touch" : "mouse",
        );
        opts.layer.dataset.build = VOYAGE_BUILD_TAG;
        if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibility);
        // The Launch click was a gesture: most browsers let the context start now.
        this.audio.unlock();
        this.snapshot = this.makeSnapshot();
    }

    /** Hand the canvas over to the voyage. Returns false when the cube world is gone. */
    start(): boolean {
        if (this.disposed) return false;
        this.installed = this.opts.bridge.installTakeover(this);
        if (!this.installed) return false;
        this.go("start");
        return true;
    }

    /** The touch ring element (drawn by the HUD, placed by the input devices). */
    set touchRing(el: HTMLElement | null) {
        this.devices.ring = el;
    }

    // ── Store (useSyncExternalStore) ─────────────────────────────────────────────────────────

    readonly subscribe = (fn: () => void): (() => void) => {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    };

    readonly getSnapshot = (): HudSnapshot => this.snapshot;

    /** Something discrete changed: publish at the end of this frame (or now, outside frames). */
    private bump(): void {
        this.version++;
    }

    private makeSnapshot(): HudSnapshot {
        const s = this.sim;
        const kind: InputKind = this.devices.raw.kind;
        const index = s ? s.sector : 0;
        return {
            state: this.state,
            kind,
            touch: this.touch,
            muted: this.audio.muted,
            shields: s ? s.shields : 3,
            maxShields: s ? s.maxShields : 3,
            hitId: this.hitId,
            progress: s ? (s.phase === "complete" ? 1 : progressAt(s.phase === "flying" ? s.s : s.endS, s.voyage.gateS)) : 0,
            index,
            sector: s ? s.voyage.sectors[index].id : SECTOR_ORDER[0],
            ticks: this.ticks,
            crystals: s ? s.crystals : 0,
            crystalsTotal: s ? s.voyage.crystalsTotal : 0,
            score: s ? s.score : 0,
            magnet: s && s.magnet > 0 ? Math.min(1, s.magnet / MAGNET_TIME) : 0,
            banner: this.banner,
            toast: this.toast,
            hint: this.hintT > 0,
            autopilot: !!this.debug.autopilot,
            announce: this.announce,
            result: this.result,
        };
    }

    /** Publish to React: at once when something discrete changed, else at most every 100 ms while flying. */
    private publish(force = false): void {
        const t = now();
        const moving = this.state === "intro" || this.state === "playing" || this.state === "outro" || this.state === "destroyed";
        if (!force && this.version === this.publishedVersion && !(moving && t - this.lastPublish >= PUBLISH_MS)) return;
        this.publishedVersion = this.version;
        this.lastPublish = t;
        this.snapshot = this.makeSnapshot();
        for (const fn of this.listeners) fn();
    }

    private go(ev: FlowEvent): boolean {
        const next = nextState(this.state, ev);
        if (next === this.state) return false;
        this.state = next;
        this.phaseT = 0;
        this.bump();
        return true;
    }

    // ── Commands from the HUD ───────────────────────────────────────────────────────────────

    togglePause(): void {
        if (isFlying(this.state)) this.pause();
        else if (this.state === "paused") this.resume();
    }

    pause(): void {
        if (!isFlying(this.state)) return;
        this.go("pause");
        this.devices.enabled = false;
        this.devices.clear();
        this.audio.suspend();
        this.dirty = true;
        this.publish(true);
    }

    resume(): void {
        if (!this.go("resume")) return;
        this.devices.enabled = true;
        this.devices.clearActed();
        this.clock.reset();
        this.audio.unlock();
        this.audio.resume();
        this.publish(true);
    }

    toggleMute(): void {
        this.audio.unlock();
        this.audio.toggleMute();
        this.bump();
        this.publish(true);
    }

    /** Result screen "Fly again" / pause menu "Restart": a quick warp to a fresh voyage. */
    retry(): void {
        const from = this.state;
        if (!this.go("retry")) return;
        if (from === "paused") this.saveRun();
        this.retried = false;
        this.devices.enabled = false;
        this.devices.clear();
        this.audio.unlock();
        this.audio.resume();
        this.publish(true);
    }

    /** "Return to the cube" (pause menu or result screen): keep the best, fly home. */
    quit(): void {
        const from = this.state;
        if (!this.go("quit")) return;
        if (from === "paused") this.saveRun();
        this.devices.enabled = false;
        this.devices.clear();
        this.audio.resume();
        this.publish(true);
    }

    // ── EngineTakeover ──────────────────────────────────────────────────────────────────────

    resize(w: number, h: number): void {
        this.layout.width = Math.max(1, w);
        this.layout.height = Math.max(1, h);
        this.devices.measure();
        this.view?.resize(w, h);
        this.dirty = true;
    }

    frame(dt: number, ctx: TakeoverCtx): void {
        if (this.disposed) return;
        this.ctx = ctx;
        if (!this.sim || !this.view) this.build(ctx);
        if (this.touch !== ctx.touch) {
            this.touch = ctx.touch;
            this.bump();
        }
        this.time += dt;
        // prefers-reduced-motion can change mid-voyage (the engine follows the media query live).
        if (this.view && ctx.reducedMotion !== this.viewRm) {
            this.viewRm = ctx.reducedMotion;
            this.view.setReducedMotion(ctx.reducedMotion);
        }
        // Slow frames: the engine's governor drops MSAA, then the high pipeline (?quality= pins it).
        if (this.view && !this.debug.quality) this.view.setPerf(ctx.perf.msaa, ctx.perf.low);
        this.devices.poll();
        if (this.debug.skipTakeoff && (this.state === "takeoff" || this.state === "loading")) this.debugSkip(ctx);

        switch (this.state) {
            case "takeoff":
                this.takeoff(dt, ctx);
                break;
            case "intro":
            case "playing":
                this.fly(dt);
                break;
            case "paused":
                if (this.dirty) this.draw(0);
                break;
            case "destroyed":
                this.breakup(dt);
                break;
            case "outro":
                this.outro(dt);
                break;
            case "over":
                this.cruise(dt);
                break;
            case "retry":
                this.retryWarp(dt, ctx);
                break;
            case "landing":
                this.landing(dt, ctx);
                break;
            default:
                break;
        }
        if (this.disposed) return; // onDone may have unmounted us
        this.tickUi(dt);
        const sim = this.sim;
        if (sim) {
            const st = this.state;
            const engine = st === "takeoff" || st === "intro" || st === "playing" || st === "outro" || st === "retry";
            this.audio.setEngine(engine, (sim.speed - PACE_MIN) / (PACE_MAX - PACE_MIN));
        }
        this.publish();
    }

    private build(ctx: TakeoverCtx): void {
        const d = this.debug;
        const sector = d.startSector && d.startSector >= 1 ? Math.min(SECTOR_ORDER.length, Math.floor(d.startSector)) : 1;
        const sim = createSim({ seed: d.seed, startT: SECTOR_TIMES[sector - 1] });
        this.sim = sim;
        this.ticks = sectorTicks(sim.voyage.sectors, sim.voyage.gateS);
        this.viewRm = ctx.reducedMotion;
        this.view = new GameView({
            renderer: ctx.renderer,
            quality: d.quality ?? ctx.quality,
            reducedMotion: ctx.reducedMotion,
            touch: ctx.touch,
            ship: ctx.createShipModel(),
            voyage: sim.voyage,
            track: sim.track,
        });
        const w = ctx.width || this.layout.width;
        const h = ctx.height || this.layout.height;
        this.resize(w, h);
        this.newRun();
    }

    /** Per-run bookkeeping (a fresh sim). */
    private newRun(): void {
        const sim = this.sim!;
        this.savedThisRun = false;
        this.saved = null;
        this.result = null;
        this.shieldsSeen = sim.shields;
        this.streak = 0;
        this.lastCrystalT = -1e9;
        this.clock.reset();
        this.audio.setSector(sim.sector);
        this.bump();
    }

    private setWarp(k: number): void {
        const el = this.opts.warp;
        if (el) el.style.opacity = k <= 0.001 ? "0" : k >= 0.999 ? "1" : k.toFixed(3);
    }

    /** Draw the voyage. dtReal drives the view's effects (slowed during the breakup). */
    private draw(dtReal: number): void {
        const ctx = this.ctx;
        if (!ctx || !this.view || !this.sim) return;
        this.view.render(ctx.renderer, this.sim, this.clock.alpha, this.time, dtReal);
        this.dirty = false;
    }

    /** Run the fixed steps for `dt` of voyage time: player input (or autopilot) while flying. */
    private steps(dt: number, steer: boolean): void {
        const sim = this.sim!;
        const n = this.clock.advance(dt);
        const auto = steer && !!this.debug.autopilot;
        if (steer && !auto) mapInput(this.devices.raw, this.layout, sim.ship, this.input);
        else if (!steer) this.input.mode = "none";
        for (let i = 0; i < n; i++) {
            if (auto) autopilot(sim, this.input);
            stepSim(sim, this.input, DT);
            this.dispatch(false);
        }
    }

    /** Fly in on the autopilot (take-off and retry arrivals): the voyage is moving already. */
    private glide(dt: number): void {
        const sim = this.sim!;
        const n = this.clock.advance(dt);
        for (let i = 0; i < n && sim.phase === "flying"; i++) {
            autopilot(sim, this.input);
            stepSim(sim, this.input, DT);
            this.dispatch(false);
        }
    }

    private takeoff(dt: number, ctx: TakeoverCtx): void {
        // First let the cube finish turning to the game face (at most 0.6 s).
        if (this.phaseT === 0 && ctx.orienting && this.time < 0.6) {
            ctx.setShipFlight(0, 0, 0.2);
            ctx.renderBackground(dt);
            ctx.renderWorld();
            return;
        }
        this.phaseT += dt;
        const pose = takeoffPose(this.phaseT, ctx.reducedMotion);
        this.setWarp(pose.warp);
        if (pose.world) {
            ctx.setShipFlight(pose.lift, pose.follow, pose.thrust);
            ctx.renderBackground(dt);
            ctx.renderWorld();
        } else {
            this.view!.setIntro(pose.voyageK);
            this.glide(dt);
            this.draw(dt);
        }
        if (pose.done) {
            this.setWarp(0);
            ctx.setShipFlight(0, 0, 0); // park the cube's ship again (not drawn during the voyage)
            if (this.go("takeoffDone")) this.enterIntro(true);
        }
    }

    /** Debug: straight into the voyage, optionally after N seconds of autopilot. */
    private debugSkip(ctx: TakeoverCtx): void {
        const sim = this.sim!;
        ctx.setShipFlight(0, 0, 0);
        this.setWarp(0);
        if (!this.go("skip")) return;
        this.view!.setIntro(1);
        const demo = this.debug.demoSeconds ?? 0;
        if (demo > 0) presimulate(sim, demo, this.input, () => this.dispatch(true));
        this.enterIntro(demo <= 0);
        if (demo > 0) {
            // A demo picture: no title card, no hint, the HUD as it would be mid-voyage.
            this.go("introDone");
            this.hintT = 0;
            this.banner = null;
            if (sim.phase === "destroyed") this.go("destroyed");
            else if (sim.phase === "complete") this.go("complete");
        }
        this.publish(true);
    }

    private enterIntro(hint: boolean): void {
        const sim = this.sim!;
        this.devices.enabled = true;
        this.devices.clear();
        this.devices.clearActed();
        this.view!.setIntro(1);
        this.hintT = hint && !this.debug.autopilot ? HINT_TIME : 0;
        this.audio.setSector(sim.sector);
        this.showBanner(sim.sector);
        this.bump();
    }

    private fly(dt: number): void {
        const sim = this.sim!;
        this.phaseT += dt;
        if (this.state === "intro" && this.phaseT >= INTRO_TIME) this.go("introDone");
        if (this.hintT > 0) {
            this.hintT -= dt;
            if (this.devices.acted && HINT_TIME - this.hintT > HINT_MIN) this.hintT = 0;
            if (this.hintT <= 0) {
                this.hintT = 0;
                this.bump();
            }
        }
        this.steps(dt, true);
        if (sim.phase === "destroyed") this.endFlight("destroyed");
        else if (sim.phase === "complete") this.endFlight("complete");
        this.draw(dt);
    }

    private endFlight(ev: "destroyed" | "complete"): void {
        this.go(ev);
        this.hintT = 0;
        this.devices.enabled = false;
        this.devices.clear();
    }

    private breakup(dt: number): void {
        this.phaseT += dt;
        const scaled = dt * BREAKUP_SCALE;
        this.steps(scaled, false);
        this.draw(scaled);
        if (this.phaseT >= BREAKUP_TIME) this.toOver();
    }

    private outro(dt: number): void {
        this.phaseT += dt;
        const k = this.phaseT / OUTRO_TIME;
        this.view!.setOutro(k > 1 ? 1 : k);
        this.steps(dt, false);
        this.draw(dt);
        if (k >= 1) this.toOver();
    }

    /** Result screen: the scene keeps running behind it (slowly after a breakup). */
    private cruise(dt: number): void {
        const scaled = this.sim!.phase === "destroyed" ? dt * BREAKUP_SCALE : dt;
        this.steps(scaled, false);
        this.draw(scaled);
    }

    private toOver(): void {
        const sim = this.sim!;
        this.saveRun();
        const r = resultOf(sim);
        const saved = this.saved;
        const result: ResultView = {
            ...r,
            // Time flown in this run (a ?sector= start skips the beginning).
            time: Math.max(0, r.time - sim.startT),
            best: Math.max(saved?.best ?? 0, r.score),
            bestStars: Math.max(saved?.bestStars ?? 0, r.stars),
            newBest: !!saved?.newBest,
        };
        this.result = result;
        this.go(sim.phase === "complete" ? "outroDone" : "breakupDone");
        this.announce = { id: ++this.ids, kind: "end", result };
        this.audio.end(r.complete);
        this.publish(true);
    }

    private retryWarp(dt: number, ctx: TakeoverCtx): void {
        const sim = this.sim!;
        const view = this.view!;
        this.phaseT += dt;
        const total = ctx.reducedMotion ? RETRY_TIME_REDUCED : RETRY_TIME;
        const half = total / 2;
        if (this.phaseT < half) {
            const k = this.phaseT / half;
            this.setWarp(k);
            view.setLeaving(k);
            this.draw(dt);
            return;
        }
        if (!this.retried) {
            // Peak of the warp: a fresh run of the same voyage (the curated route), from its start
            // (the start of the voyage, or the ?sector= debug start).
            this.retried = true;
            resetSim(sim);
            view.reset();
            view.setLeaving(0);
            view.setOutro(0);
            this.result = null;
            this.announce = null;
            this.newRun();
        }
        const k = Math.min(1, (this.phaseT - half) / half);
        this.setWarp(1 - k);
        view.setIntro(k);
        this.glide(dt);
        this.draw(dt);
        if (k >= 1) {
            this.setWarp(0);
            if (this.go("retryDone")) this.enterIntro(false);
            this.publish(true);
        }
    }

    private landing(dt: number, ctx: TakeoverCtx): void {
        this.phaseT += dt;
        if (this.opts.solo) {
            // No cube to land on: the voyage drifts away into the warp light, then the cards return.
            const k = Math.min(1, this.phaseT / SOLO_FADE);
            this.setWarp(k);
            this.view!.setLeaving(k);
            this.draw(dt);
            if (k >= 1) this.finish();
            return;
        }
        const pose = landingPose(this.phaseT, ctx.reducedMotion);
        this.setWarp(pose.warp);
        if (pose.world) {
            ctx.setShipFlight(pose.lift, pose.follow, pose.thrust);
            ctx.renderBackground(dt);
            ctx.renderWorld();
        } else {
            this.view!.setLeaving(pose.voyageK);
            this.draw(dt);
        }
        if (pose.done) this.finish();
    }

    /** Ship parked again: give the canvas back, "away" -> "boarded", tell React. */
    private finish(): void {
        if (!this.go("landed")) return;
        // Solo (card view): keep the warp light up until React unmounts us, so the hidden cube never flashes.
        if (!this.opts.solo) this.setWarp(0);
        this.ctx?.setShipFlight(0, 0, 0);
        if (this.installed) {
            this.opts.bridge.installTakeover(null);
            this.installed = false;
        }
        this.opts.bridge.shipLanded();
        this.publish(true);
        this.opts.onDone();
    }

    /** Record the run's best once (at the end, or when it is abandoned from the pause menu). */
    private saveRun(): void {
        const sim = this.sim;
        if (!sim || this.savedThisRun) return;
        this.savedThisRun = true;
        const { newBest, best } = saveBest(resultOf(sim));
        this.saved = { newBest, best: best?.score ?? 0, bestStars: best?.stars ?? 0 };
    }

    // ── Sim events -> view / audio / HUD ───────────────────────────────────────────────────

    /** Forward the last step's events. `quiet`: a pre-simulation (no sound, no announcements). */
    private dispatch(quiet: boolean): void {
        const sim = this.sim!;
        const view = this.view!;
        for (let i = 0; i < sim.nEvents; i++) {
            const e = sim.events[i];
            view.onEvent(e, sim);
            this.handle(e, sim, quiet);
        }
    }

    private handle(e: SimEvent, sim: VoyageSim, quiet: boolean): void {
        const max = sim.maxShields;
        switch (e.type) {
            case "sector":
                this.audio.setSector(e.id);
                if (!quiet) this.showBanner(e.id);
                break;
            case "hit":
                this.hitId++;
                this.streak = 0;
                this.shieldsSeen = e.value;
                if (!quiet) {
                    this.audio.hit();
                    this.announce = { id: ++this.ids, kind: "hit", shields: e.value, max };
                }
                this.bump();
                break;
            case "nearMiss": {
                if (quiet) break;
                obstaclePos(sim.voyage.obstacles[e.id], sim.t, this.hp);
                this.audio.nearMiss((this.hp.x - sim.ship.x) / 4);
                break;
            }
            case "pickup":
                if (e.value === 0) {
                    this.streak = sim.t - this.lastCrystalT < STREAK_GAP ? this.streak + 1 : 0;
                    this.lastCrystalT = sim.t;
                    if (!quiet) this.audio.crystal(this.streak);
                } else if (e.value === 1) {
                    const full = this.shieldsSeen >= max;
                    this.shieldsSeen = Math.min(max, this.shieldsSeen + 1);
                    if (!quiet) {
                        this.audio.shield();
                        this.showToast(full ? "shieldFull" : "shield");
                        this.announce = { id: ++this.ids, kind: "shield", full, shields: this.shieldsSeen, max };
                    }
                } else {
                    if (!quiet) {
                        this.audio.magnet();
                        this.showToast("magnet");
                        this.announce = { id: ++this.ids, kind: "magnet" };
                    }
                }
                this.bump();
                break;
            case "magnetEnd":
                this.bump();
                break;
            case "gate":
                if (!quiet) this.audio.gate();
                break;
            case "destroyed":
                if (!quiet) this.audio.destroyed();
                this.saveRun();
                this.bump();
                break;
            case "complete":
                this.saveRun();
                this.bump();
                break;
            default:
                break;
        }
    }

    private showBanner(index: number): void {
        const sim = this.sim!;
        const sector = sim.voyage.sectors[index]?.id ?? SECTOR_ORDER[0];
        this.banner = { id: ++this.ids, index, sector };
        this.bannerT = BANNER_TIME;
        this.announce = { id: ++this.ids, kind: "sector", index, sector };
        this.bump();
    }

    private showToast(kind: ToastKind): void {
        this.toast = { id: ++this.ids, kind };
        this.toastT = TOAST_TIME;
    }

    private tickUi(dt: number): void {
        if (this.state === "paused") return;
        if (this.banner) {
            this.bannerT -= dt;
            if (this.bannerT <= 0) {
                this.banner = null;
                this.bump();
            }
        }
        if (this.toast) {
            this.toastT -= dt;
            if (this.toastT <= 0) {
                this.toast = null;
                this.bump();
            }
        }
    }

    dispose(): void {
        if (this.disposed) return;
        // An interrupted run (lost WebGL context, page left) still keeps its best.
        if (this.state !== "done" && this.state !== "loading" && this.state !== "takeoff") this.saveRun();
        this.disposed = true;
        if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisibility);
        this.devices.dispose();
        this.audio.dispose();
        this.setWarp(0);
        if (this.installed) {
            this.opts.bridge.installTakeover(null);
            this.installed = false;
        }
        this.view?.dispose();
        this.view = null;
        this.sim = null;
        this.listeners.clear();
    }
}
