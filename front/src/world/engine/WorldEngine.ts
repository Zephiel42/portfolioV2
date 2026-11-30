// Composition root of the cube world: renderer, background, big cube group with all world
// views, PhysicsWorld (fixed step + interpolation), input (gestures, trackball, picking),
// auto-orient, keyboard, pause / visibility handling and disposal, and the spaceship boarding on the
// game face (shipState.ts drives it; render/ShipView.ts draws it).
// Only src/world/react/WorldCanvas.tsx imports this module.
//
// SPACE GAME ("Voyage", src/game/, lazy): the game plugs in through setTakeover() (see takeover.ts).
// - launchShip(): "boarded" -> "away" (emits {type:"ship", phase:"away"}) and turns the cube to the game
//   face. From then on the cube world takes no input and the little cube stays hidden aboard.
// - setTakeover(t): while installed, step() only finishes the face rotation, animates the ship's glow
//   and calls t.frame(dt, ctx) at full rate; the takeover renders the take-off / landing through
//   ctx.renderWorld() + ctx.setShipFlight(), then its own voyage scene with its own sky.
// - shipLanded(): the ship is back on its deck: "away" -> "boarded" (Launch / Exit again).

import * as THREE from "three";
import { translations, type Lang } from "../../i18n/translations";
import type { BackgroundLayer } from "../background/BackgroundLayer";
import { Starfield } from "../background/Starfield";
import { FACE_FRAMES, FACE_IDS, TARGET_QUATS, faceToLocal, localToFace, type FaceId } from "../layout/faceFrames";
import {
    FACE_LAYOUT,
    SHIP_BOARD_ID,
    START,
    WORLD_LAYOUT,
    padById,
    triggerPads,
    type ActionPadLayout,
    type FaceLayout,
    type PadLayout,
    type WorldLayout,
} from "../layout/worldLayout";
import { H, HALF_S } from "../physics/constants";
import { PhysicsWorld, type PhysicsEvent, type PhysicsSnapshot } from "../physics/PhysicsWorld";
import type { Vec3 } from "../physics/vec3";
import { initialGestureState, reduceGesture, type GestureAction, type GestureState, type PointerKind } from "../input/gestures";
import { rayToLocal, resolveClick, traceRay, type ClickTarget, type Quat } from "../input/picking";
import { Trackball, applyRotationVector } from "../input/trackball";
import { BigCubeView } from "../render/BigCubeView";
import { createRenderer, type RendererHandle } from "../render/createRenderer";
import { LittleCubeView } from "../render/LittleCubeView";
import { labelBoostFor, PadsView, type PadLabelResolver } from "../render/PadsView";
import { PreviewView } from "../render/PreviewView";
import { ResourceTracker } from "../render/ResourceTracker";
import { FaceArtView } from "../render/FaceArtView";
import { PropsView } from "../render/PropsView";
import { ShipView } from "../render/ShipView";
import { initialShipState, reduceShip, shipAnimating, shipHoldsCube, shipVisuals, type ShipInput, type ShipPhase, type ShipState } from "./shipState";
import { Emitter, type WorldEvent, type WorldEventOf, type WorldEventType } from "./events";
import type { EngineTakeover, ShipModel, TakeoverCtx } from "./takeover";

export interface WorldEngineOptions {
    lang: Lang;
    /** Defaults to the prefers-reduced-motion media query (and follows its changes). */
    reducedMotion?: boolean;
    /** Physics debug overlay. Defaults to `?debug=physics` in the URL. */
    debug?: boolean;
    /** Accessible name of the canvas (role="application"). */
    ariaLabel?: string;
    layout?: WorldLayout;
    start?: { face: FaceId; u: number; v: number };
}

/** Camera field of view (deg) and the radius that must fit in view. */
const FOV = 40;
const FIT_RADIUS = H * 1.62 + 0.4;
const ZOOM_MIN = 0.55;
const ZOOM_MAX = 1.5;
/** Three-quarter view: yaw then pitch applied after turning a face to the camera. */
const VIEW_TILT = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.52)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.38));
/** World direction a viewed face's normal should point to (towards the camera, tilted). */
const VIEW_DIR = new THREE.Vector3(0, 0, 1).applyQuaternion(VIEW_TILT);
const ORIENT_FALL = 0.6;
const ORIENT_AFTER_LAND = 0.15;
const KEY_STEP = THREE.MathUtils.degToRad(15);
const HOVER_INTERVAL = 90;
const REDUCED_ALPHA = 0.75;

const reducedMotionQuery = (): MediaQueryList | null =>
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

const qArr = (q: THREE.Quaternion): Quat => [q.x, q.y, q.z, q.w];

/** Orientation that shows `face` in three-quarter view (canonical roll). */
export function faceViewQuat(face: FaceId, out = new THREE.Quaternion()): THREE.Quaternion {
    const t = TARGET_QUATS[face];
    return out.set(t[0], t[1], t[2], t[3]).premultiply(VIEW_TILT);
}

interface OrientAnim {
    from: THREE.Quaternion;
    to: THREE.Quaternion;
    elapsed: number;
    duration: number;
    face: FaceId | null;
}

export class WorldEngine {
    readonly canvas: HTMLCanvasElement;
    private readonly events = new Emitter();
    private readonly container: HTMLElement;
    private readonly rh: RendererHandle;
    private readonly tracker = new ResourceTracker();
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    private readonly cubeGroup = new THREE.Group();
    private readonly bg: BackgroundLayer;
    private readonly physics: PhysicsWorld;
    private readonly layout: WorldLayout;
    private readonly bigCube: BigCubeView;
    private readonly pads: PadsView;
    private readonly props: PropsView;
    private readonly faceArt: FaceArtView;
    private readonly little: LittleCubeView;
    private readonly preview: PreviewView;
    private readonly trackball: Trackball;
    private readonly sun: THREE.DirectionalLight;
    private readonly debugView: DebugOverlay | null;
    private snap: PhysicsSnapshot;
    /** Spaceship on the game face (null for layouts without one). */
    private readonly ship: ShipView | null;
    /** Its boarding pad and collider index (for the click redirect). */
    private readonly boardPad: ActionPadLayout | null;
    private readonly shipCollider: number;
    private shipState: ShipState = initialShipState;
    /** Little cube centroid when boarding started (cube-local): where it slides from / comes back to. */
    private readonly boardFrom = new THREE.Vector3();

    private raf = 0;
    private running = false;
    private disposed = false;
    private paused = false;
    private hidden = false;
    private lastNow = 0;
    private time = 0;
    private frame = 0;
    private readied = false;
    private dirty = true;
    private reducedMotion: boolean;
    private readonly rmQuery = reducedMotionQuery();
    private gesture: GestureState = initialGestureState;
    private pressDuringSpin = false;
    private orient: OrientAnim | null = null;
    private viewFace: FaceId | null = null;
    private zoom = 1;
    private zoomTarget = 1;
    private pinchBase = 1;
    private fitDistance = 30;
    private width = 1;
    private height = 1;
    private readonly pointerNdc = { x: 0, y: 0 };
    private hoverAt = 0;
    private hoverPos: { x: number; y: number } | null = null;
    private hoverPending = false;
    private lastHoverTarget: Vec3 | null = null;
    private lastFrameMs = 0;
    private readonly touch: boolean;
    /** Space game in control of the loop and the canvas (null in the cube world). */
    private takeover: EngineTakeover | null = null;
    private readonly takeoverCtx: TakeoverCtx;

    private readonly raycaster = new THREE.Raycaster();
    private readonly tmpV = new THREE.Vector3();
    private readonly tmpQ = new THREE.Quaternion();
    private readonly ro: ResizeObserver | null;
    private readonly cleanups: (() => void)[] = [];

    constructor(container: HTMLElement, opts: WorldEngineOptions) {
        this.container = container;
        this.layout = opts.layout ?? WORLD_LAYOUT;
        this.reducedMotion = opts.reducedMotion ?? !!this.rmQuery?.matches;
        const debug =
            opts.debug ?? (typeof location !== "undefined" && new URLSearchParams(location.search).get("debug") === "physics");

        const canvas = document.createElement("canvas");
        canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:none;-webkit-tap-highlight-color:transparent;";
        canvas.tabIndex = 0;
        canvas.setAttribute("role", "application");
        canvas.setAttribute("aria-label", opts.ariaLabel ?? translations[opts.lang].ui.worldLabel);
        this.canvas = canvas;
        container.appendChild(canvas);

        const touch = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
        this.touch = touch;
        try {
            const perfLog = typeof location !== "undefined" && new URLSearchParams(location.search).get("debug") === "perf";
            this.rh = createRenderer(canvas, { touch, log: perfLog });
        } catch (err) {
            canvas.remove();
            throw err;
        }
        const high = this.rh.quality === "high";

        // Background.
        this.bg = new Starfield();
        this.bg.init(this.rh.renderer, { quality: this.rh.quality, reducedMotion: this.reducedMotion });

        // Lights (world-fixed; the cube rotates under them).
        this.scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x1c1236, 1.15));
        this.sun = new THREE.DirectionalLight(0xffffff, 1.7);
        this.sun.position.set(6, 10, 9);
        if (high) {
            this.sun.castShadow = true;
            this.sun.shadow.mapSize.set(1024, 1024);
            const c = this.sun.shadow.camera;
            c.left = c.bottom = -2.2;
            c.right = c.top = 2.2;
            c.near = 0.5;
            c.far = 40;
            this.sun.shadow.bias = -0.0006;
            this.sun.shadow.normalBias = 0.02;
        }
        this.scene.add(this.sun, this.sun.target);
        this.scene.add(this.cubeGroup);

        // Physics.
        const start = opts.start ?? START;
        // Action pads (the spaceship's boarding pad) are dwell triggers like content pads.
        const triggers = triggerPads(this.layout);
        this.physics = new PhysicsWorld({ shapes: this.layout.shapes, pads: triggers }, {
            start,
            body: this.reducedMotion ? { alpha: REDUCED_ALPHA } : undefined,
        });
        this.snap = this.physics.snapshot();

        // Views.
        this.bigCube = new BigCubeView(this.tracker, { receiveShadow: high });
        this.bigCube.setActiveFace(start.face);
        this.props = new PropsView(this.layout.shapes, this.tracker, { shadows: high });
        this.faceArt = new FaceArtView(faceLayouts(this.layout), this.tracker, opts.lang, {
            anisotropy: Math.min(8, this.rh.renderer.capabilities.getMaxAnisotropy()),
        });
        this.pads = new PadsView(triggers, this.tracker, labelResolver(opts.lang));
        this.little = new LittleCubeView(this.tracker, this.physics.colliders, { castShadow: high, blob: !high });
        this.preview = new PreviewView(this.tracker);
        this.cubeGroup.add(this.bigCube.group, this.faceArt.group, this.props.group, this.pads.group, this.little.group, this.preview.group);
        this.tracker.track(this.bigCube.group);
        this.tracker.track(this.faceArt.group);
        this.tracker.track(this.props.group);
        this.tracker.track(this.little.group);
        this.tracker.track(this.preview.group);
        this.shipCollider = this.layout.shapes.findIndex((s) => s.prop === "spaceship");
        this.boardPad = (this.layout.actions ?? []).find((a) => a.action === "board") ?? null;
        this.ship = this.shipCollider >= 0 ? new ShipView(this.layout.shapes[this.shipCollider], this.tracker, { shadows: high }) : null;
        if (this.ship) {
            this.cubeGroup.add(this.ship.root);
            this.tracker.track(this.ship.root);
        }
        this.debugView = debug ? new DebugOverlay(this.tracker) : null;
        if (this.debugView) this.cubeGroup.add(this.debugView.group);

        // Initial view: the start face, or ?view=<face> (handy for links and screenshots).
        const viewParam = typeof location !== "undefined" ? new URLSearchParams(location.search).get("view") : null;
        const initialView = FACE_IDS.find((f) => f === viewParam) ?? start.face;
        faceViewQuat(initialView, this.cubeGroup.quaternion);
        this.trackball = new Trackball(this.cubeGroup.quaternion, 0.005, !this.reducedMotion);

        // Size.
        this.resize();
        this.ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.resize()) : null;
        this.ro?.observe(container);
        if (!this.ro) this.listen(window, "resize", () => this.resize());

        this.bindInput();
        this.listen(document, "visibilitychange", () => {
            this.hidden = document.visibilityState === "hidden";
            this.updateLoop();
        });
        this.hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
        this.listen(canvas, "webglcontextlost", () => {
            this.stopLoop();
            this.events.emit({ type: "contextLost" });
        });
        if (this.rmQuery) {
            const onRm = () => this.setReducedMotion(this.rmQuery!.matches);
            this.rmQuery.addEventListener?.("change", onRm);
            this.cleanups.push(() => this.rmQuery!.removeEventListener?.("change", onRm));
        }

        this.takeoverCtx = this.makeTakeoverCtx();
        this.updateLoop();
    }

    // -------------------------------------------------------------------------------------
    // Public API

    on<K extends WorldEventType>(type: K, fn: (e: WorldEventOf<K>) => void): () => void {
        return this.events.on(type, fn);
    }

    get face(): FaceId {
        return this.physics.face;
    }

    setPaused(paused: boolean): void {
        if (this.paused === paused || this.disposed) return;
        this.paused = paused;
        if (!paused) {
            // The pad the cube stands on stays disarmed until the cube leaves it.
            this.physics.resetPads();
            this.pads.clearProgress();
        } else {
            this.gesture = initialGestureState;
            this.trackball.end(0);
            this.trackball.stop();
            this.preview.hide("hover");
        }
        this.dirty = true;
        this.updateLoop();
    }

    setLabels(lang: Lang): void {
        if (this.disposed) return;
        this.pads.setLabels(labelResolver(lang));
        this.faceArt.setLabels(lang);
        this.canvas.setAttribute("aria-label", translations[lang].ui.worldLabel);
        this.invalidate();
    }

    /** Turn the big cube so `face` is shown in three-quarter view. */
    rotateToFace(face: FaceId): void {
        if (this.disposed) return;
        this.trackball.stop();
        this.startOrient(faceViewQuat(face), 0.55, face);
    }

    /** Multiply the zoom target (factor < 1 zooms in). Clamped to the engine's zoom range. */
    zoomBy(factor: number): void {
        if (this.disposed || !Number.isFinite(factor) || factor <= 0) return;
        this.setZoom(this.zoomTarget * factor);
    }

    /** Hop in place (keyboard Space). */
    hop(): void {
        if (this.paused || this.disposed) return;
        // Aboard, a hop means "get out".
        if (shipHoldsCube(this.shipState.phase)) {
            if (!this.shipAway) this.shipInput({ type: "exit" });
            return;
        }
        // No buffering: a hop target is "here", which is stale by the time an airborne body lands.
        if (!this.physics.canJump()) return;
        const c = this.physics.body.centroid();
        this.requestJump({ kind: "target", target: c, normal: { ...FACE_FRAMES[this.physics.face].n }, face: this.physics.face, source: "face" });
    }

    // -- Spaceship ------------------------------------------------------------------------

    get shipPhase(): ShipPhase {
        return this.shipState.phase;
    }

    /** "Board" button: jump onto the boarding pad (or board at once when already standing on it). */
    boardShip(): void {
        const pad = this.boardPad;
        if (this.paused || this.disposed || !pad || this.shipState.phase !== "none") return;
        const l = localToFace(this.physics.face, this.physics.body.centroid());
        if (this.physics.face === pad.face && this.physics.canJump() && Math.hypot(l.u - pad.u, l.v - pad.v) < pad.r) {
            this.startBoarding();
            return;
        }
        this.requestJump(padTarget(pad));
    }

    /** Leave the ship (Exit button / Escape): the cube slides out onto the pad, physics resumes. */
    exitShip(): void {
        if (this.disposed) return;
        this.shipInput({ type: "exit" });
    }

    /**
     * Launch: only while "boarded"; returns false otherwise. Phase -> "away": the world stops taking
     * input; onShipLaunch() is where the take-off / voyage starts (next step, see the header).
     */
    launchShip(): boolean {
        if (this.disposed || this.paused || this.shipState.phase !== "boarded") return false;
        this.shipInput({ type: "launch" });
        return true;
    }

    /** The voyage is over and the ship is back on its deck: "away" -> "boarded" (Launch / Exit again). */
    shipLanded(): void {
        if (this.disposed) return;
        this.resetShipFlight();
        this.shipInput({ type: "landed" });
    }

    /** Debug (?launch): board at once, without the jump and the animation. */
    boardInstantly(): void {
        if (this.disposed || !this.ship) return;
        if (this.shipState.phase === "none") this.startBoarding();
        if (this.shipState.phase === "boarding") this.shipInput({ type: "tick", dt: 1, reducedMotion: true });
    }

    /**
     * Hand the loop and the canvas to the space game (null gives them back). While installed the cube
     * world takes no input (the ship is "away"), physics is frozen and the loop runs at full rate.
     */
    setTakeover(t: EngineTakeover | null): void {
        if (this.disposed || this.takeover === t) return;
        this.takeover = t;
        this.gesture = initialGestureState;
        this.trackball.stop();
        this.preview.hide("hover");
        if (t) t.resize(this.width, this.height);
        else this.resetShipFlight();
        this.lastFrameMs = 0;
        this.invalidate();
    }

    /** ShipView root (cube-local; local +y is the face normal) for the take-off / landing tween. */
    get shipObject(): THREE.Object3D | null {
        return this.ship?.root ?? null;
    }

    /** Cube-local take-off direction (the game face normal). */
    get shipNormal(): THREE.Vector3 | null {
        return this.ship?.normal ?? null;
    }

    setReducedMotion(on: boolean): void {
        this.reducedMotion = on;
        this.trackball.inertia = !on;
        if (on) this.trackball.stop();
        this.invalidate();
    }

    /** Request a render (e.g. after an external change while idle). */
    invalidate(): void {
        this.dirty = true;
        this.updateLoop();
    }

    focus(): void {
        this.canvas.focus({ preventScroll: true });
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.takeover = null;
        this.stopLoop();
        for (const c of this.cleanups.splice(0)) c();
        this.ro?.disconnect();
        this.events.clear();
        this.pads.dispose();
        this.tracker.dispose();
        this.bg.dispose();
        this.rh.renderer.renderLists.dispose();
        this.rh.dispose();
        try {
            this.rh.renderer.forceContextLoss();
        } catch {
            /* ignore */
        }
        this.canvas.remove();
    }

    // -------------------------------------------------------------------------------------
    // Loop

    private updateLoop(): void {
        const want = !this.disposed && !this.paused && !this.hidden;
        if (want && !this.running) {
            this.running = true;
            this.lastNow = performance.now();
            this.raf = requestAnimationFrame(this.tick);
        } else if (!want && this.running) {
            this.stopLoop();
            if (!this.disposed && !this.hidden) this.render(); // keep the last frame current (resize while paused)
        } else if (!want && !this.disposed && !this.hidden && this.dirty) {
            this.render();
        }
    }

    private stopLoop(): void {
        this.running = false;
        cancelAnimationFrame(this.raf);
    }

    private readonly tick = (now: number): void => {
        if (!this.running) return;
        this.raf = requestAnimationFrame(this.tick);
        try {
            this.step(now);
        } catch (error) {
            this.stopLoop();
            this.events.emit({ type: "fatal", error });
        }
    };

    private step(now: number): void {
        const dt = Math.min(Math.max((now - this.lastNow) / 1000, 0), 0.1);
        this.lastNow = now;
        this.time += dt;
        this.frame++;

        if (this.takeover) {
            // Space game: finish the turn to the game face, keep the ship's engines alive, then hand over.
            if (this.updateOrient(dt)) {
                // Keep the pad labels facing right while the cube still turns (the take-off shows it).
                this.camera.getWorldDirection(this.tmpV).negate();
                this.pads.update(this.time, this.cubeGroup.quaternion, this.tmpV, !this.reducedMotion);
            }
            this.ship?.update(shipVisuals(this.shipState), this.time, !this.reducedMotion);
            this.takeover.frame(dt, this.takeoverCtx);
            if (this.lastFrameMs > 0) this.rh.sampleFrame(now - this.lastFrameMs);
            this.lastFrameMs = now;
            return;
        }

        if (this.hoverPending) this.hover();
        let active = this.dirty;
        this.dirty = false;
        if (this.trackball.isDragging || this.trackball.update(dt)) active = true;
        if (this.updateOrient(dt)) active = true;
        if (this.updateZoom(dt)) active = true;

        // The ship holds the cube (boarding / aboard / away): physics is frozen, the cube is animated.
        const held = shipHoldsCube(this.shipState.phase);
        const events = held ? NO_EVENTS : this.physics.step(dt);
        for (const e of events) this.onPhysicsEvent(e);
        this.trackViewFace();
        this.physics.snapshot(this.snap);
        const physicsActive = !held && (!this.snap.sleeping || this.physics.launching || events.length > 0);
        this.little.update(this.snap, dt, this.time);
        const shipActive = this.updateShip(dt);

        this.camera.getWorldDirection(this.tmpV).negate();
        this.pads.update(this.time, this.cubeGroup.quaternion, this.tmpV, !this.reducedMotion);
        this.props.update(this.time, !this.reducedMotion);
        const previewActive = this.preview.update(dt, this.time);
        this.debugView?.update(this.physics);

        const busy = active || physicsActive || previewActive || shipActive || this.debugView !== null;
        const animatedIdle = !this.reducedMotion; // pulse rings / twinkle
        if (!busy) {
            if (!animatedIdle) return; // nothing changes on screen
            if (this.frame % 2 === 1) return; // idle: ~30 fps
        }
        this.render(dt);
        // Governor: interval between consecutive full-rate frames.
        if (busy && this.lastFrameMs > 0) this.rh.sampleFrame(now - this.lastFrameMs);
        this.lastFrameMs = busy ? now : 0;

        if (!this.readied) {
            this.readied = true;
            this.events.emit({ type: "ready" });
        }
    }

    private render(dt = 0): void {
        if (this.takeover) return; // the game draws (resize while paused / hidden)
        this.renderBackground(dt);
        this.renderWorld();
    }

    private renderBackground(dt: number): void {
        const r = this.rh.renderer;
        this.bg.update(dt, this.time, { pointer: this.pointerNdc, reducedMotion: this.reducedMotion });
        r.clear();
        r.render(this.bg.scene, this.bg.camera);
        r.clearDepth();
    }

    private renderWorld(): void {
        // Shadow camera follows the little cube.
        if (this.sun.castShadow) {
            this.tmpV.copy(this.little.centroid).applyMatrix4(this.cubeGroup.matrixWorld);
            this.sun.target.position.copy(this.tmpV);
            this.sun.position.copy(this.tmpV).add(SUN_OFFSET);
            this.sun.target.updateMatrixWorld();
        }
        this.rh.renderer.render(this.scene, this.camera);
    }

    private makeTakeoverCtx(): TakeoverCtx {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        const self = this;
        return {
            get renderer() {
                return self.rh.renderer;
            },
            get width() {
                return self.width;
            },
            get height() {
                return self.height;
            },
            get reducedMotion() {
                return self.reducedMotion;
            },
            get quality() {
                return self.rh.quality;
            },
            get perf() {
                return self.rh.perf;
            },
            get touch() {
                return self.touch;
            },
            get orienting() {
                return self.orient !== null;
            },
            renderBackground: (dt: number) => this.renderBackground(dt),
            renderWorld: () => this.renderWorld(),
            setShipFlight: (lift: number, follow: number, thrust: number) => this.setShipFlight(lift, follow, thrust),
            createShipModel: (): ShipModel | null => this.ship?.createModel() ?? null,
        };
    }

    private readonly flightLook = new THREE.Vector3();

    /** Take-off / landing pose: ship lifted along the face normal, the camera follows it. */
    private setShipFlight(lift: number, follow: number, thrust: number): void {
        const ship = this.ship;
        if (!ship) return;
        const l = Number.isFinite(lift) ? Math.max(0, lift) : 0;
        const f = Number.isFinite(follow) ? Math.min(1, Math.max(0, follow)) : 0;
        ship.setLift(l);
        ship.thrust = Number.isFinite(thrust) ? Math.min(1, Math.max(0, thrust)) : 0;
        this.cubeGroup.updateMatrixWorld();
        ship.root.getWorldPosition(this.flightLook).multiplyScalar(f);
        this.camera.position.set(0, 0, this.fitDistance * this.zoom * (1 + 0.2 * f));
        this.camera.lookAt(this.flightLook);
        this.camera.updateProjectionMatrix();
    }

    private resetShipFlight(): void {
        if (this.ship) {
            this.ship.setLift(0);
            this.ship.thrust = 0;
        }
        this.applyCamera();
        this.dirty = true;
    }

    private resize(): void {
        const w = Math.max(1, this.container.clientWidth);
        const h = Math.max(1, this.container.clientHeight);
        this.width = w;
        this.height = h;
        this.rh.setSize(w, h);
        this.camera.aspect = w / h;
        const half = THREE.MathUtils.degToRad(FOV / 2);
        const halfH = Math.atan(Math.tan(half) * this.camera.aspect);
        this.fitDistance = FIT_RADIUS / Math.sin(Math.min(half, halfH));
        this.applyCamera();
        this.bg.resize(w, h);
        this.pads.setLabelBoost(labelBoostFor(w));
        this.trackball.resize(w, h);
        this.takeover?.resize(w, h);
        this.dirty = true;
        this.updateLoop();
    }

    private applyCamera(): void {
        if (this.takeover) {
            this.camera.updateProjectionMatrix(); // the take-off / landing owns the camera pose
            return;
        }
        this.camera.position.set(0, 0, this.fitDistance * this.zoom);
        this.camera.lookAt(0, 0, 0);
        this.camera.updateProjectionMatrix();
    }

    private updateZoom(dt: number): boolean {
        if (Math.abs(this.zoom - this.zoomTarget) < 1e-4) return false;
        const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 14);
        this.zoom += (this.zoomTarget - this.zoom) * k;
        if (Math.abs(this.zoom - this.zoomTarget) < 1e-4) this.zoom = this.zoomTarget;
        this.applyCamera();
        return true;
    }

    private setZoom(z: number): void {
        this.zoomTarget = THREE.MathUtils.clamp(z, ZOOM_MIN, ZOOM_MAX);
        this.invalidate();
    }

    // -------------------------------------------------------------------------------------
    // Orientation

    private startOrient(to: THREE.Quaternion, duration: number, face: FaceId | null): void {
        const from = this.cubeGroup.quaternion.clone();
        if (from.dot(to) < 0) to.set(-to.x, -to.y, -to.z, -to.w);
        if (this.reducedMotion || duration <= 0) {
            this.cubeGroup.quaternion.copy(to);
            this.orient = null;
        } else {
            this.orient = { from, to: to.clone(), elapsed: 0, duration, face };
        }
        this.invalidate();
    }

    /** Shortest-arc re-orientation bringing `face` into three-quarter view. */
    private autoOrient(face: FaceId, duration: number): void {
        if (this.trackball.isDragging) return;
        if (this.orient && this.orient.face === face) {
            this.orient.duration = Math.max(this.orient.elapsed + 0.05, duration);
            return;
        }
        const n = FACE_FRAMES[face].n;
        const nw = this.tmpV.set(n.x, n.y, n.z).applyQuaternion(this.cubeGroup.quaternion);
        if (nw.dot(VIEW_DIR) > 0.995) return;
        const delta = new THREE.Quaternion().setFromUnitVectors(nw, VIEW_DIR);
        const to = this.cubeGroup.quaternion.clone().premultiply(delta);
        this.trackball.stop();
        this.startOrient(to, duration, face);
    }

    /** Face the viewer is looking at: the target of a face rotation, else the most camera-facing face. */
    private currentViewFace(): FaceId {
        if (this.orient?.face) return this.orient.face;
        const q = this.cubeGroup.quaternion;
        let best: FaceId = this.physics.face;
        let bestDot = -Infinity;
        for (const f of FACE_IDS) {
            const n = FACE_FRAMES[f].n;
            const d = this.tmpV.set(n.x, n.y, n.z).applyQuaternion(q).dot(VIEW_DIR);
            if (d > bestDot + 1e-6) {
                bestDot = d;
                best = f;
            }
        }
        return best;
    }

    private trackViewFace(): void {
        const f = this.currentViewFace();
        if (f === this.viewFace) return;
        this.viewFace = f;
        this.events.emit({ type: "viewFace", face: f });
    }

    private updateOrient(dt: number): boolean {
        const o = this.orient;
        if (!o) return false;
        o.elapsed += dt;
        const p = Math.min(1, o.elapsed / o.duration);
        const e = p * p * (3 - 2 * p);
        this.cubeGroup.quaternion.slerpQuaternions(o.from, o.to, e);
        if (p >= 1) this.orient = null;
        return true;
    }

    private rotateBy(axis: "x" | "y", angle: number): void {
        const base = this.orient ? this.orient.to.clone() : this.cubeGroup.quaternion.clone();
        const rv = new THREE.Vector3(axis === "x" ? angle : 0, axis === "y" ? angle : 0, 0);
        applyRotationVector(base, rv);
        this.trackball.stop();
        this.startOrient(base, 0.22, null);
    }

    // -------------------------------------------------------------------------------------
    // Physics events

    private onPhysicsEvent(e: PhysicsEvent): void {
        switch (e.type) {
            case "land":
                this.events.emit({ type: "land", face: e.face, impact: e.impact });
                if (this.preview.active === "buffered") this.preview.hide("buffered");
                break;
            case "faceChange":
                this.bigCube.setActiveFace(e.to);
                this.events.emit({ type: "faceChange", from: e.from, to: e.to });
                if (!this.orient || this.orient.face !== e.to) this.autoOrient(e.to, ORIENT_FALL);
                break;
            case "launch": {
                const plan = e.plan;
                const n = FACE_FRAMES[plan.landFace].n;
                this.preview.show("flight", plan.target, n, plan.path);
                if (plan.landFace !== plan.startFace) this.autoOrient(plan.landFace, plan.T + ORIENT_AFTER_LAND);
                break;
            }
            case "jumpFail":
                this.little.shake();
                this.events.emit({ type: "jumpFail", reason: e.reason });
                break;
            case "padProgress":
                this.pads.setProgress(e.id, e.progress);
                this.events.emit({ type: "padProgress", id: e.id, progress: e.progress });
                break;
            case "padEnter": {
                this.pads.clearProgress();
                if (this.boardPad && e.id === this.boardPad.id) {
                    this.startBoarding();
                    break;
                }
                const pad = padById(e.id) ?? this.layout.pads.find((p) => p.id === e.id);
                if (pad) this.events.emit({ type: "padEnter", pad });
                break;
            }
        }
    }

    // -------------------------------------------------------------------------------------
    // Input

    private listen(
        target: HTMLElement | Document | Window,
        type: string,
        fn: (e: never) => void,
        opts?: AddEventListenerOptions,
    ): void {
        const f = fn as unknown as EventListener;
        target.addEventListener(type, f, opts);
        this.cleanups.push(() => target.removeEventListener(type, f, opts));
    }

    private bindInput(): void {
        const c = this.canvas;
        this.listen(c, "pointerdown", (e: PointerEvent) => {
            if (this.paused || this.shipAway) return;
            try {
                c.setPointerCapture(e.pointerId);
            } catch {
                /* ignore */
            }
            if (e.pointerType === "mouse") this.focus();
            this.feed({ type: "down", id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, pointerType: kind(e), button: e.button });
        });
        this.listen(c, "pointermove", (e: PointerEvent) => {
            this.setPointerNdc(e.clientX, e.clientY);
            if (this.paused || this.shipAway) return;
            if (this.gesture.pointers.some((p) => p.id === e.pointerId)) {
                this.feed({ type: "move", id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp });
            } else if (e.pointerType === "mouse" && e.buttons === 0) {
                this.hoverPos = { x: e.clientX, y: e.clientY };
                this.hoverPending = true;
                this.hover();
            }
        });
        const up = (e: PointerEvent) => {
            try {
                if (c.hasPointerCapture(e.pointerId)) c.releasePointerCapture(e.pointerId);
            } catch {
                /* ignore */
            }
            if (this.paused || this.shipAway) return;
            this.feed({ type: "up", id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp });
        };
        this.listen(c, "pointerup", up);
        this.listen(c, "pointercancel", (e: PointerEvent) => this.feed({ type: "cancel", id: e.pointerId, t: e.timeStamp }));
        this.listen(c, "lostpointercapture", (e: PointerEvent) => {
            if (this.gesture.pointers.some((p) => p.id === e.pointerId)) this.feed({ type: "cancel", id: e.pointerId, t: e.timeStamp });
        });
        this.listen(c, "pointerleave", (e: PointerEvent) => {
            if (e.pointerType === "mouse") {
                this.hoverPos = null;
                if (this.preview.active === "hover") {
                    this.preview.hide("hover");
                    this.invalidate();
                }
            }
        });
        this.listen(
            c,
            "wheel",
            (e: WheelEvent) => {
                if (this.paused || this.shipAway) return;
                e.preventDefault();
                const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
                this.setZoom(this.zoomTarget * Math.exp(dy * 0.0012));
            },
            { passive: false },
        );
        this.listen(c, "contextmenu", (e: Event) => e.preventDefault());
        this.listen(c, "keydown", (e: KeyboardEvent) => this.onKey(e));
    }

    private feed(input: Parameters<typeof reduceGesture>[1]): void {
        const r = reduceGesture(this.gesture, input);
        this.gesture = r.state;
        for (const a of r.actions) this.onGesture(a);
    }

    private onGesture(a: GestureAction): void {
        switch (a.type) {
            case "press":
                // Grabbing a spinning cube stops it; that press never becomes a jump.
                this.pressDuringSpin = this.trackball.spinning;
                this.trackball.stop();
                break;
            case "click":
                if (!this.pressDuringSpin) this.click(a.x, a.y);
                break;
            case "dragStart":
                this.orient = null; // grabbing cancels auto-orient
                this.trackball.begin();
                this.preview.hide("hover");
                break;
            case "drag":
                this.trackball.drag(a.dx, a.dy, a.t);
                this.invalidate();
                break;
            case "dragEnd":
                this.trackball.end(a.t);
                break;
            case "pinchStart":
                this.pinchBase = this.zoomTarget;
                break;
            case "pinch":
                this.setZoom(this.pinchBase / a.scale);
                break;
            case "pinchEnd":
                break;
        }
    }

    private onKey(e: KeyboardEvent): void {
        if (this.paused || this.shipAway || e.altKey || e.ctrlKey || e.metaKey) return;
        const step = e.shiftKey ? Math.PI / 2 : KEY_STEP;
        switch (e.key) {
            case "ArrowLeft":
                this.rotateBy("y", -step);
                break;
            case "ArrowRight":
                this.rotateBy("y", step);
                break;
            case "ArrowUp":
                this.rotateBy("x", -step);
                break;
            case "ArrowDown":
                this.rotateBy("x", step);
                break;
            case " ":
            case "Spacebar":
                this.hop();
                break;
            default: {
                const i = "123456".indexOf(e.key);
                if (i < 0 || e.key.length !== 1) return;
                this.rotateToFace(FACE_IDS[i]);
            }
        }
        e.preventDefault();
    }

    private setPointerNdc(x: number, y: number): void {
        const r = this.canvas.getBoundingClientRect();
        this.pointerNdc.x = ((x - r.left) / Math.max(1, r.width)) * 2 - 1;
        this.pointerNdc.y = -(((y - r.top) / Math.max(1, r.height)) * 2 - 1);
    }

    /** Click classification at client coords (x, y). */
    private pick(x: number, y: number): ClickTarget {
        const r = this.canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(((x - r.left) / Math.max(1, r.width)) * 2 - 1, -(((y - r.top) / Math.max(1, r.height)) * 2 - 1));
        this.cubeGroup.updateMatrixWorld();
        this.raycaster.setFromCamera(ndc, this.camera);
        const q = qArr(this.cubeGroup.quaternion);
        const ray = rayToLocal(this.raycaster.ray.origin, this.raycaster.ray.direction, q);
        const hit = traceRay(this.physics.colliders, ray);
        // A click on the spaceship means "board it": land on its boarding pad, not on its roof.
        if (hit.kind === "hit" && hit.shapeId === this.shipCollider && this.boardPad) return padTarget(this.boardPad);

        // Screen direction from the little cube to the cursor, as a cube-local direction.
        const body = this.physics.body.centroid();
        const p = this.tmpV.set(body.x, body.y, body.z).applyMatrix4(this.cubeGroup.matrixWorld).project(this.camera);
        const sd = new THREE.Vector3((ndc.x - p.x) * this.camera.aspect, ndc.y - p.y, 0);
        sd.applyQuaternion(this.tmpQ.copy(this.cubeGroup.quaternion).invert());

        return resolveClick(hit, {
            colliders: this.physics.colliders,
            pads: triggerPads(this.layout),
            face: this.physics.face,
            body,
            screenDir: { x: sd.x, y: sd.y, z: sd.z },
        });
    }

    private click(x: number, y: number): void {
        if (this.paused || this.shipAway) return;
        const res = this.pick(x, y);
        if (shipHoldsCube(this.shipState.phase)) {
            // Aboard: a click on the ship / its pad does nothing, anywhere else gets out and jumps there.
            const onShip = res.kind === "target" && res.padId === SHIP_BOARD_ID;
            if (!onShip) this.shipInput({ type: "exit", jump: res.kind === "target" ? res.target : null });
            return;
        }
        if (res.kind === "none") {
            this.little.shake();
            this.events.emit({ type: "jumpFail", reason: res.reason });
            this.invalidate();
            return;
        }
        this.requestJump(res);
    }

    private requestJump(res: Extract<ClickTarget, { kind: "target" }>): void {
        const req = this.physics.jumpTo(res.target);
        if (req.status === "buffered") this.preview.show("buffered", res.target, res.normal, null);
        else if (req.status === "scheduled" && this.preview.active === "hover") this.preview.hide("hover");
        this.lastHoverTarget = null;
        this.invalidate();
    }

    /** Mouse hover preview (throttled). */
    private hover(): void {
        const now = performance.now();
        if (!this.hoverPos) {
            this.hoverPending = false;
            return;
        }
        if (now - this.hoverAt < HOVER_INTERVAL) return;
        this.hoverPending = false;
        if (this.paused || shipHoldsCube(this.shipState.phase) || this.trackball.isDragging || this.trackball.spinning) return;
        const mode = this.preview.active;
        if (mode === "flight" || mode === "buffered") return;
        this.hoverAt = now;
        const res = this.pick(this.hoverPos.x, this.hoverPos.y);
        if (res.kind === "none" || !this.physics.canJump()) {
            if (mode === "hover") this.preview.hide("hover");
            this.lastHoverTarget = null;
            this.invalidate();
            return;
        }
        const last = this.lastHoverTarget;
        if (last && Math.hypot(last.x - res.target.x, last.y - res.target.y, last.z - res.target.z) < 0.05) return;
        this.lastHoverTarget = res.target;
        const plan = this.physics.previewJump(res.target);
        const path = plan.kind === "jump" ? plan.path : plan.kind === "split" ? plan.first.path : null;
        this.preview.show("hover", res.target, res.normal, path, plan.kind !== "fail");
        this.invalidate();
    }

    // -------------------------------------------------------------------------------------
    // Spaceship

    private get shipAway(): boolean {
        return this.shipState.phase === "away";
    }

    private startBoarding(): void {
        if (!this.ship || this.shipState.phase !== "none") return;
        this.physics.cancelJump();
        this.preview.hide("hover");
        this.preview.hide("buffered");
        this.preview.hide("flight");
        this.lastHoverTarget = null;
        this.boardFrom.copy(this.little.centroid);
        this.shipInput({ type: "padEnter" });
    }

    private shipInput(input: ShipInput): void {
        const r = reduceShip(this.shipState, input);
        this.shipState = r.state;
        for (const fx of r.effects) {
            switch (fx.type) {
                case "phase":
                    this.events.emit({ type: "ship", phase: fx.phase });
                    break;
                case "exited":
                    this.onShipExited(fx.jump);
                    break;
                case "launch":
                    this.onShipLaunch();
                    break;
                case "boarded":
                    break;
            }
        }
        if (input.type !== "tick") this.invalidate();
    }

    /** The cube is back out: drop it where it boarded (on the pad), keep that pad latched, then jump if asked. */
    private onShipExited(jump: Vec3 | null): void {
        const g = this.little.group;
        g.position.set(0, 0, 0);
        g.scale.setScalar(1);
        g.visible = true;
        const pad = this.boardPad;
        if (pad) {
            const l = localToFace(pad.face, this.boardFrom);
            const onPad = Number.isFinite(l.u) && Number.isFinite(l.v) && Math.hypot(l.u - pad.u, l.v - pad.v) < pad.r;
            this.physics.reset(pad.face, onPad ? l.u : pad.u, onPad ? l.v : pad.v);
            // reset() re-arms every pad: without this the cube would board again 0.3 s later.
            this.physics.resetPads();
        }
        this.pads.clearProgress();
        this.physics.snapshot(this.snap);
        if (jump) {
            const req = this.physics.jumpTo(jump);
            if (req.status === "buffered") this.preview.show("buffered", jump, { ...FACE_FRAMES[this.physics.face].n }, null);
        }
    }

    /**
     * Phase is now "away": world input is ignored and the cube stays hidden aboard. Turn the cube to the
     * game face for the take-off; the space game (installed with setTakeover) does the rest.
     */
    private onShipLaunch(): void {
        this.preview.hide("hover");
        this.lastHoverTarget = null;
        const target = faceViewQuat("back");
        if (this.cubeGroup.quaternion.angleTo(target) > 1e-3) this.startOrient(target, 0.55, "back");
    }

    /** Advance the boarding animation; returns true while something moves. */
    private updateShip(dt: number): boolean {
        if (!this.ship) return false;
        const animating = shipAnimating(this.shipState);
        if (animating) this.shipInput({ type: "tick", dt, reducedMotion: this.reducedMotion });
        const vis = shipVisuals(this.shipState);
        this.ship.update(vis, this.time, !this.reducedMotion);

        if (shipHoldsCube(this.shipState.phase)) {
            // Slide from boardFrom to the hatch with a small hop, shrinking around the cube's own centre:
            // a vertex X maps to s X + P (1 - s) + (Q - P) c + n lift.
            const g = this.little.group;
            const s = vis.cubeScale;
            const c = vis.cubeIn;
            const P = this.boardFrom;
            const Q = this.ship.hatch;
            const n = this.ship.normal;
            const lift = Math.sin(Math.PI * c) * 0.3;
            g.scale.setScalar(s);
            g.position.set(
                P.x * (1 - s) + (Q.x - P.x) * c + n.x * lift,
                P.y * (1 - s) + (Q.y - P.y) * c + n.y * lift,
                P.z * (1 - s) + (Q.z - P.z) * c + n.z * lift,
            );
            g.visible = vis.cubeVisible;
        }
        return animating;
    }

    /** Face coords of the little cube (for HUD / debugging). */
    bodyFaceCoords(): { face: FaceId; u: number; v: number } {
        const l = localToFace(this.physics.face, this.physics.body.centroid());
        return { face: this.physics.face, u: l.u, v: l.v };
    }

    /** Pads of a face (for the HUD). */
    padsOf(face: FaceId): PadLayout[] {
        return this.layout.pads.filter((p) => p.face === face);
    }

    /** For tests / tooling: emit an event as the engine would. */
    protected emit(e: WorldEvent): void {
        this.events.emit(e);
    }
}

const SUN_OFFSET = new THREE.Vector3(6, 10, 9).normalize().multiplyScalar(12);
const NO_EVENTS: readonly PhysicsEvent[] = [];

/** Landing target on a pad's centre (same shape as a resolved pad click). */
function padTarget(pad: { face: FaceId; u: number; v: number; id: string }): Extract<ClickTarget, { kind: "target" }> {
    const n = FACE_FRAMES[pad.face].n;
    return { kind: "target", target: faceToLocal(pad.face, pad.u, pad.v, HALF_S), normal: { ...n }, face: pad.face, source: "pad", padId: pad.id };
}

const kind = (e: PointerEvent): PointerKind => (e.pointerType === "touch" ? "touch" : e.pointerType === "pen" ? "pen" : "mouse");

/** Per-face view of a (possibly custom) flat layout, keeping the game-face flags of FACE_LAYOUT. */
function faceLayouts(layout: WorldLayout): Record<FaceId, FaceLayout> {
    return Object.fromEntries(
        FACE_IDS.map((face) => [
            face,
            {
                face,
                game: FACE_LAYOUT[face].game,
                shapes: layout.shapes.filter((s) => s.face === face),
                pads: layout.pads.filter((p) => p.face === face),
                actions: (layout.actions ?? []).filter((p) => p.face === face),
            },
        ]),
    ) as unknown as Record<FaceId, FaceLayout>;
}

function labelResolver(lang: Lang): PadLabelResolver {
    const t = translations[lang];
    return (pad) => ({
        name: t.labels[pad.label] ?? pad.label,
        subtitle: pad.subtitle ? t.subtitles[pad.subtitle] ?? pad.subtitle : "",
    });
}

/** ?debug=physics overlay: particles, ground normal and gravity at the centroid. */
class DebugOverlay {
    readonly group = new THREE.Group();
    private readonly points: THREE.Points;
    private readonly pos: THREE.BufferAttribute;
    private readonly lines: THREE.LineSegments;
    private readonly linePos: THREE.BufferAttribute;
    private readonly mat: THREE.PointsMaterial;

    constructor(tracker: ResourceTracker) {
        const g = new THREE.BufferGeometry();
        this.pos = new THREE.BufferAttribute(new Float32Array(27 * 3), 3);
        this.pos.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute("position", this.pos);
        this.mat = new THREE.PointsMaterial({ color: 0x00ffaa, size: 6, sizeAttenuation: false, depthTest: false });
        this.points = new THREE.Points(g, this.mat);
        this.points.frustumCulled = false;
        this.points.renderOrder = 20;

        const lg = new THREE.BufferGeometry();
        this.linePos = new THREE.BufferAttribute(new Float32Array(4 * 3), 3);
        this.linePos.setUsage(THREE.DynamicDrawUsage);
        lg.setAttribute("position", this.linePos);
        lg.setAttribute(
            "color",
            new THREE.Float32BufferAttribute([0.2, 1, 0.4, 0.2, 1, 0.4, 1, 0.4, 0.2, 1, 0.4, 0.2], 3),
        );
        this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }));
        this.lines.frustumCulled = false;
        this.lines.renderOrder = 20;
        this.group.add(this.points, this.lines);
        tracker.track(this.group);
    }

    update(world: PhysicsWorld): void {
        const x = world.particlePositions();
        const a = this.pos.array as Float32Array;
        for (let i = 0; i < a.length; i++) a[i] = x[i];
        this.pos.needsUpdate = true;
        this.mat.color.set(world.grounded ? 0x00ffaa : 0xffaa00);

        const c = world.body.centroid();
        const n = world.body.groundNormal;
        const f = FACE_FRAMES[world.face].n;
        const l = this.linePos.array as Float32Array;
        l.set([c.x, c.y, c.z, c.x + n.x * 0.8, c.y + n.y * 0.8, c.z + n.z * 0.8]);
        l.set([c.x, c.y, c.z, c.x - f.x * 0.8, c.y - f.y * 0.8, c.z - f.z * 0.8], 6);
        this.linePos.needsUpdate = true;
    }
}
