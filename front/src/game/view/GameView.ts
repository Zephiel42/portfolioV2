// The arena scene (three.js): camera (58 deg pitch, fitted to the arena), lights, floor and border,
// the player's ship (a copy of the cube's spaceship) with its shield bubble, enemies, projectiles,
// pickups, pooled particles and screen shake. Owns its ResourceTracker; dispose() frees everything it
// created (the shared ship geometry and materials belong to the cube world and are left alone).
// Sim (x, y) maps to three (x, 0, -y).

import * as THREE from "three";
import { ResourceTracker } from "../../world/render/ResourceTracker";
import type { ShipModel } from "../../world/engine/takeover";
import { TUNING } from "../sim/constants";
import type { Sim, SimEvent } from "../sim/types";
import { ArenaFloor } from "./ArenaFloor";
import { Bullets, POWER_COLORS } from "./Bullets";
import { EnemyMeshes, paletteOf } from "./EnemyMeshes";
import { Particles } from "./Particles";
import { SHAKE, Shake } from "./Shake";

const PITCH = THREE.MathUtils.degToRad(58);
const FOV = 50;
const MARGIN = 1.06;
/** Ship model scale: about 1.6 u long in the arena. */
const SHIP_SCALE = 0.7;
const MAX_BANK = THREE.MathUtils.degToRad(25);

export interface GameViewOptions {
    hw: number;
    hh: number;
    quality: "high" | "low";
    particles: number;
    enemyCap: number;
    pBulletCap: number;
    eBulletCap: number;
    shipModel: ShipModel | null;
}

const C = {
    spark: new THREE.Color("#fff3c4"),
    trailA: new THREE.Color("#67e8f9"),
    trailB: new THREE.Color("#3b82f6"),
    muzzle: new THREE.Color("#cfe1ff"),
    hit: new THREE.Color("#ef4444"),
    shield: new THREE.Color("#38bdf8"),
    ship: new THREE.Color("#e8eeff"),
    white: new THREE.Color("#ffffff"),
};

export class GameView {
    readonly scene = new THREE.Scene();
    readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 300);
    readonly shake = new Shake();
    readonly particles: Particles;
    private readonly tracker = new ResourceTracker();
    private readonly enemies: EnemyMeshes;
    private readonly bullets: Bullets;
    private readonly ship = new THREE.Group();
    private readonly model: ShipModel | null;
    private readonly shield: THREE.Mesh;
    private readonly shieldMat: THREE.MeshBasicMaterial;
    private readonly ghost: THREE.Mesh;
    private readonly muzzle: THREE.Mesh;
    private readonly hw: number;
    private readonly hh: number;
    private readonly trail: boolean;
    private dist = 30;
    private readonly follow = new THREE.Vector2();
    private readonly look = new THREE.Vector3();
    private readonly back = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
    private muzzleT = 0;
    private shieldPulse = 0;
    private trailAcc = 0;
    private bank = 0;
    private lastFacing = Math.PI / 2;
    private seed = 1;
    private readonly tmpC = new THREE.Color();
    private readonly ray = new THREE.Raycaster();
    private readonly ndc = new THREE.Vector2();
    private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    private readonly hit = new THREE.Vector3();
    /** Ship override (sim coords) during the fly-in / fly-out, or null to follow the sim. */
    shipOverride: { x: number; y: number } | null = null;
    shipVisible = true;
    reducedMotion = false;

    constructor(opts: GameViewOptions) {
        this.hw = opts.hw;
        this.hh = opts.hh;
        this.trail = opts.quality !== "low";
        const t = this.tracker;
        this.scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x1c1236, 1.1));
        const sun = new THREE.DirectionalLight(0xffffff, 1.6);
        sun.position.set(6, 14, 8);
        this.scene.add(sun);

        this.scene.add(new ArenaFloor(opts.hw, opts.hh, t).group);
        this.enemies = new EnemyMeshes(opts.enemyCap, t);
        this.bullets = new Bullets(opts.pBulletCap, opts.eBulletCap, t);
        this.particles = new Particles(opts.particles, t);
        this.scene.add(this.enemies.group, this.bullets.group, this.particles.mesh);

        // Ship.
        this.model = opts.shipModel;
        if (this.model) {
            this.model.group.scale.setScalar(SHIP_SCALE);
            this.ship.add(this.model.group);
        } else {
            // Fallback (no cube ship): a simple dart.
            const g = t.track(new THREE.ConeGeometry(0.45, 1.6, 4).rotateX(-Math.PI / 2));
            this.ship.add(new THREE.Mesh(g, t.track(new THREE.MeshStandardMaterial({ color: "#e8eeff", roughness: 0.45 }))));
        }
        this.shieldMat = t.track(
            new THREE.MeshBasicMaterial({ color: C.shield, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
        );
        this.shield = new THREE.Mesh(t.track(new THREE.IcosahedronGeometry(1.15, 2)), this.shieldMat);
        this.shield.visible = false;
        // Reduced-motion i-frames: a steady pale veil instead of blinking.
        this.ghost = new THREE.Mesh(
            t.track(new THREE.SphereGeometry(0.95, 16, 12)),
            t.track(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false })),
        );
        this.ghost.visible = false;
        this.muzzle = new THREE.Mesh(
            t.track(new THREE.SphereGeometry(0.22, 10, 8)),
            t.track(new THREE.MeshBasicMaterial({ color: C.muzzle, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
        );
        this.muzzle.visible = false;
        this.ship.add(this.shield, this.ghost);
        this.scene.add(this.ship, this.muzzle);
    }

    /** Deterministic-enough jitter for effects (not the sim RNG). */
    private readonly rand = (): number => {
        this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
        return this.seed / 4294967296;
    };

    // ── Camera ─────────────────────────────────────────────────────────────

    /** Fit the camera distance so the whole arena (+6 %) is visible at this aspect. Arena never changes. */
    resize(w: number, h: number): void {
        this.camera.aspect = w / Math.max(1, h);
        const corners = [
            new THREE.Vector3(-this.hw * MARGIN, 0, -this.hh * MARGIN),
            new THREE.Vector3(this.hw * MARGIN, 0, -this.hh * MARGIN),
            new THREE.Vector3(this.hw * MARGIN, 0, this.hh * MARGIN),
            new THREE.Vector3(-this.hw * MARGIN, 0, this.hh * MARGIN),
        ];
        let lo = 5;
        let hi = 400;
        // The far plane from a previous fit would reject every larger candidate: open it up first.
        this.camera.far = hi * 2;
        const v = new THREE.Vector3();
        for (let i = 0; i < 40; i++) {
            const d = (lo + hi) / 2;
            this.placeCamera(d, 0, 0);
            let ok = true;
            for (const c of corners) {
                v.copy(c).project(this.camera);
                if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) {
                    ok = false;
                    break;
                }
            }
            if (ok) hi = d;
            else lo = d;
        }
        this.dist = hi;
        this.camera.far = hi * 3 + 50;
        this.placeCamera(this.dist, this.follow.x, this.follow.y);
    }

    private placeCamera(d: number, fx: number, fy: number): void {
        this.look.set(fx, 0, -fy);
        this.camera.position.copy(this.look).addScaledVector(this.back, d);
        this.camera.position.x += this.shake.x;
        this.camera.position.y += this.shake.y;
        this.camera.position.z += this.shake.z;
        this.camera.lookAt(this.look);
        this.camera.updateProjectionMatrix();
        this.camera.updateMatrixWorld();
    }

    /** Where the pointer ray (client px) meets the arena plane, in sim coords; false if it misses. */
    pointerToArena(cx: number, cy: number, rect: DOMRect, out: { x: number; y: number }): boolean {
        this.ndc.set(((cx - rect.left) / Math.max(1, rect.width)) * 2 - 1, -(((cy - rect.top) / Math.max(1, rect.height)) * 2 - 1));
        this.ray.setFromCamera(this.ndc, this.camera);
        if (!this.ray.ray.intersectPlane(this.plane, this.hit)) return false;
        out.x = this.hit.x;
        out.y = -this.hit.z;
        return true;
    }

    // ── Effects ────────────────────────────────────────────────────────────

    /** React to the sim events of one step. */
    onEvent(e: SimEvent, sim: Sim): void {
        const P = this.particles;
        switch (e.type) {
            case "shot":
                this.muzzleT = 0.05;
                for (let i = 0; i < 3; i++) {
                    const a = sim.player.facing + (this.rand() - 0.5) * 0.9;
                    P.emit(e.x, 0.45, -e.y, Math.cos(a) * 6, 0, -Math.sin(a) * 6, C.muzzle, 0.12, 0.09, 8);
                }
                break;
            case "enemyHit":
                P.burst(e.x, e.y, TUNING.feedback.sparks, C.spark, 7, 0.25, 0.08, this.rand);
                break;
            case "plateHit":
                P.burst(e.x, e.y, 4, C.spark, 6, 0.2, 0.07, this.rand);
                break;
            case "plateBreak":
                P.burst(e.x, e.y, 14, this.tmpC.set("#facc15"), 8, 0.5, 0.12, this.rand);
                break;
            case "kill": {
                const big = e.kind === "astL" || e.kind === "gunship";
                const boss = e.kind === "warden" || e.kind === "hive";
                if (boss) break; // bossDead does the big one
                P.burst(e.x, e.y, big ? TUNING.feedback.explosionBig : TUNING.feedback.explosion, paletteOf(e.kind!), big ? 9 : 7, 0.55, big ? 0.16 : 0.12, this.rand);
                P.burst(e.x, e.y, 4, C.white, 4, 0.3, 0.1, this.rand);
                if (big) this.shake.add(SHAKE.bigKill);
                break;
            }
            case "bossDead":
                for (let k = 0; k < 3; k++) {
                    P.burst(e.x + (this.rand() - 0.5) * 2, e.y + (this.rand() - 0.5) * 2, 20, k === 1 ? C.white : paletteOf(e.kind!), 10 + k * 3, 0.9, 0.2, this.rand);
                }
                this.shake.add(SHAKE.bossDeath);
                break;
            case "bossPhase":
                this.shake.add(SHAKE.bossPhase);
                P.burst(e.x, e.y, 24, C.white, 12, 0.4, 0.12, this.rand);
                break;
            case "playerHit":
                this.shake.add(SHAKE.hit);
                P.burst(e.x, e.y, 10, C.hit, 7, 0.4, 0.1, this.rand);
                break;
            case "shieldHit":
                this.shieldPulse = 1;
                P.burst(e.x, e.y, 10, C.shield, 6, 0.35, 0.1, this.rand);
                break;
            case "pickup":
                P.burst(e.x, e.y, 12, POWER_COLORS[e.power!], 5, 0.45, 0.1, this.rand);
                break;
            case "gameOver":
                P.burst(e.x, e.y, 40, C.trailA, 11, 1.0, 0.18, this.rand);
                P.burst(e.x, e.y, 24, C.ship, 8, 0.9, 0.14, this.rand);
                this.shake.add(SHAKE.bossDeath);
                break;
            default:
                break;
        }
    }

    // ── Frame ──────────────────────────────────────────────────────────────

    /**
     * Write every visual from the sim. `alpha` interpolates between the last two sim steps; `dt` is the
     * (time-scaled) frame time for particles and easing; `time` drives idle animations.
     */
    update(sim: Sim, alpha: number, dt: number, time: number, thrust: number): void {
        const rm = this.reducedMotion;
        this.particles.density = rm ? 0.5 : 1;
        const p = sim.player;
        let x = p.px + (p.x - p.px) * alpha;
        let y = p.py + (p.y - p.py) * alpha;
        if (this.shipOverride) {
            x = this.shipOverride.x;
            y = this.shipOverride.y;
        }

        // Ship pose: yaw to the facing, bank with the lateral velocity.
        const facing = this.shipOverride ? Math.PI / 2 : p.facing;
        const fx = Math.cos(facing);
        const fy = Math.sin(facing);
        const lateral = this.shipOverride ? 0 : -fy * p.vx + fx * p.vy; // + = moving to the ship's left
        const wantBank = THREE.MathUtils.clamp((-lateral / TUNING.player.maxSpeed) * MAX_BANK, -MAX_BANK, MAX_BANK);
        this.bank += (wantBank - this.bank) * (1 - Math.exp(-10 * dt));
        this.lastFacing = facing;
        this.ship.position.set(x, 0.55, -y);
        this.ship.rotation.set(0, facing - Math.PI / 2, this.bank, "YXZ");
        const inv = p.inv > 0 && p.alive && !this.shipOverride;
        const blinkOff = inv && !rm && Math.floor(time * 20) % 2 === 0;
        this.ship.visible = this.shipVisible && (p.alive || !!this.shipOverride) && !blinkOff;
        this.ghost.visible = inv && rm;
        const speed = Math.hypot(p.vx, p.vy);
        this.model?.setThrust(this.shipOverride ? thrust : Math.max(0.15, speed / TUNING.player.maxSpeed));

        // Shield bubble.
        this.shieldPulse = Math.max(0, this.shieldPulse - dt * 3);
        this.shield.visible = p.shieldHits > 0 || this.shieldPulse > 0;
        this.shieldMat.opacity = 0.22 + 0.4 * this.shieldPulse + (rm ? 0 : 0.05 * Math.sin(time * 5));
        this.shield.scale.setScalar(1 + 0.15 * this.shieldPulse);

        // Muzzle flash.
        this.muzzleT = Math.max(0, this.muzzleT - dt);
        this.muzzle.visible = this.muzzleT > 0 && p.alive;
        if (this.muzzle.visible) {
            this.muzzle.position.set(x + p.aimX * 0.85, 0.5, -(y + p.aimY * 0.85));
            this.muzzle.scale.setScalar(0.7 + this.muzzleT * 12);
        }

        // Thruster trail (40 / s while moving; off on the low quality tier).
        if (this.trail && this.ship.visible && (speed > 1.5 || this.shipOverride)) {
            this.trailAcc += dt * 40;
            while (this.trailAcc >= 1) {
                this.trailAcc -= 1;
                const k = this.rand();
                this.tmpC.copy(C.trailA).lerp(C.trailB, k);
                const bx = x - fx * 0.75 + (this.rand() - 0.5) * 0.3;
                const by = y - fy * 0.75 + (this.rand() - 0.5) * 0.3;
                this.particles.emit(bx, 0.5, -by, -fx * 2 + (this.rand() - 0.5), 0, fy * 2 + (this.rand() - 0.5), this.tmpC, 0.35, 0.09, 3);
            }
        } else this.trailAcc = 0;

        this.enemies.update(sim, alpha, time, rm);
        this.bullets.update(sim, alpha, time, rm);
        this.particles.update(dt);

        // Camera: follow the player a little, shake.
        const k = 1 - Math.exp(-4 * dt);
        this.follow.x += (x * 0.06 - this.follow.x) * k;
        this.follow.y += (y * 0.06 - this.follow.y) * k;
        this.shake.update(dt, rm);
        this.placeCamera(this.dist, this.follow.x, this.follow.y);
    }

    render(renderer: THREE.WebGLRenderer): void {
        renderer.render(this.scene, this.camera);
    }

    /** Retry: drop transient effects. */
    clearEffects(): void {
        this.particles.clear();
        this.shake.trauma = 0;
        this.shieldPulse = 0;
        this.muzzleT = 0;
    }

    dispose(): void {
        if (this.model) this.ship.remove(this.model.group); // shared with the cube world
        this.scene.clear();
        this.tracker.dispose();
    }

    get facing(): number {
        return this.lastFacing;
    }
}
