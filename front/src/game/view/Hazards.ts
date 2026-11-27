// The voyage's obstacles and the view-only rocks / wreckage beyond the track, as instanced meshes
// (one draw call per shape variant, shared by both). Each frame only the stretch of the voyage the
// ship can see is written (windowing.ViewWindow over the sorted arc lengths), struck obstacles are
// left out (the view shatters them), objects scale in slightly as they emerge from the fog, and shrink
// away once they are behind the ship (never between the ship and the camera).
//
// Shapes (geometry.ts): 4-7 asteroid variants (rocks, boulders, meteor cores, far rocks), 3 ice
// clusters, 6 wreck debris pieces (hull panel, satellite, girder chunk, torn engine nacelle, cockpit
// section, escape pod), the girder truss (beams, far girders). Materials (shaders.patchLit), all
// opaque with solid fog: dark rock with a procedural rock surface tinted per sector, a thin rim and
// faint glowing veins; glossy ice with a fresnel highlight; burnt painted metal with blinking lights;
// meteors with glowing lava cracks, plus an additive trail and head glow through the Billboards.
//
// Nothing is drawn beyond the end of the fog range from the camera (uFog.z): fully fogged, a rock
// would be a blob of the blurred haze colour over the sharp sky, a ghost; far props scale in by their
// distance as they come out of it.
//
// Placement: an obstacle sits at its arc length s, at its cross-section position at the render time
// (collide.obstaclePos: drifting debris and ice, crossing meteors), in the track frame there. A beam
// is a truss along its segment (angle in the cross-section), rolling slowly about its own axis.
// Far props are generated once from the voyage seed, outside the disc and clear of the track.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { TRACK_RADIUS, VIEW_AHEAD, VIEW_BEHIND } from "../sim/constants";
import { obstaclePos } from "../sim/collide";
import { mulberry32 } from "../sim/rng";
import { newFrame } from "../sim/track";
import type { Obstacle, Sim, Track, TrackFrame, Voyage } from "../sim/types";
import type { Billboards } from "./Billboards";
import { DEBRIS_VARIANTS, asteroidGeometry, debrisGeometry, iceGeometry, trussGeometry } from "./geometry";
import { Instanced } from "./Instanced";
import { patchLit, type VoyageUniforms } from "./shaders";
import { EMERGE_LEN, EMERGE_MIN, ViewWindow, emergeScale, maxInWindow, smoothstep } from "./windowing";

const ICE_N = 3;
const DEBRIS_N = DEBRIS_VARIANTS;
/** How far beyond the view distance far props are kept (they are larger: the fog hides them). */
const PROP_AHEAD = VIEW_AHEAD + 40;
const PROP_BEHIND = 90;
/** Smallest gap between a far prop's surface and the flyable disc (u). */
const CLEAR = 12;
/** Obstacles shrink away over PASS_FADE u once PASS_CLEAR u (plus their radius) behind the ship. */
const PASS_CLEAR = 1.5;
const PASS_FADE = 5;
/** Far props shrink away over this distance (u) as the clear zone (clearZone) closes in. */
const CLEAR_FADE = 12;

/** Mesh scale per collision radius, by kind (the meshes are a little larger than the colliders). */
const VIS = { rock: 1.08, boulder: 1.06, meteor: 1, debris: 1.05, beam: 1.08, ice: 1.02 } as const;

/**
 * Albedo variety of the rocks (times their dark base and the sector's rock tint): grey basalt, rust,
 * carbon black, pale tan stone. Picked per rock, so a field never reads as one material.
 */
const ROCK_ALBEDO: readonly (readonly [number, number, number])[] = [
    [1, 1, 1.06],
    [1.45, 0.98, 0.7],
    [0.55, 0.55, 0.58],
    [1.3, 1.18, 0.98],
    [1.05, 0.96, 0.9],
];
const NEUTRAL = [1, 1, 1] as const;

/** Shard tint (times the rock albedo) for each kind. */
export const SHARD_TINT: Record<Obstacle["kind"], readonly [number, number, number]> = {
    rock: [1, 0.95, 0.9],
    boulder: [1, 0.95, 0.9],
    meteor: [2, 0.9, 0.4],
    debris: [3, 3, 3.2],
    beam: [3.6, 1.8, 0.6],
    ice: [5, 7, 8.5],
};

export interface HazardOptions {
    quality: "high" | "low";
    voyage: Voyage;
    track: Track;
}

/** Far props of one voyage (structure of arrays, sorted by s). */
interface Props {
    s: Float64Array;
    bucket: Uint8Array;
    pos: Float32Array;
    axis: Float32Array;
    spin: Float32Array;
    phase: Float32Array;
    scale: Float32Array;
    tint: Float32Array;
}

export class Hazards {
    readonly group = new THREE.Group();
    /** Rock material (shared with the shatter fragments). */
    readonly rockMat: THREE.MeshStandardMaterial;
    private readonly buckets: Instanced[] = [];
    private readonly nRock: number;
    private readonly bIce: number;
    private readonly bDebris: number;
    private readonly bBeam: number;
    private readonly bMeteor: number;
    private readonly voyage: Voyage;
    private readonly track: Track;
    private readonly bucketOf: Uint8Array;
    private readonly axes: Float32Array;
    private readonly tints: Float32Array;
    private readonly win: ViewWindow;
    private readonly props: Props;
    private readonly propWin: ViewWindow;
    /** The fog uniform (z: distance where the fog is opaque). */
    private readonly fog: THREE.IUniform<THREE.Vector4>;

    private readonly f: TrackFrame = newFrame();
    private readonly p2 = { x: 0, y: 0 };
    private readonly m = new THREE.Matrix4();
    private readonly q = new THREE.Quaternion();
    private readonly v = new THREE.Vector3();
    private readonly sc = new THREE.Vector3();
    private readonly ax = new THREE.Vector3();
    private readonly c = new THREE.Color();
    /**
     * A sphere kept clear of far props (xyz world centre, w radius; w = 0: none): the Haskell comet's
     * head, so no rock drifts over its logo. Set by the view each frame before update().
     */
    readonly clearZone = new THREE.Vector4(0, 0, 0, 0);

    constructor(tracker: ResourceTracker, U: VoyageUniforms, opts: HazardOptions) {
        this.voyage = opts.voyage;
        this.track = opts.track;
        this.fog = U.uFog;
        const high = opts.quality === "high";
        this.nRock = high ? 7 : 4;
        this.bIce = this.nRock;
        this.bDebris = this.bIce + ICE_N;
        this.bBeam = this.bDebris + DEBRIS_N;
        this.bMeteor = this.bBeam + 1;
        const nBuckets = this.bMeteor + 1;
        const seed = opts.voyage.seed;

        // Materials. Everything that can hit the ship is OPAQUE with solid fog (no haze in the near
        // half of the view): it emerges out of the sky as a silhouette, never as a see-through ghost.
        // Rocks: a procedural rock surface (crevices, grit, bumps; tinted per sector to contrast with
        // the sky), only a thin rim of the sector's rim colour, and a self-light floor so their night
        // side is a dark shape, never a black hole.
        this.rockMat = tracker.track(
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02, envMapIntensity: 0.6 }), U, {
                key: "rock",
                rim: 0.32,
                fleck: 1,
                detail: [2.6, 0.09],
                solid: true,
                lift: 0.07,
                sunRim: 0.35,
            }),
        );
        const iceMat = tracker.track(
            patchLit(
                new THREE.MeshStandardMaterial({
                    vertexColors: true,
                    roughness: 0.12,
                    metalness: 0.05,
                    flatShading: true,
                    envMapIntensity: 0.85,
                    emissive: new THREE.Color(0.015, 0.04, 0.07),
                }),
                U,
                // A thin cool rim only: a strong one blew the big ice blocks' edges out to white.
                { key: "ice", rim: 0.4, solid: true, lift: 0.1 },
            ),
        );
        const metalMat = tracker.track(
            // Wreck lights: a fixed warning amber, blinking per instance.
            // Not too metallic: a mirror of a dark sky is black (the girders read as unlit silhouettes).
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35, envMapIntensity: 1.1 }), U, {
                key: "metal",
                rim: 0.6,
                fleck: 1,
                blink: true,
                // Burnt, grimy plating in its own paint, never pure black.
                detail: [1.4, 0.035],
                ownTint: true,
                solid: true,
                lift: 0.1,
                sunRim: 0.3,
                fleckColor: new THREE.Vector3(2.4, 0.9, 0.18),
            }),
        );
        const meteorMat = tracker.track(
            patchLit(
                new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, emissive: new THREE.Color(0.35, 0.07, 0.01) }),
                U,
                { key: "meteor", rim: 0.4, fleck: 6, fleckColor: new THREE.Vector3(1, 0.42, 0.08), detail: [3, 0.08], ownTint: true, solid: true },
            ),
        );

        // Geometries: one per bucket.
        const geos: THREE.BufferGeometry[] = [];
        const mats: THREE.Material[] = [];
        const rng = mulberry32(seed ^ 0x2f6b3d1);
        for (let i = 0; i < this.nRock; i++) {
            geos.push(tracker.track(asteroidGeometry(rng.int(1, 1 << 30), high ? 5 : 3)));
            mats.push(this.rockMat);
        }
        for (let i = 0; i < ICE_N; i++) {
            geos.push(tracker.track(iceGeometry(rng.int(1, 1 << 30))));
            mats.push(iceMat);
        }
        for (let i = 0; i < DEBRIS_N; i++) {
            geos.push(tracker.track(debrisGeometry(i, rng.int(1, 1 << 30))));
            mats.push(metalMat);
        }
        geos.push(tracker.track(trussGeometry()));
        mats.push(metalMat);
        geos.push(tracker.track(asteroidGeometry(rng.int(1, 1 << 30), high ? 4 : 3, 1)));
        mats.push(meteorMat);

        // Per obstacle: bucket, tumble axis, tint.
        const obs = opts.voyage.obstacles;
        const n = obs.length;
        this.bucketOf = new Uint8Array(n);
        this.axes = new Float32Array(n * 4);
        this.tints = new Float32Array(n * 3);
        const keys = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            const o = obs[i];
            keys[i] = o.s;
            this.bucketOf[i] = this.bucketFor(o.kind, o.seed);
            const r = mulberry32(o.seed);
            const z = r.range(-1, 1);
            const a = r.range(0, Math.PI * 2);
            const sr = Math.sqrt(1 - z * z);
            this.axes[i * 4] = sr * Math.cos(a);
            this.axes[i * 4 + 1] = sr * Math.sin(a);
            this.axes[i * 4 + 2] = z;
            this.axes[i * 4 + 3] = r.range(0, Math.PI * 2);
            // Rocks a little lighter than their bare albedo: what can hit the ship must read against
            // the sky (the far props stay darker). Each one a mineral of its own (ROCK_ALBEDO).
            const rocky = o.kind === "rock" || o.kind === "boulder";
            const b = rocky ? r.range(1.1, 1.6) : r.range(0.8, 1.25);
            const tone = rocky ? ROCK_ALBEDO[r.int(0, ROCK_ALBEDO.length - 1)] : NEUTRAL;
            this.tints[i * 3] = b * tone[0];
            this.tints[i * 3 + 1] = b * tone[1];
            this.tints[i * 3 + 2] = b * tone[2];
        }
        this.win = new ViewWindow(keys);
        this.props = this.buildProps(seed);
        this.propWin = new ViewWindow(this.props.s);

        // Capacities: the densest window of each bucket, obstacles plus props.
        for (let b = 0; b < nBuckets; b++) {
            const os: number[] = [];
            for (let i = 0; i < n; i++) if (this.bucketOf[i] === b) os.push(keys[i]);
            const ps: number[] = [];
            for (let i = 0; i < this.props.s.length; i++) if (this.props.bucket[i] === b) ps.push(this.props.s[i]);
            const cap = maxInWindow(os, VIEW_AHEAD + VIEW_BEHIND) + maxInWindow(ps, PROP_AHEAD + PROP_BEHIND) + 2;
            const inst = new Instanced(geos[b], mats[b], cap, true);
            inst.mesh.name = `voyage-hazard-${b}`;
            this.buckets.push(inst);
            this.group.add(inst.mesh);
        }
    }

    private bucketFor(kind: Obstacle["kind"], seed: number): number {
        switch (kind) {
            case "ice":
                return this.bIce + (seed % ICE_N);
            case "debris":
                return this.bDebris + (seed % DEBRIS_N);
            case "beam":
                return this.bBeam;
            case "meteor":
                return this.bMeteor;
            default:
                return seed % this.nRock;
        }
    }

    /** View-only rocks, wreckage and ice beyond the disc, per sector, clear of the track. */
    private buildProps(seed: number): Props {
        const rng = mulberry32(seed ^ 0x5ce7e1d);
        const track = this.track;
        const f = newFrame();
        const g = newFrame();
        const out: { s: number; b: number; x: number; y: number; z: number; sc: number; ax: number[]; spin: number; ph: number; tint: number[] }[] = [];
        // Spacing (u) and the mix per sector: departure, nebula, belt, wreck, comets, arrival.
        const spacing = [22, 28, 9, 11, 15, 26];
        const sectors = this.voyage.sectors;
        const end = this.voyage.gateS - 220;
        for (let si = 0; si < sectors.length; si++) {
            const sec = sectors[si];
            for (let s = sec.s0 + 10; s < Math.min(sec.s1, end); s += spacing[si] * rng.range(0.5, 1.5)) {
                let kind: "rock" | "ice" | "debris" | "beam" = "rock";
                const k = rng.next();
                if (si === 3) kind = k < 0.55 ? "debris" : k < 0.8 ? "beam" : "rock";
                else if (si === 4) kind = k < 0.7 ? "ice" : "rock";
                let sc = kind === "rock" ? 1.5 + rng.next() ** 2 * (si === 2 ? 16 : 9) : kind === "ice" ? 1.5 + rng.next() ** 2 * 6 : 1.4 + rng.next() * 4.5;
                if (si === 2 && rng.next() < 0.04) sc = 25 + rng.next() * 20; // huge belt boulders
                const reach = sc * (kind === "beam" ? 3.4 : 1.35);
                // Well clear of the disc (never mistaken for a hazard); the big ones further out.
                const R = TRACK_RADIUS + CLEAR + reach * 1.6 + rng.next() ** 1.6 * (si === 2 ? 110 : 150);
                const a = rng.range(0, Math.PI * 2);
                track.frameAt(s, f);
                const ds = rng.range(-4, 4);
                const x = f.px + (f.rx * Math.cos(a) + f.ux * Math.sin(a)) * R + f.tx * ds;
                const y = f.py + (f.ry * Math.cos(a) + f.uy * Math.sin(a)) * R + f.ty * ds;
                const z = f.pz + (f.rz * Math.cos(a) + f.uz * Math.sin(a)) * R + f.tz * ds;
                // Keep clear of the track everywhere nearby (curves bring other stretches closer).
                let clear = true;
                for (let d = -300; d <= 300 && clear; d += 15) {
                    track.frameAt(s + d, g);
                    if (Math.hypot(x - g.px, y - g.py, z - g.pz) < TRACK_RADIUS + CLEAR + reach) clear = false;
                }
                if (!clear) continue;
                const az = rng.range(-1, 1);
                const aa = rng.range(0, Math.PI * 2);
                const ar = Math.sqrt(1 - az * az);
                const b = kind === "ice" ? this.bIce + rng.int(0, ICE_N - 1) : kind === "debris" ? this.bDebris + rng.int(0, DEBRIS_N - 1) : kind === "beam" ? this.bBeam : rng.int(0, this.nRock - 1);
                // A little darker than the hazards, so what can hit the ship stands out.
                const br = rng.range(0.55, 0.85);
                // (Tone from the brightness draw: the props' layout stays the same for a seed.)
                const tone = ROCK_ALBEDO[Math.floor(br * 9973) % ROCK_ALBEDO.length];
                out.push({
                    s,
                    b,
                    x,
                    y,
                    z,
                    sc,
                    ax: [ar * Math.cos(aa), ar * Math.sin(aa), az],
                    spin: rng.range(0.02, 0.15) * (kind === "debris" ? 3 : 1) / Math.sqrt(sc),
                    ph: rng.range(0, Math.PI * 2),
                    // Belt rocks warmer; far ice a deeper blue (a pale one read as a ghost in the haze).
                    tint: kind === "ice" ? [br * 0.5, br * 0.72, br * 0.95] : kind === "rock" ? [br * tone[0], br * tone[1], br * tone[2]] : [br, br, br],
                });
            }
        }
        out.sort((p, q) => p.s - q.s);
        const n = out.length;
        const props: Props = {
            s: new Float64Array(n),
            bucket: new Uint8Array(n),
            pos: new Float32Array(n * 3),
            axis: new Float32Array(n * 3),
            spin: new Float32Array(n),
            phase: new Float32Array(n),
            scale: new Float32Array(n),
            tint: new Float32Array(n * 3),
        };
        for (let i = 0; i < n; i++) {
            const p = out[i];
            props.s[i] = p.s;
            props.bucket[i] = p.b;
            props.pos.set([p.x, p.y, p.z], i * 3);
            props.axis.set(p.ax, i * 3);
            props.spin[i] = p.spin;
            props.phase[i] = p.ph;
            props.scale[i] = p.sc;
            props.tint.set(p.tint, i * 3);
        }
        return props;
    }

    /** World position of an obstacle at voyage time t, into out. */
    obstacleWorld(o: Obstacle, t: number, out: THREE.Vector3): THREE.Vector3 {
        const f = this.track.frameAt(o.s, this.f);
        const p = obstaclePos(o, t, this.p2);
        return out.set(f.px + f.rx * p.x + f.ux * p.y, f.py + f.ry * p.x + f.uy * p.y, f.pz + f.rz * p.x + f.uz * p.y);
    }

    /**
     * Write every visible obstacle and prop for the render time tR (ship at arc length sR), and the
     * meteors' trails and glows into the billboards. `time` drives the props' slow tumble. With the
     * camera position, what lies beyond the fog is left out (and far props scale in by distance).
     */
    update(sim: Sim, tR: number, sR: number, time: number, bb: Billboards, cam: THREE.Vector3 | null = null): void {
        const fogEnd = this.fog.value.z;
        const fogEnd2 = fogEnd * fogEnd;
        const B = this.buckets;
        for (let i = 0; i < B.length; i++) B[i].begin();
        const obs = this.voyage.obstacles;
        const struck = sim.struck;
        const f = this.f;
        const m = this.m;
        const e = m.elements;
        this.win.update(sR - VIEW_BEHIND, sR + VIEW_AHEAD);
        for (let i = this.win.lo; i < this.win.hi; i++) {
            if (struck[i]) continue;
            const o = obs[i];
            this.track.frameAt(o.s, f);
            const p = obstaclePos(o, tR, this.p2);
            const wx = f.px + f.rx * p.x + f.ux * p.y;
            const wy = f.py + f.ry * p.x + f.uy * p.y;
            const wz = f.pz + f.rz * p.x + f.uz * p.y;
            if (cam && (wx - cam.x) ** 2 + (wy - cam.y) ** 2 + (wz - cam.z) ** 2 > fogEnd2) continue;
            let em = emergeScale(o.s - sR);
            // Once fully past the ship (no hit possible any more), shrink away before reaching the
            // camera: a rock between the ship and the lens reads as a collision that did not happen.
            const passed = sR - o.s - o.r - PASS_CLEAR;
            if (passed > 0) {
                const k = 1 - passed / PASS_FADE;
                if (k <= 0) continue;
                em *= k;
            }
            const b = this.bucketOf[i];
            this.c.setRGB(this.tints[i * 3], this.tints[i * 3 + 1], this.tints[i * 3 + 2]);
            if (o.kind === "beam") {
                // Truss along the segment, rolling about its own axis.
                const ca = Math.cos(o.angle);
                const sa = Math.sin(o.angle);
                const Xx = f.rx * ca + f.ux * sa;
                const Xy = f.ry * ca + f.uy * sa;
                const Xz = f.rz * ca + f.uz * sa;
                // Y = tangent, Z = X x Y; then roll (Y, Z) by the spin.
                const Zx = Xy * f.tz - Xz * f.ty;
                const Zy = Xz * f.tx - Xx * f.tz;
                const Zz = Xx * f.ty - Xy * f.tx;
                const roll = this.axes[i * 4 + 3] + o.spin * tR;
                const cr = Math.cos(roll);
                const sr = Math.sin(roll);
                const hl = (o.len + o.r * 0.8) * em;
                const hw = o.r * VIS.beam * em;
                e[0] = Xx * hl;
                e[1] = Xy * hl;
                e[2] = Xz * hl;
                e[3] = 0;
                e[4] = (f.tx * cr + Zx * sr) * hw;
                e[5] = (f.ty * cr + Zy * sr) * hw;
                e[6] = (f.tz * cr + Zz * sr) * hw;
                e[7] = 0;
                e[8] = (Zx * cr - f.tx * sr) * hw;
                e[9] = (Zy * cr - f.ty * sr) * hw;
                e[10] = (Zz * cr - f.tz * sr) * hw;
                e[11] = 0;
                e[12] = wx;
                e[13] = wy;
                e[14] = wz;
                e[15] = 1;
                B[b].push(m, this.c);
                // Warning lights blinking at both ends: a beam across the track is a hazard.
                const blink = (time * 1.6 + this.axes[i * 4 + 3]) % 1 < 0.5 ? 1 : 0.25;
                const k = blink * em;
                for (let sgn = -1; sgn <= 1; sgn += 2) {
                    bb.glow(wx + Xx * o.len * sgn, wy + Xy * o.len * sgn, wz + Xz * o.len * sgn, 0.9 + o.r * 0.5, 2.6 * k, 1.1 * k, 0.15 * k);
                }
                continue;
            }
            const sc = o.r * VIS[o.kind] * em;
            this.ax.set(this.axes[i * 4], this.axes[i * 4 + 1], this.axes[i * 4 + 2]);
            this.q.setFromAxisAngle(this.ax, this.axes[i * 4 + 3] + o.spin * tR * (o.kind === "meteor" ? 2.5 : 1));
            m.compose(this.v.set(wx, wy, wz), this.q, this.sc.set(sc, sc, sc));
            B[b].push(m, this.c);
            if (o.kind === "meteor") {
                // Burning trail opposite to its motion across the track, and a hot head glow.
                const vx = f.rx * o.vx + f.ux * o.vy;
                const vy = f.ry * o.vx + f.uy * o.vy;
                const vz = f.rz * o.vx + f.uz * o.vy;
                const vl = Math.hypot(vx, vy, vz) || 1;
                const len = 8 + 1.6 * vl;
                bb.streak(wx, wy, wz, (-vx / vl) * len, (-vy / vl) * len, (-vz / vl) * len, o.r * 1.7, 1.5, 0.45, 0.1, 1);
                bb.streak(wx, wy, wz, (-vx / vl) * len * 0.4, (-vy / vl) * len * 0.4, (-vz / vl) * len * 0.4, o.r * 0.7, 2.2, 1.5, 0.8, 1);
                bb.glow(wx, wy, wz, o.r * 3.2, 1.2, 0.5, 0.18);
            }
        }

        // Far props.
        const P = this.props;
        this.propWin.update(sR - PROP_BEHIND, sR + PROP_AHEAD);
        const cz = this.clearZone;
        for (let i = this.propWin.lo; i < this.propWin.hi; i++) {
            const b = P.bucket[i];
            let clear = 1;
            if (cz.w > 0) {
                // Shrink away (not pop) as the zone closes in: gone once it touches the zone.
                const reach = cz.w + P.scale[i] * (b === this.bBeam ? 3.4 : 1.35);
                const dx = P.pos[i * 3] - cz.x;
                const dy = P.pos[i * 3 + 1] - cz.y;
                const dz = P.pos[i * 3 + 2] - cz.z;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 < (reach + CLEAR_FADE) * (reach + CLEAR_FADE)) {
                    clear = (Math.sqrt(d2) - reach) / CLEAR_FADE;
                    if (clear <= 0) continue;
                }
            }
            let em = emergeScale(P.s[i] - sR - 40);
            if (cam) {
                const d = Math.hypot(P.pos[i * 3] - cam.x, P.pos[i * 3 + 1] - cam.y, P.pos[i * 3 + 2] - cam.z) - P.scale[i];
                if (d > fogEnd) continue;
                em = Math.min(em, EMERGE_MIN + (1 - EMERGE_MIN) * (1 - smoothstep(fogEnd - EMERGE_LEN, fogEnd, d)));
            }
            const sc = P.scale[i] * clear * em;
            this.ax.set(P.axis[i * 3], P.axis[i * 3 + 1], P.axis[i * 3 + 2]);
            this.q.setFromAxisAngle(this.ax, P.phase[i] + P.spin[i] * time);
            if (b === this.bBeam) this.sc.set(sc * 3, sc * 0.4, sc * 0.4);
            else this.sc.set(sc, sc, sc);
            m.compose(this.v.set(P.pos[i * 3], P.pos[i * 3 + 1], P.pos[i * 3 + 2]), this.q, this.sc);
            this.c.setRGB(P.tint[i * 3], P.tint[i * 3 + 1], P.tint[i * 3 + 2]);
            B[b].push(m, this.c);
        }
        for (let i = 0; i < B.length; i++) B[i].end();
    }

    /** Forget the window position (after a jump back such as Retry). */
    reset(): void {
        this.win.reset();
        this.propWin.reset();
    }
}
