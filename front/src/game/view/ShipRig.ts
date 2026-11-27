// The player's ship in the voyage: the cube's ship model (ctx.createShipModel(), shared geometry and
// materials: never disposed here) placed on the track from the camera rig's ShipPath, with:
//   - engine glows on the main engine and both pod nozzles (through the Billboards) that flicker and
//     grow with thrust,
//   - three short exhaust ribbons trailing behind in world space (they curve when the ship slides
//     sideways), cyan at the nozzle fading to violet, cut by age and by length so they look the same
//     at any frame rate,
//   - a fresnel bubble that flashes on hits (red) and shield pickups (blue), and stays as a pale
//     veil while invulnerable with reduced motion (instead of the flicker),
//   - the invulnerability flicker (hide / show at 12 Hz), a magnet aura, and hiding on destruction.
// Allocation free per frame.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import type { ShipModel } from "../../world/engine/takeover";
import type { Track, TrackFrame } from "../sim/types";
import { newFrame } from "../sim/track";
import type { Billboards } from "./Billboards";
import type { ShipPath } from "./cameraRig";
import { dartGeometry } from "./geometry";
import { MAGNET_COLOR } from "./Pickups";
import { FOG_PARS, patchLit, type VoyageUniforms } from "./shaders";

/** Ship model scale in the voyage (the model is ~2.3 u long; the collider radius is 0.85). */
export const SHIP_SCALE = 0.85;
/**
 * Nozzle exits in model space (ShipView: pods at x = +-0.62, y = 0.38 - 0.47 body offset, z = 1.14;
 * the voyage copy's main engine on the rear bulkhead, its bell's exit at y = -0.05, z = 1.25), and the
 * size of each one's glow and ribbon.
 */
const NOZZLES: readonly [number, number, number][] = [
    [-0.62, -0.09, 1.16],
    [0.62, -0.09, 1.16],
    [0, -0.05, 1.26],
];
const NOZZLE_SIZE: readonly number[] = [1, 1, 1.45];
const NZ = NOZZLES.length;
/** Exhaust ribbon: points kept per nozzle and how long a point lives (s). */
const TRAIL_N = 24;
const TRAIL_LIFE = 0.1;
/**
 * ...and the ribbon never gets longer than this (u), whatever the frame rate. It points back at the
 * chase camera, so perspective makes every unit of it long on screen: keep it a short plume that
 * only bends when the ship slides sideways.
 */
const TRAIL_LEN = 0.85;
/** Exhaust colour (linear, HDR): a saturated cyan-blue, never white, so the bloom stays coloured... */
const ENGINE: readonly [number, number, number] = [0.22, 0.95, 2.4];
/** ...cooling to violet along the ribbons. */
const ENGINE_TAIL: readonly [number, number, number] = [1.1, 0.3, 2.2];

const TRAIL_VERT = /* glsl */ `
attribute vec3 color;
varying vec3 vColor;
varying float vDist;
void main() {
    vColor = color;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vDist = length(w.xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const TRAIL_FRAG = /* glsl */ `
${FOG_PARS}
varying vec3 vColor;
varying float vDist;
void main() {
    gl_FragColor = vec4(vColor * (1.0 - voyageFog(vDist)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

const BUBBLE_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
}
`;

const BUBBLE_FRAG = /* glsl */ `
uniform vec3 uColor;
varying vec3 vN;
varying vec3 vV;
void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
    gl_FragColor = vec4(uColor * (0.08 + f), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

export interface ShipFx {
    /** Engine power 0..1 (glows, flames, ribbons). */
    thrust: number;
    /** Seconds of invulnerability left (flicker / veil). */
    invuln: number;
    /** Seconds of magnet left (aura). */
    magnet: number;
    reducedMotion: boolean;
}

export class ShipRig {
    /** World-placed ship (model + bubble). */
    readonly root = new THREE.Group();
    private readonly holder = new THREE.Group();
    private readonly model: ShipModel | null;
    private readonly bubble: THREE.Mesh;
    private readonly bubbleMat: THREE.ShaderMaterial;
    private readonly trail: THREE.Mesh;
    private readonly trailPos: THREE.BufferAttribute;
    private readonly trailCol: THREE.BufferAttribute;
    /** Ribbon history per nozzle: x, y, z, time. */
    private readonly hist: Float32Array[] = [];
    private readonly histN: number[] = [];
    private readonly histHead: number[] = [];
    private readonly f: TrackFrame = newFrame();
    private readonly basis = new THREE.Matrix4();
    private readonly qf = new THREE.Quaternion();
    private readonly ql = new THREE.Quaternion();
    private readonly e = new THREE.Euler(0, 0, 0, "YXZ");
    private readonly r = new THREE.Vector3();
    private readonly u = new THREE.Vector3();
    private readonly b = new THREE.Vector3();
    private readonly nz: THREE.Vector3[] = NOZZLES.map(() => new THREE.Vector3());
    private readonly tmp = new THREE.Vector3();
    private bubbleK = 0;
    private readonly bubbleC = new THREE.Vector3();
    /** False once the ship broke up (until reset). */
    alive = true;
    /** Host override: hide the ship (e.g. before take-off). */
    visible = true;
    private time = 0;
    private emitting = false;

    constructor(tracker: ResourceTracker, U: VoyageUniforms, model: ShipModel | null) {
        this.model = model;
        this.holder.scale.setScalar(SHIP_SCALE);
        if (model) this.holder.add(model.group);
        else {
            const mat = tracker.track(patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 }), U, { key: "dart" }));
            this.holder.add(new THREE.Mesh(tracker.track(dartGeometry()), mat));
        }
        this.bubbleMat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: BUBBLE_VERT,
                fragmentShader: BUBBLE_FRAG,
                uniforms: { uColor: { value: this.bubbleC } },
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            }),
        );
        this.bubble = new THREE.Mesh(tracker.track(new THREE.IcosahedronGeometry(1.35, 3)), this.bubbleMat);
        this.bubble.scale.set(1.15, 0.8, 1.35);
        this.bubble.visible = false;
        this.bubble.renderOrder = 11;
        this.root.add(this.holder, this.bubble);
        this.root.name = "voyage-ship";

        // Exhaust ribbons: TRAIL_N points per nozzle, two vertices per point, quads between points.
        for (let i = 0; i < NZ; i++) {
            this.hist.push(new Float32Array(TRAIL_N * 4));
            this.histN.push(0);
            this.histHead.push(0);
        }
        const nv = NZ * TRAIL_N * 2;
        this.trailPos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3);
        this.trailCol = new THREE.BufferAttribute(new Float32Array(nv * 3), 3);
        this.trailPos.setUsage(THREE.DynamicDrawUsage);
        this.trailCol.setUsage(THREE.DynamicDrawUsage);
        const index: number[] = [];
        for (let t = 0; t < NZ; t++) {
            const base = t * TRAIL_N * 2;
            for (let k = 0; k < TRAIL_N - 1; k++) {
                const a = base + k * 2;
                index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", this.trailPos);
        g.setAttribute("color", this.trailCol);
        g.setIndex(index);
        tracker.track(g);
        const tm = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: TRAIL_VERT,
                fragmentShader: TRAIL_FRAG,
                uniforms: { uSkyA: U.uSkyA, uSkyB: U.uSkyB, uSkyMix: U.uSkyMix, uFog: U.uFog, uFogTint: U.uFogTint, uFlash: U.uFlash },
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide,
            }),
        );
        this.trail = new THREE.Mesh(g, tm);
        this.trail.frustumCulled = false;
        this.trail.renderOrder = 9;
        this.trail.name = "voyage-exhaust";
    }

    /** The ribbon mesh (added to the scene separately: it lives in world space). */
    get exhaust(): THREE.Mesh {
        return this.trail;
    }

    /** Place the ship on the track for a path pose. */
    pose(track: Track, path: Readonly<ShipPath>): void {
        const f = track.frameAt(path.s, this.f);
        this.root.position.set(f.px + f.rx * path.x + f.ux * path.y, f.py + f.ry * path.x + f.uy * path.y, f.pz + f.rz * path.x + f.uz * path.y);
        this.basis.makeBasis(this.r.set(f.rx, f.ry, f.rz), this.u.set(f.ux, f.uy, f.uz), this.b.set(-f.tx, -f.ty, -f.tz));
        this.qf.setFromRotationMatrix(this.basis);
        // Model space: x right, y up, z back. Roll right wing down = negative about +z.
        this.e.set(path.pitch, path.yaw, -path.roll, "YXZ");
        this.ql.setFromEuler(this.e);
        this.root.quaternion.multiplyQuaternions(this.qf, this.ql);
        this.root.updateMatrixWorld(true);
        for (let i = 0; i < NZ; i++) {
            const n = NOZZLES[i];
            this.nz[i].set(n[0] * SHIP_SCALE, n[1] * SHIP_SCALE, n[2] * SHIP_SCALE).applyMatrix4(this.root.matrixWorld);
        }
    }

    /** World position of the ship, into out. */
    position(out: THREE.Vector3): THREE.Vector3 {
        return out.copy(this.root.position);
    }

    /** Flash the bubble in a colour (linear RGB intensity). */
    flash(r: number, g: number, b: number): void {
        this.bubbleK = 1;
        this.tmp.set(r, g, b);
    }

    /** Animate engines, ribbons, flicker and bubble; write the glows. Call after pose(). */
    update(dt: number, fx: Readonly<ShipFx>, camera: THREE.Camera, bb: Billboards): void {
        const step = dt > 0 ? dt : 0;
        this.time += step;
        const shown = this.alive && this.visible;
        const blinkOff = fx.invuln > 0 && !fx.reducedMotion && Math.floor(this.time * 12) % 2 === 0;
        this.holder.visible = shown && !blinkOff;
        const thrust = Math.max(0, Math.min(1, fx.thrust));
        this.model?.setThrust(thrust);

        // Bubble: event flashes, or the reduced-motion invulnerability veil.
        this.bubbleK = Math.max(0, this.bubbleK - step * 2.4);
        const veil = shown && fx.invuln > 0 && fx.reducedMotion ? 0.35 : 0;
        const k = Math.max(this.bubbleK * this.bubbleK, veil);
        this.bubble.visible = shown && k > 0.01;
        if (this.bubbleK > 0) this.bubbleC.copy(this.tmp).multiplyScalar(k);
        else this.bubbleC.set(0.6 * k, 0.75 * k, 0.9 * k);

        // Engine glows.
        if (shown) {
            const flick = fx.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(this.time * 41) * Math.sin(this.time * 23);
            const g = (0.35 + 0.65 * thrust) * flick;
            for (let i = 0; i < NZ; i++) {
                const p = this.nz[i];
                const sz = NOZZLE_SIZE[i];
                // A soft violet-cyan halo and a small cyan core (never white: a white core blooms into
                // a blob that swallows the hull from behind; the nozzles' hot cores are geometry).
                // Kept under the bloom's white point: the discs must not swallow the hull's detail.
                bb.glow(p.x, p.y, p.z, 0.34 * sz * SHIP_SCALE * (0.6 + 0.6 * thrust), 0.1 * g, 0.07 * g, 0.32 * g);
                bb.glow(p.x, p.y, p.z, 0.08 * sz * SHIP_SCALE, 0.03 * g, 0.26 * g, 0.6 * g);
            }
            if (fx.magnet > 0) {
                const pulse = 0.75 + 0.25 * Math.sin(this.time * 6);
                const fade = Math.min(1, fx.magnet / 1.2);
                const m = 0.12 * pulse * fade;
                const p = this.root.position;
                bb.glow(p.x, p.y, p.z, 3.2, MAGNET_COLOR[0] * m, MAGNET_COLOR[1] * m, MAGNET_COLOR[2] * m);
            }
        }

        // Exhaust ribbons.
        this.emitting = shown && thrust > 0.02;
        for (let i = 0; i < NZ; i++) if (this.emitting) this.pushPoint(i, this.nz[i]);
        this.writeTrails(camera, thrust);
    }

    private pushPoint(i: number, p: THREE.Vector3): void {
        const h = this.hist[i];
        const head = (this.histHead[i] + 1) % TRAIL_N;
        h[head * 4] = p.x;
        h[head * 4 + 1] = p.y;
        h[head * 4 + 2] = p.z;
        h[head * 4 + 3] = this.time;
        this.histHead[i] = head;
        if (this.histN[i] < TRAIL_N) this.histN[i]++;
    }

    private writeTrails(camera: THREE.Camera, thrust: number): void {
        const P = this.trailPos.array as Float32Array;
        const C = this.trailCol.array as Float32Array;
        const cam = camera.position;
        const width0 = 0.1 * SHIP_SCALE * (0.5 + 0.5 * thrust);
        for (let t = 0; t < NZ; t++) {
            const width = width0 * NOZZLE_SIZE[t];
            const h = this.hist[t];
            const n = this.histN[t];
            const base = t * TRAIL_N * 2;
            let px = 0;
            let py = 0;
            let pz = 0;
            let along = 0;
            let prevA = 0;
            let ended = n === 0;
            for (let k = 0; k < TRAIL_N; k++) {
                const v = base + k * 2;
                // k = 0 is the newest point; missing points collapse onto the oldest one.
                const idx = (this.histHead[t] - Math.min(k, Math.max(0, n - 1)) + TRAIL_N) % TRAIL_N;
                let x = h[idx * 4];
                let y = h[idx * 4 + 1];
                let z = h[idx * 4 + 2];
                let a = 1;
                if (ended) {
                    // Past the end of the ribbon: collapse onto the cut point (no stretched quads).
                    x = px;
                    y = py;
                    z = pz;
                } else {
                    const seg = k > 0 ? Math.hypot(px - x, py - y, pz - z) : 0;
                    along += seg;
                    a = Math.max((this.time - h[idx * 4 + 3]) / TRAIL_LIFE, along / TRAIL_LEN, 0);
                    if (k >= n) a = 1;
                    if (a >= 1) {
                        // Cut the last segment where the ribbon ends (by age or by length).
                        const f = k > 0 && a > prevA ? (1 - prevA) / (a - prevA) : 0;
                        x = px + (x - px) * f;
                        y = py + (y - py) * f;
                        z = pz + (z - pz) * f;
                        a = 1;
                        ended = true;
                    }
                    prevA = a;
                }
                // Side vector: segment direction x view direction.
                let dx = k === 0 ? 0 : px - x;
                let dy = k === 0 ? 0 : py - y;
                let dz = k === 0 ? 0 : pz - z;
                if (k === 0 && n > 1) {
                    const j = (this.histHead[t] - 1 + TRAIL_N) % TRAIL_N;
                    dx = x - h[j * 4];
                    dy = y - h[j * 4 + 1];
                    dz = z - h[j * 4 + 2];
                }
                const vx = x - cam.x;
                const vy = y - cam.y;
                const vz = z - cam.z;
                let sx = dy * vz - dz * vy;
                let sy = dz * vx - dx * vz;
                let sz = dx * vy - dy * vx;
                const sl = Math.hypot(sx, sy, sz);
                const w = width * (1 - a) ** 0.6;
                if (sl > 1e-6) {
                    sx = (sx / sl) * w;
                    sy = (sy / sl) * w;
                    sz = (sz / sl) * w;
                } else sx = sy = sz = 0;
                P[v * 3] = x + sx;
                P[v * 3 + 1] = y + sy;
                P[v * 3 + 2] = z + sz;
                P[v * 3 + 3] = x - sx;
                P[v * 3 + 4] = y - sy;
                P[v * 3 + 5] = z - sz;
                const c = 0.3 * (1 - a) * (1 - a) * (0.4 + 0.6 * thrust);
                const cr = (ENGINE[0] + (ENGINE_TAIL[0] - ENGINE[0]) * a) * c;
                const cg = (ENGINE[1] + (ENGINE_TAIL[1] - ENGINE[1]) * a) * c;
                const cb = (ENGINE[2] + (ENGINE_TAIL[2] - ENGINE[2]) * a) * c;
                for (let j = 0; j < 2; j++) {
                    C[(v + j) * 3] = cr;
                    C[(v + j) * 3 + 1] = cg;
                    C[(v + j) * 3 + 2] = cb;
                }
                px = x;
                py = y;
                pz = z;
            }
        }
        this.trailPos.needsUpdate = true;
        this.trailCol.needsUpdate = true;
        this.trail.visible = this.histN[0] > 1;
    }

    /** Forget the ribbons and effects (start, Retry, a jump). */
    reset(): void {
        for (let i = 0; i < NZ; i++) this.histN[i] = 0;
        this.bubbleK = 0;
        this.alive = true;
        this.trail.visible = false;
    }

    /** Give the shared model back (the cube world owns its geometry and materials). */
    detach(): void {
        if (this.model) this.holder.remove(this.model.group);
    }
}
