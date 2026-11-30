// The voyage's renderer (three.js): builds the whole scene once per launch from the Voyage and its
// Track, and draws a full frame of it from the live Sim. Used by the host (host/GameHost.ts).
//
//   sky       Sky: per-sector procedural nebula baked into cubes, cross-faded, also the environment
//             and the colour of the fog (objects emerge out of the nebula, see shaders.ts); Stars:
//             crisp pixel-sized point stars over it
//   hazards   Hazards: instanced asteroids, ice, wreck debris, girders, meteors, far props
//   pickups   Pickups: crystals, shield cells, magnets
//   scenery   Scenery: gas giant, ringed planet, station, arrival gate, beacons, gas clouds
//   set       SetPieces: view-only wonders and wrecks beyond the track (derelict cruiser, satellite,
//             ring segment, containers, stone ring, monolith, jellyfish, crystal asteroids, comet
//             nucleus) and Ferris the Rust crab on his moon; HaskellComet: the erratic Haskell comet
//   ship      ShipRig: the cube's ship model, engine glows, exhaust ribbons, shield bubble
//   effects   Billboards (every additive glow in one draw call), Particles, Shards, Dust, Shake
//   camera    CameraRig (pure): chase camera with lag, roll into the curves, FOV breathing
//   post      Post: HDR + bloom + ACES + vignette + grain on high, direct + overlay on low
//
// FRAME. render() interpolates between the last two fixed sim steps without keeping history: the
// pace is closed form, so the render time tR = t - (1 - alpha) DT gives the exact arc length, and
// the ship's position is extrapolated back along its velocity. It blends the sector palettes, bakes
// the sky if needed, poses the camera and the ship, writes every instanced mesh for the visible
// stretch of the voyage, and draws with post-processing. Every renderer state it changes (render
// target, auto clear, tone mapping and exposure, output colour space, clear colour and alpha) is
// restored before it returns. No allocation per frame.
//
// FLIGHT HOOKS for the host's timelines: setIntro(k) while the ship arrives after take-off, setOutro(k)
// after the gate, setLeaving(k) at the start of the landing, clearFlight() back to normal play;
// setWarp(k) for the warp glow; shipVisible to hide the ship. reset() after Retry.
// dispose() frees everything this view created (the shared ship model is only detached).

import * as THREE from "three";
import { ResourceTracker } from "../../world/render/ResourceTracker";
import type { ShipModel } from "../../world/engine/takeover";
import { DT, SHIP_MAX_SPEED } from "../sim/constants";
import { newFrame, paceS, paceSpeed } from "../sim/track";
import type { Sim, SimEvent, Track, Voyage } from "../sim/types";
import { Billboards } from "./Billboards";
import { CameraRig, newCameraPose, newRigInput, newShipPath, shipPath, type Flight } from "./cameraRig";
import { Dust } from "./Dust";
import { chipGeometry } from "./geometry";
import { Hazards, SHARD_TINT } from "./Hazards";
import { LOOKS, blendLook, newRuntimeLook, newSkyBlend, skyBlend } from "./palette";
import { MAGNET_COLOR, Pickups, SHIELD_COLOR } from "./Pickups";
import { Particles } from "./Particles";
import { Post, newPostParams } from "./Post";
import { Scenery } from "./Scenery";
import { SetPieces } from "./SetPieces";
import { HaskellComet } from "./HaskellComet";
import { Shake, SHAKE } from "./Shake";
import { Shards } from "./Shards";
import { createVoyageUniforms, patchLit } from "./shaders";
import { ShipRig } from "./ShipRig";
import { Sky } from "./Sky";
import { Stars } from "./Stars";

export interface GameViewOptions {
    renderer: THREE.WebGLRenderer;
    quality: "high" | "low";
    reducedMotion: boolean;
    /** Coarse pointer device (no MSAA on the HDR target). */
    touch: boolean;
    /** The cube's ship (ctx.createShipModel()); null draws a fallback dart. */
    ship: ShipModel | null;
    voyage: Voyage;
    track: Track;
}

/** Fog cut-off range from the camera (u): fully opaque before the view distance, even in curves. */
const FOG_CUT0 = 190;
const FOG_CUT1 = 245;
/**
 * Light gains over the palette values: three's lights are physical (diffuse = albedo / pi), so the
 * palette's "sun 2.3" lights a dark rock to a readable grey only once scaled.
 */
const SUN_GAIN = 2.2;
const HEMI_GAIN = 3;
/** Jumps larger than this along the track (u) snap the camera and drop the effects. */
const JUMP = 60;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export class GameView {
    readonly scene = new THREE.Scene();
    readonly camera = new THREE.PerspectiveCamera(62, 1, 0.3, 12000);
    readonly shake = new Shake();
    private readonly tracker = new ResourceTracker();
    private readonly U = createVoyageUniforms();
    private readonly voyage: Voyage;
    private readonly track: Track;
    private readonly sky: Sky;
    private readonly hazards: Hazards;
    private readonly pickups: Pickups;
    private readonly scenery: Scenery;
    private readonly setPieces: SetPieces;
    private readonly comet: HaskellComet;
    private readonly ship: ShipRig;
    private readonly bb: Billboards;
    private readonly particles: Particles;
    private readonly shards: Shards;
    private readonly dust: Dust;
    private readonly stars: Stars;
    private readonly post: Post;
    private readonly sun = new THREE.DirectionalLight(0xffffff, 2);
    private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
    private readonly rig = new CameraRig();
    private readonly pose = newCameraPose();
    private readonly rigIn = newRigInput();
    private readonly path = newShipPath();
    private readonly flight: Flight = { mode: "play", k: 0 };
    private readonly blend = newSkyBlend();
    private readonly look = newRuntimeLook();
    private readonly params = newPostParams();
    private readonly fx = { thrust: 0.7, invuln: 0, magnet: 0, reducedMotion: false };
    private reducedMotion: boolean;
    /** The quality the view was built with; the governor can only lower it (setPerf). */
    private readonly baseQuality: "high" | "low";
    /** Shaders compiled ahead of time: for the starting pipeline, and for the low one. */
    private warmed = false;
    private warmedLow = false;
    private wantWarmLow = false;
    private aspect = 1;
    private lastS = NaN;
    private warp = 0;
    private hitK = 0;
    private flashK = 0;
    private disposed = false;
    // Nebula lightning.
    private boltT = 0;
    private boltNext = 2;
    private boltK = 0;
    private readonly boltDir = new THREE.Vector3(0, 0, -1);
    // Camera motion (for the dust streaks and effect bursts).
    private readonly camPrev = new THREE.Vector3();
    private readonly camVel = new THREE.Vector3();
    private camValid = false;
    // Scratch.
    private readonly v = new THREE.Vector3();
    private readonly w = new THREE.Vector3();
    private readonly clear = new THREE.Color();
    private readonly tmpFrame = newFrame();
    private seed = 0x2545f491;
    private readonly rand = (): number => {
        this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
        return this.seed / 4294967296;
    };

    constructor(opts: GameViewOptions) {
        const T = this.tracker;
        const U = this.U;
        this.voyage = opts.voyage;
        this.track = opts.track;
        this.reducedMotion = opts.reducedMotion;
        this.baseQuality = opts.quality;
        const high = opts.quality === "high";

        this.sky = new Sky(T, U, opts.quality, opts.voyage.seed);
        this.hazards = new Hazards(T, U, { quality: opts.quality, voyage: opts.voyage, track: opts.track });
        this.pickups = new Pickups(T, U, opts.voyage, opts.track);
        this.scenery = new Scenery(T, U, opts.voyage, opts.track, opts.quality);
        this.setPieces = new SetPieces(T, U, opts.voyage, opts.track, opts.quality);
        this.comet = new HaskellComet(T, U, opts.track, opts.quality);
        this.ship = new ShipRig(T, U, opts.ship);
        this.bb = new Billboards(high ? 1600 : 920, U, T);
        this.particles = new Particles(high ? 700 : 360);
        const chipMat = T.track(
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3, envMapIntensity: 1, flatShading: true }), U, { key: "chip", rim: 1 }),
        );
        this.shards = new Shards(high ? 140 : 70, T.track(chipGeometry(opts.voyage.seed)), chipMat);
        this.dust = new Dust(high ? 650 : 320, T, opts.voyage.seed);
        this.stars = new Stars(T, U, high ? 2600 : 1600, opts.voyage.seed);
        this.post = new Post(T, opts.quality, opts.touch);

        this.scene.add(this.sky.dome, this.stars.mesh, this.scenery.group, this.setPieces.group, this.comet.group, this.hazards.group, this.pickups.group, this.shards.mesh, this.ship.root, this.ship.exhaust, this.bb.mesh, this.dust.mesh);
        this.scene.add(this.sun, this.hemi);
        this.scene.name = "voyage";
        this.particles.density = this.reducedMotion ? 0.6 : 1;
        // Warm up the camera aspect from the renderer.
        const size = opts.renderer.getSize(new THREE.Vector2());
        this.resize(size.x, size.y);
    }

    // ── Host API ─────────────────────────────────────────────────────────────────────────────────

    setQuality(q: "high" | "low"): void {
        this.post.setQuality(q);
    }

    /**
     * Follow the frame-rate governor (TakeoverCtx.perf): drop MSAA, then switch to the low pipeline.
     * Never raises the quality above the one the view was built with. Cheap when nothing changes.
     */
    /** The high pipeline (HDR target, bloom) is in use. */
    get highPipeline(): boolean {
        return this.post.isHigh;
    }

    setPerf(msaa: boolean, low: boolean): void {
        this.post.setMsaa(msaa);
        const q = low ? "low" : this.baseQuality;
        if (q === "low" && this.post.isHigh) this.post.setQuality("low");
        // The first step down (MSAA off) warns that "low" may follow: compile its shaders early.
        if (!msaa && this.post.isHigh && !this.warmedLow) this.wantWarmLow = true;
    }

    /**
     * Compile every shader the voyage can need, hidden objects included (three's compile walks every
     * mesh; set pieces, the comet and the gate appear later), so nothing stalls when it first shows
     * up. `toScreen` compiles the variants drawn straight to the screen (the low pipeline); otherwise
     * those for this frame's target. Programs are created synchronously; compileAsync lets the
     * driver finish linking in parallel (KHR_parallel_shader_compile) instead of blocking a frame.
     */
    private precompile(renderer: THREE.WebGLRenderer, toScreen: boolean, exposure: number): void {
        if (typeof renderer.compile !== "function") return; // test stubs
        const prevTarget = renderer.getRenderTarget();
        const prevTone = renderer.toneMapping;
        const prevExposure = renderer.toneMappingExposure;
        const prevSpace = renderer.outputColorSpace;
        try {
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = exposure;
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            renderer.setRenderTarget(toScreen ? prevTarget : this.post.sceneTarget(renderer) ?? prevTarget);
            // Without the parallel-compile extension compileAsync only adds a warning: plain compile.
            if (renderer.extensions?.has("KHR_parallel_shader_compile")) void renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
            else renderer.compile(this.scene, this.camera);
        } finally {
            renderer.setRenderTarget(prevTarget);
            renderer.toneMapping = prevTone;
            renderer.toneMappingExposure = prevExposure;
            renderer.outputColorSpace = prevSpace;
        }
    }

    setReducedMotion(rm: boolean): void {
        this.reducedMotion = rm;
        this.particles.density = rm ? 0.6 : 1;
    }

    /** Take-off arrival: k 0 -> 1, the ship swoops into place (reduced motion: no swoop). */
    setIntro(k: number): void {
        this.flight.mode = "intro";
        this.flight.k = clamp01(k);
    }

    /** After the gate: k 0 -> 1 over the outro, the ship rushes into the gate's light. */
    setOutro(k: number): void {
        this.flight.mode = "outro";
        this.flight.k = clamp01(k);
    }

    /** Start of the landing: k 0 -> 1, the ship pulls up and away out of the top of the screen. */
    setLeaving(k: number): void {
        this.flight.mode = "leaving";
        this.flight.k = clamp01(k);
    }

    /** Back to normal play (the ship follows the sim exactly). */
    clearFlight(): void {
        this.flight.mode = "play";
        this.flight.k = 0;
    }

    /** Warp glow and streaks 0..1 (take-off / landing / Retry transitions). */
    setWarp(k: number): void {
        this.warp = clamp01(k);
    }

    get shipVisible(): boolean {
        return this.ship.visible;
    }

    set shipVisible(v: boolean) {
        this.ship.visible = v;
    }

    /** Drop every transient effect and snap the camera (Retry, a new start). */
    reset(): void {
        this.particles.clear();
        this.shards.clear();
        this.ship.reset();
        this.rig.reset();
        this.hazards.reset();
        this.pickups.reset();
        this.scenery.reset();
        this.setPieces.reset();
        this.shake.trauma = 0;
        this.hitK = 0;
        this.flashK = 0;
        this.boltK = 0;
        this.camValid = false;
        this.lastS = NaN;
        this.clearFlight();
    }

    /** Alias of reset() (the old view's name). */
    clearEffects(): void {
        this.reset();
    }

    resize(w: number, h: number): void {
        this.aspect = Math.max(1, w) / Math.max(1, h);
        this.camera.aspect = this.aspect;
        this.camera.updateProjectionMatrix();
        this.setPieces.setAspect(this.aspect);
    }

    /** React to one sim event (call for each of sim.events[0 .. nEvents) after every step). */
    onEvent(e: SimEvent, sim: Sim): void {
        if (this.disposed) return;
        const P = this.particles;
        const R = this.rand;
        const rm = this.reducedMotion;
        // Base velocity: effects near the ship keep up with it a little.
        const f = this.track.frameAt(sim.s, this.tmpFrame);
        const sp = sim.speed;
        switch (e.type) {
            case "hit": {
                const o = this.voyage.obstacles[e.id];
                if (!o) break;
                const p = this.hazards.obstacleWorld(o, sim.t, this.v);
                const tint = SHARD_TINT[o.kind];
                this.shards.spawn(p.x, p.y, p.z, f.tx * sp * 0.45, f.ty * sp * 0.45, f.tz * sp * 0.45, Math.round(10 + o.r * 5), o.r, tint[0], tint[1], tint[2], 6 + o.r * 2, R);
                P.burst(p.x, p.y, p.z, f.tx * sp * 0.5, f.ty * sp * 0.5, f.tz * sp * 0.5, 34, 3, 1.4, 0.45, 11, 0.55, 0.09, 0.05, R);
                P.burst(p.x, p.y, p.z, f.tx * sp * 0.6, f.ty * sp * 0.6, f.tz * sp * 0.6, 10, 2.5, 2.5, 2.5, 5, 0.3, 0.2, 0, R);
                this.shake.add(SHAKE.hit);
                this.hitK = 1;
                this.ship.flash(2.2, 0.3, 0.15);
                if (!rm) this.rig.kick += 4;
                break;
            }
            case "nearMiss": {
                const o = this.voyage.obstacles[e.id];
                if (!o) break;
                const p = this.hazards.obstacleWorld(o, sim.t, this.v);
                P.burst(p.x, p.y, p.z, 0, 0, 0, 8, 1.6, 1.6, 1.8, 3, 0.35, 0.06, 0.06, R);
                this.shake.add(SHAKE.nearMiss);
                if (!rm) this.rig.kick += 1.2;
                break;
            }
            case "pickup": {
                const p = this.pickups.pickupWorld(sim, e.id, this.v);
                const bx = f.tx * sp * 0.85;
                const by = f.ty * sp * 0.85;
                const bz = f.tz * sp * 0.85;
                if (e.value === 0) {
                    const c = this.look.crystal;
                    P.burst(p.x, p.y, p.z, bx, by, bz, 12, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 4.5, 0.4, 0.07, 0.04, R);
                } else {
                    const c = e.value === 1 ? SHIELD_COLOR : MAGNET_COLOR;
                    P.burst(p.x, p.y, p.z, bx, by, bz, 36, c[0], c[1], c[2], 7, 0.7, 0.1, 0.04, R);
                    this.ship.flash(c[0], c[1], c[2]);
                }
                break;
            }
            case "gate": {
                const g = this.scenery.gateWorld(this.v);
                this.flashK = rm ? 0.5 : 1;
                this.scenery.gateFlash = 1;
                P.burst(g.x, g.y, g.z, f.tx * sp, f.ty * sp, f.tz * sp, 70, 1.2, 2.2, 2.6, 16, 0.9, 0.12, 0.05, R);
                this.shake.add(SHAKE.gate);
                break;
            }
            case "destroyed": {
                const p = this.ship.position(this.v);
                P.burst(p.x, p.y, p.z, f.tx * sp * 0.5, f.ty * sp * 0.5, f.tz * sp * 0.5, 80, 3, 1.5, 0.5, 14, 1.1, 0.14, 0.05, R);
                P.burst(p.x, p.y, p.z, f.tx * sp * 0.5, f.ty * sp * 0.5, f.tz * sp * 0.5, 30, 2.5, 2.8, 3.2, 8, 0.6, 0.3, 0, R);
                this.shards.spawn(p.x, p.y, p.z, f.tx * sp * 0.5, f.ty * sp * 0.5, f.tz * sp * 0.5, 28, 1.2, 6, 6, 6.3, 9, R);
                this.ship.alive = false;
                this.flashK = rm ? 0.3 : 0.7;
                this.shake.add(SHAKE.destroyed);
                break;
            }
            default:
                break;
        }
    }

    // ── Frame ────────────────────────────────────────────────────────────────────────────────────

    /**
     * Draw the full voyage frame (own sky, scene and post) for the sim state, `alpha` of the way from
     * the previous fixed step to the current one. `time` (s) drives idle animations, `dtReal` (s) the
     * effects and smoothing (pass 0 while paused to freeze them).
     */
    render(renderer: THREE.WebGLRenderer, sim: Sim, alpha: number, time: number, dtReal: number): void {
        if (this.disposed) return;
        const dt = dtReal > 0 ? Math.min(dtReal, 0.1) : 0;
        const rm = this.reducedMotion;
        const U = this.U;

        // Interpolated sim state.
        const back = (1 - clamp01(Number.isFinite(alpha) ? alpha : 1)) * DT;
        const tR = sim.t - back;
        const sR = paceS(tR);
        const ship = sim.ship;
        const sx = ship.x - ship.vx * back;
        const sy = ship.y - ship.vy * back;
        if (!(Math.abs(sR - this.lastS) < JUMP)) this.snap();
        this.lastS = sR;

        // Palette for this stretch of the voyage.
        const blend = skyBlend(this.voyage.sectors, sR, this.blend);
        const look = blendLook(LOOKS[blend.a].run, LOOKS[blend.b].run, blend.k, this.look);
        this.updateLightning(dt, look.flashes, rm);
        this.hitK = Math.max(0, this.hitK - dt * 1.8);
        this.flashK = Math.max(0, this.flashK - dt * (rm ? 1.2 : 1.6));

        U.uTime.value = time % 10000;
        U.uFog.value.set(look.fogDensity, FOG_CUT0, FOG_CUT1, this.sky.hazeLod);
        U.uFogTint.value.fromArray(look.fogTint);
        U.uRim.value.fromArray(look.rim);
        U.uFleck.value.fromArray(look.fleck);
        U.uRockTint.value.fromArray(look.rockTint);
        U.uSunDir.value.fromArray(look.sunDir);
        U.uSunLight.value.fromArray(look.sunLight);
        const bolt = this.boltK;
        U.uFlash.value.set(1, 0.55, 0.9).multiplyScalar(0.22 * bolt * look.flashes);
        U.uFlashDir.value.copy(this.boltDir);
        this.sun.position.fromArray(look.sunDir);
        this.sun.color.setRGB(look.sunLight[0], look.sunLight[1], look.sunLight[2]);
        this.sun.intensity = SUN_GAIN;
        this.hemi.color.setRGB(look.hemiSky[0] * (1 + 2 * bolt), look.hemiSky[1] * (1 + 1.2 * bolt), look.hemiSky[2] * (1 + 2 * bolt));
        this.hemi.groundColor.setRGB(look.hemiGround[0], look.hemiGround[1], look.hemiGround[2]);
        this.hemi.intensity = HEMI_GAIN;

        // Sky bakes (render target restored inside) and the environment; the point stars.
        this.scene.environment = this.sky.update(renderer, blend);
        const starsA = LOOKS[blend.a].sky.stars;
        this.stars.update(renderer.getPixelRatio(), 0.85 * (starsA + (LOOKS[blend.b].sky.stars - starsA) * blend.k));

        // Camera.
        const ri = this.rigIn;
        ri.s = sR;
        ri.speed = paceSpeed(tR);
        ri.x = sx;
        ri.y = sy;
        ri.bank = ship.bank;
        const pose = this.rig.update(this.track, ri, this.flight, this.aspect, dt, rm, this.pose);
        this.shake.update(dt, rm);
        const cam = this.camera;
        cam.position.set(pose.px + this.shake.x, pose.py + this.shake.y, pose.pz + this.shake.z);
        cam.up.set(pose.ux, pose.uy, pose.uz);
        cam.lookAt(pose.tx, pose.ty, pose.tz);
        if (Math.abs(cam.fov - pose.fov) > 1e-3) {
            cam.fov = pose.fov;
            cam.updateProjectionMatrix();
        }
        cam.updateMatrixWorld();
        if (dt > 0) {
            if (this.camValid) {
                this.w.copy(cam.position).sub(this.camPrev).divideScalar(dt);
                this.camVel.lerp(this.w, 1 - Math.exp(-12 * dt));
            } else {
                const f = this.track.frameAt(sR, this.tmpFrame);
                this.camVel.set(f.tx * ri.speed, f.ty * ri.speed, f.tz * ri.speed);
                this.camValid = true;
            }
            this.camPrev.copy(cam.position);
        }

        // Ship.
        const path = shipPath(sR, sx, sy, ship.vx, ship.bank, ship.pitch, SHIP_MAX_SPEED, this.flight, rm, this.path);
        this.ship.pose(this.track, path);
        const fx = this.fx;
        fx.thrust = this.flight.mode === "play" ? 0.6 + 0.4 * clamp01((ri.speed - 22) / 18) : 1;
        fx.invuln = sim.phase === "flying" ? sim.invuln : 0;
        fx.magnet = sim.magnet;
        fx.reducedMotion = rm;

        // Content of the visible stretch.
        const bb = this.bb;
        bb.begin();
        // The comet first: no far rock may drift over its logo (Hazards.clearZone).
        this.comet.update(tR, time, cam, rm, bb);
        const hz = this.hazards.clearZone;
        if (this.comet.active) hz.set(this.comet.head.x, this.comet.head.y, this.comet.head.z, HaskellComet.CLEAR_R);
        else hz.w = 0;
        this.hazards.update(sim, tR, sR, time, bb, cam.position);
        this.pickups.update(sim, sR, time, look.crystal, rm, bb);
        this.scenery.update(sR, dt, time, rm, bb);
        this.scenery.updateClouds(sR, bb);
        this.setPieces.update(sR, tR, time, rm, bb);
        this.ship.update(dt, fx, cam, bb);
        this.particles.update(dt);
        this.particles.write(bb, this.camVel.x, this.camVel.y, this.camVel.z);
        this.shards.update(dt);
        bb.end();
        const streak = rm ? 0 : 0.035 * (1 + 5 * this.warp);
        this.dust.update(cam.position, this.camVel, streak, look.dust[0], look.dust[1], look.dust[2]);

        // Post parameters.
        const p = this.params;
        p.bloom = look.bloom;
        p.bloomThreshold = look.bloomThreshold;
        p.vignette = look.vignette;
        p.grain = 0.016;
        p.hit = this.hitK * this.hitK;
        p.flash = this.flashK * this.flashK;
        p.warp = this.warp;
        p.time = time;

        // Shader warm-up (needs this frame's environment map: it is part of every lit shader).
        if (!this.warmed) {
            this.warmed = true;
            this.precompile(renderer, !this.post.isHigh, look.exposure);
            if (!this.post.isHigh) this.warmedLow = true;
        } else if (this.wantWarmLow && !this.warmedLow) {
            this.warmedLow = true;
            this.precompile(renderer, true, look.exposure);
        }

        // Draw, restoring every renderer state we touch.
        const prevTarget = renderer.getRenderTarget();
        const prevFace = renderer.getActiveCubeFace();
        const prevMip = renderer.getActiveMipmapLevel();
        const prevAutoClear = renderer.autoClear;
        const prevTone = renderer.toneMapping;
        const prevExposure = renderer.toneMappingExposure;
        const prevSpace = renderer.outputColorSpace;
        renderer.getClearColor(this.clear);
        const prevAlpha = renderer.getClearAlpha();
        try {
            renderer.autoClear = false;
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = look.exposure;
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            renderer.setClearColor(0x000000, 1);
            this.post.render(renderer, this.scene, cam, p, prevTarget);
        } finally {
            renderer.setRenderTarget(prevTarget, prevFace, prevMip);
            renderer.autoClear = prevAutoClear;
            renderer.toneMapping = prevTone;
            renderer.toneMappingExposure = prevExposure;
            renderer.outputColorSpace = prevSpace;
            renderer.setClearColor(this.clear, prevAlpha);
        }
    }

    /** A jump along the track (start, Retry, debug sector): no lag, no stale effects. */
    private snap(): void {
        this.rig.reset();
        this.ship.reset();
        this.particles.clear();
        this.shards.clear();
        this.camValid = false;
    }

    /** Nebula lightning: a double flicker every few seconds (reduced motion: one soft glow). */
    private updateLightning(dt: number, amount: number, rm: boolean): void {
        if (amount < 0.02) {
            this.boltK = Math.max(0, this.boltK - dt * 3);
            return;
        }
        this.boltT += dt;
        if (this.boltT >= this.boltNext) {
            this.boltT = 0;
            this.boltNext = 2.5 + this.rand() * 4.5;
            // Somewhere ahead and to a side, in world space (the track always heads roughly -z).
            this.boltDir.set(this.rand() * 2 - 1, this.rand() * 1.2 - 0.3, -0.6 - this.rand()).normalize();
        }
        const t = this.boltT;
        let k: number;
        if (rm) k = 0.35 * Math.max(0, 1 - Math.abs(t - 0.4) / 0.4);
        else k = Math.max(0, 1 - t / 0.09) + 0.8 * Math.max(0, 1 - Math.abs(t - 0.22) / 0.07) + 0.35 * Math.max(0, 1 - Math.abs(t - 0.34) / 0.12);
        this.boltK = k * amount;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.ship.detach();
        this.scene.environment = null;
        this.sky.dispose();
        this.post.dispose();
        this.scene.clear();
        this.tracker.dispose();
    }
}
