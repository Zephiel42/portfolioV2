// The voyage's view-only set pieces: the "fantastic stuff" beyond the track and the Ferris easter egg.
// Placement is setPlan.ts (pure, tested: everything stays clear of the flyable disc), the shapes are
// setPieceGeometry.ts. Nothing here collides or touches the simulation.
//
//   departure  Ferris the Rust crab on his little rust-red moon (a gear-shaped crater, a flag with a
//              gear), waving his claw as the ship flies past
//   nebula     cyan-glowing jellyfish-like creatures pulsing in the gas (additive shader, tentacles waving
//              in the vertex shader), an ancient stone ring turning slowly around the track with
//              glowing gold runes and a lambda keystone, a black monolith beside it with motes of light
//   belt       crystal-encrusted asteroids tumbling slowly (crystals glow in their own colours), and
//              the Go gopher in a space suit (easter egg), drifting and turning, waving an arm
//   wreck      two derelict cruisers, the hero wrecks (amber running lights, flickering windows and
//              lit decks, failing red beacons, white emergency strobes, electrical arcs at the torn
//              break: the second one seen broadside), a dead satellite
//              tumbling with its blinking light, a sheared ring-station segment sparking at its torn
//              ends, and cargo containers drifting and tumbling (instanced)
//   comets     an icy nucleus venting geysers (glow puffs streaming out of its vents) inside a faint coma
//   arrival    a blue whale carrying shipping containers (easter egg), flapping its tail as it glides
//
// Each piece is one merged mesh (Ferris: a body and two claws), drawn only while the ship is within its
// stretch of the voyage; the lit materials use a reduced fog scale so the big pieces loom out of the
// fog from further away than the hazards. Lights, sparks and geysers go through the Billboards.
// update() is allocation free; every geometry and material is tracked for disposal.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { mulberry32 } from "../sim/rng";
import type { Track, TrackFrame, Voyage } from "../sim/types";
import type { Billboards } from "./Billboards";
import { Instanced } from "./Instanced";
import { FERRIS_CLEARANCE, FERRIS_PORTRAIT, MOON_R, FERRIS_H, placePiece, planSetPieces, scatterContainers, type ContainerField, type PlacedPiece, type SetPieceId } from "./setPlan";
import {
    FERRIS_SHOULDER,
    GOPHER_SHOULDER,
    WHALE_TAIL,
    cargoContainer,
    cometNucleus,
    crystalAsteroid,
    deadSatellite,
    derelictCruiser,
    ferrisBody,
    ferrisClaw,
    ferrisFlag,
    gopherArm,
    gopherBody,
    jellyfish,
    markers,
    monolith,
    planetoid,
    ringSegment,
    stoneRing,
    whaleBody,
    whaleTail,
} from "./setPieceGeometry";
import { FOG_PARS, patchLit, type VoyageUniforms } from "./shaders";
import { ViewWindow, maxInWindow } from "./windowing";

/** Screens narrower than this (width / height) use Ferris's portrait placement (setPlan). */
const PORTRAIT_ASPECT = 0.9;
/** Fog distance scale of the set pieces (< 1: they show from further away than the hazards). */
const FOG_SCALE = 0.55;
/** A piece is drawn from this far before its arc length (plus its radius)... */
const SHOW_AHEAD = 0.95 * (245 / FOG_SCALE);
/** ...until this far after it (plus its radius). */
const SHOW_BEHIND = 90;
/**
 * Radius of the stone ring (centre line of its blocks, u): a set piece that frames the corridor, its
 * inner faces 12.6 u off the disc.
 */
const RING_R = 22;
/** Ferris's scale (model units to u): the model is about 4.6 units from feet to claws. */
const FERRIS_SCALE = FERRIS_H / 4.6;
/** Easter-egg scales (model units to u): the gopher about 9 u tall, the whale about 28 u long. */
const GOPHER_SCALE = 1.9;
const WHALE_SCALE = 3;

/** Container paints (linear albedo over the light grey model). */
const CONTAINER_PAINT: readonly (readonly [number, number, number])[] = [
    [0.55, 0.08, 0.04],
    [0.05, 0.16, 0.42],
    [0.62, 0.42, 0.04],
    [0.05, 0.3, 0.24],
    [0.8, 0.8, 0.78],
    [0.62, 0.18, 0.03],
];

const JELLY_VERT = /* glsl */ `
attribute float aPart;
attribute float aT;
uniform float uTime;
uniform float uPhase;
varying float vPart;
varying float vT;
varying vec3 vN;
varying vec3 vView;
varying vec3 vObj;
void main() {
    float t = uTime * 0.9 + uPhase;
    float pulse = sin(t * 1.7);
    vec3 p = position;
    if (aPart < 0.5 || aPart > 2.5) {
        // Bell: the rim contracts and relaxes, the dome bobs.
        float rim = clamp(aT, 0.0, 1.0);
        p.xz *= 1.0 + 0.13 * pulse * rim;
        p.y *= 1.0 - 0.06 * pulse;
    } else {
        // Tentacles and arms: waves running down them, growing towards the tips.
        float k = aT * aT;
        float sway = aPart > 1.5 ? 0.5 : 0.36;
        p.x += sin(aT * 6.0 - t * 2.1 + position.z * 3.0) * sway * k;
        p.z += cos(aT * 5.0 - t * 1.7 + position.x * 3.0) * sway * k;
        p.y += 0.12 * pulse * (1.0 - aT);
        p.xz *= 1.0 + 0.1 * pulse * (1.0 - aT);
    }
    vPart = aPart;
    vT = aT;
    vObj = p;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
}
`;

const JELLY_FRAG = /* glsl */ `
${FOG_PARS}
uniform float uTime;
uniform float uPhase;
uniform vec3 uColA;
uniform vec3 uColB;
uniform float uGain;
uniform float uFogScale;
varying float vPart;
varying float vT;
varying vec3 vN;
varying vec3 vView;
varying vec3 vObj;
void main() {
    float t = uTime * 0.9 + uPhase;
    vec3 V = normalize(-vView);
    float fres = pow(1.0 - abs(dot(normalize(vN), V)), 2.0);
    vec3 c;
    if (vPart < 0.5) {
        // Bell: a fresnel glow, radial canals and a bright rim.
        float canals = pow(0.5 + 0.5 * cos(atan(vObj.z, vObj.x) * 8.0), 6.0);
        float rim = smoothstep(0.75, 1.0, vT);
        c = mix(uColA, uColB, fres) * (0.12 + 1.1 * fres) + uColB * (0.25 * canals * vT + 0.9 * rim);
        c *= 0.85 + 0.3 * sin(t * 1.7);
    } else if (vPart > 2.5) {
        c = uColB * 0.5;
    } else {
        // Light pulses running down the tentacles.
        float run = 0.55 + 0.45 * sin(vT * 22.0 - t * 4.0);
        c = mix(uColB, uColA, vT) * run * (1.0 - vT * 0.8) * (vPart > 1.5 ? 0.7 : 0.9);
    }
    c *= uGain * (1.0 - voyageFog(length(vView) * uFogScale));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

/** Ferris's soft contact shadow: a dark radial blot on the ground, fading with the fog. */
const SHADOW_VERT = /* glsl */ `
varying vec2 vP;
varying float vDist;
void main() {
    vP = position.xy;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vDist = length(w.xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SHADOW_FRAG = /* glsl */ `
${FOG_PARS}
uniform float uFogScale;
varying vec2 vP;
varying float vDist;
void main() {
    float r = length(vP);
    float a = 0.62 * (1.0 - smoothstep(0.25, 1.0, r)) * (1.0 - voyageFog(vDist * uFogScale));
    gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}
`;

interface Piece {
    readonly id: SetPieceId;
    readonly obj: THREE.Object3D;
    readonly place: PlacedPiece;
    /** Visible stretch (arc length). */
    readonly s0: number;
    readonly s1: number;
    /** Base orientation (as the ship passes), tumble axis and rate (rad/s; 0 = static), pass time (s). */
    readonly q0: THREE.Quaternion;
    readonly axis: THREE.Vector3;
    readonly spin: number;
    readonly tPass: number;
    /** Light markers in the object's local frame (x, y, z triplets). */
    readonly marks: readonly number[];
}

/** Rotation whose basis is the track frame: x = right, y = up, z = backwards (towards the ship). */
function frameQuat(f: TrackFrame, out: THREE.Quaternion): THREE.Quaternion {
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(f.rx, f.ry, f.rz), new THREE.Vector3(f.ux, f.uy, f.uz), new THREE.Vector3(-f.tx, -f.ty, -f.tz));
    return out.setFromRotationMatrix(m);
}

/** Cheap hash of an integer in [0, 1) (flicker of sparks and lights). */
function hash1(n: number): number {
    let h = Math.imul(n | 0, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
}

export class SetPieces {
    readonly group = new THREE.Group();
    private readonly pieces: Piece[] = [];
    private readonly jellyMats: THREE.ShaderMaterial[] = [];
    private readonly containers: ContainerField;
    private readonly containerWin: ViewWindow;
    private readonly containerMesh: Instanced;
    private readonly ferris: THREE.Group;
    private readonly ferrisBody: THREE.Mesh;
    private readonly clawR: THREE.Mesh;
    private readonly clawL: THREE.Mesh;
    private readonly vents: Float32Array;
    private readonly high: boolean;
    /** Ferris's moon: its landscape and portrait positions (world xyz, xyz), and its group. */
    private readonly ferrisAt = new Float64Array(6);
    private ferrisGroup: THREE.Object3D | null = null;
    /** Easter eggs' moving parts (set when built). */
    private gopherWave: THREE.Mesh | null = null;
    private whaleFlukes: THREE.Mesh | null = null;

    private readonly m = new THREE.Matrix4();
    private readonly q = new THREE.Quaternion();
    private readonly v = new THREE.Vector3();
    private readonly w = new THREE.Vector3();
    private readonly sc = new THREE.Vector3();
    private readonly c = new THREE.Color();
    private readonly eul = new THREE.Euler();

    constructor(
        tracker: ResourceTracker,
        U: VoyageUniforms,
        voyage: Voyage,
        track: Track,
        quality: "high" | "low",
    ) {
        const high = quality === "high";
        this.high = high;
        const seed = voyage.seed;
        const rng = mulberry32(seed ^ 0x5e7b1ece);
        const white = new THREE.Vector3(1, 1, 1);
        // Every lit set piece has a procedural surface (burnt, grimy plating; weathered stone; dirty ice)
        // through shaders.patchLit's `detail`, only a thin rim, and a self-light floor (`lift`): their
        // night sides are dark shapes, never pure black cut-outs of the sky.
        const metal = tracker.track(
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.5, envMapIntensity: 1.1 }), U, {
                key: "set-metal",
                rim: 0.45,
                fleck: 2.6,
                fleckAlbedo: true,
                flicker: true,
                fleckColor: white,
                fogScale: FOG_SCALE,
                detail: [0.22, 0.25],
                ownTint: true,
                lift: 0.12,
                sunRim: 0.3,
            }),
        );
        const stone = tracker.track(
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05, envMapIntensity: 0.7 }), U, {
                key: "set-stone",
                rim: 0.35,
                fleck: 3.2,
                fleckAlbedo: true,
                fleckColor: white,
                fogScale: FOG_SCALE,
                detail: [0.55, 0.3],
                ownTint: true,
                lift: 0.08,
            }),
        );
        // Ferris's moon: dusty rust regolith, a warm terminator (no cool fresnel: it read as a bubble).
        const moonMat = tracker.track(
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0, envMapIntensity: 0.35 }), U, {
                key: "set-moon",
                fogScale: FOG_SCALE,
                detail: [3.2, 0.035],
                ownTint: true,
                lift: 0.07,
                // A warm rim on its sun side: far off in the haze it still reads as a lit sphere.
                sunRim: 0.45,
            }),
        );
        const ice = tracker.track(
            // Clamped: brighter ice blew out under the bloom into a white blob.
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, envMapIntensity: 0.6 }), U, {
                key: "set-ice",
                rim: 0.3,
                fogScale: FOG_SCALE,
                detail: [0.16, 0.6],
                ownTint: true,
                lift: 0.05,
            }),
        );
        const toy = tracker.track(
            // Ferris: a little self-glow (fleck) so he reads against space, but mostly lit, so he is shaded.
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0, envMapIntensity: 0.9 }), U, {
                key: "set-toy",
                rim: 0.2,
                fleck: 1.1,
                fleckAlbedo: true,
                fleckColor: white,
                fogScale: FOG_SCALE,
                lift: 0.04,
            }),
        );

        const plan = planSetPieces(track);
        const sph = high ? 24 : 16;
        this.ferris = new THREE.Group();
        this.ferrisBody = new THREE.Mesh(tracker.track(ferrisBody(sph)), toy);
        this.clawR = new THREE.Mesh(tracker.track(ferrisClaw(1, sph)), toy);
        this.clawL = new THREE.Mesh(tracker.track(ferrisClaw(-1, sph)), toy);
        this.clawR.position.set(FERRIS_SHOULDER[0], FERRIS_SHOULDER[1], FERRIS_SHOULDER[2]);
        this.clawL.position.set(-FERRIS_SHOULDER[0], FERRIS_SHOULDER[1], FERRIS_SHOULDER[2]);
        this.ferrisBody.add(this.clawR, this.clawL);
        // Contact shadow under his feet (on the ground, so it does not bounce with him).
        const shadow = new THREE.Mesh(
            tracker.track(new THREE.CircleGeometry(1, 24)),
            tracker.track(
                new THREE.ShaderMaterial({
                    vertexShader: SHADOW_VERT,
                    fragmentShader: SHADOW_FRAG,
                    transparent: true,
                    depthWrite: false,
                    uniforms: { uSkyA: U.uSkyA, uSkyB: U.uSkyB, uSkyMix: U.uSkyMix, uFog: U.uFog, uFogTint: U.uFogTint, uFlash: U.uFlash, uFogScale: { value: FOG_SCALE } },
                }),
            ),
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.06;
        shadow.scale.set(3.1, 2.2, 1);
        shadow.renderOrder = 2;
        this.ferris.add(this.ferrisBody, shadow);
        let ventDirs: number[] = [];
        let cruiserGeo: THREE.BufferGeometry | null = null;

        for (const pl of plan) {
            let obj: THREE.Object3D;
            const q0 = frameQuat(pl.frame, new THREE.Quaternion());
            const axis = new THREE.Vector3(0, 1, 0);
            let spin = 0;
            let marks: readonly number[] = [];
            switch (pl.id) {
                case "ferris": {
                    // The moon, and Ferris standing on its top, leaning a little towards the ship.
                    // Rough regolith (the glossy toy finish read as a soap bubble).
                    const moon = new THREE.Mesh(tracker.track(planetoid(seed ^ 0xfe7215, high ? 5 : 4)), moonMat);
                    moon.scale.setScalar(MOON_R);
                    const flag = new THREE.Mesh(tracker.track(ferrisFlag()), toy);
                    const grp = new THREE.Group();
                    grp.add(moon, this.ferris, flag);
                    const lean = 0.32;
                    this.ferris.position.set(0, Math.cos(lean) * MOON_R * 0.985, Math.sin(lean) * MOON_R * 0.985);
                    // Turned a little towards the track (on his right) and the ship.
                    this.ferris.rotation.set(lean, 0.45, 0);
                    this.ferris.scale.setScalar(FERRIS_SCALE);
                    // The flag stands behind him, on the far side from the track.
                    const fa = -0.42;
                    flag.position.set(Math.sin(fa) * MOON_R * 0.98, Math.cos(fa) * MOON_R * 0.98, -1.5);
                    flag.rotation.set(0, 0.5, -fa, "ZYX");
                    obj = grp;
                    this.ferrisGroup = grp;
                    const alt = placePiece(track, FERRIS_PORTRAIT, FERRIS_CLEARANCE);
                    this.ferrisAt.set([pl.px, pl.py, pl.pz, alt.px, alt.py, alt.pz]);
                    break;
                }
                case "jellyA":
                case "jellyB":
                case "jellyC": {
                    const k = pl.id === "jellyA" ? 0 : pl.id === "jellyB" ? 1 : 2;
                    const mat = tracker.track(
                        new THREE.ShaderMaterial({
                            vertexShader: JELLY_VERT,
                            fragmentShader: JELLY_FRAG,
                            transparent: true,
                            depthWrite: false,
                            blending: THREE.AdditiveBlending,
                            side: THREE.DoubleSide,
                            uniforms: {
                                uSkyA: U.uSkyA,
                                uSkyB: U.uSkyB,
                                uSkyMix: U.uSkyMix,
                                uFog: U.uFog,
                                uFogTint: U.uFogTint,
                                uFlash: U.uFlash,
                                uTime: U.uTime,
                                uPhase: { value: k * 2.1 },
                                // Cyan bioluminescence (one with a violet heart): they pop against the pink gas.
                                uColA: { value: k === 1 ? new THREE.Color(0.35, 0.3, 1) : new THREE.Color(0.05, 0.8, 0.9) },
                                uColB: { value: k === 1 ? new THREE.Color(0.55, 0.95, 1) : new THREE.Color(0.65, 1, 0.98) },
                                uGain: { value: 1.35 },
                                uFogScale: { value: 0.42 },
                            },
                        }),
                    );
                    this.jellyMats.push(mat);
                    const mesh = new THREE.Mesh(tracker.track(jellyfish(seed + k * 77, high ? 14 : 8)), mat);
                    mesh.scale.setScalar(pl.radius / 3.2);
                    mesh.renderOrder = 5;
                    obj = mesh;
                    // Swimming "up" and tilted towards the track.
                    q0.multiply(this.q.setFromEuler(new THREE.Euler(rng.range(-0.5, 0.5), 0, (pl.x > 0 ? 1 : -1) * rng.range(0.2, 0.5))));
                    spin = 0.12;
                    break;
                }
                case "arch": {
                    const g = tracker.track(stoneRing(seed ^ 0xa4c, RING_R));
                    marks = markers(g);
                    obj = new THREE.Mesh(g, stone);
                    axis.set(0, 0, 1);
                    spin = 0.045;
                    break;
                }
                case "monolith": {
                    obj = new THREE.Mesh(tracker.track(monolith(seed ^ 0x2001)), metal);
                    // Its broad face towards the ship, turned a little.
                    q0.multiply(this.q.setFromEuler(new THREE.Euler(0, 0.35, 0.06)));
                    marks = [0, 9.5, 0];
                    break;
                }
                case "crystalA":
                case "crystalB": {
                    const R = pl.id === "crystalA" ? 13 : 8;
                    obj = new THREE.Mesh(tracker.track(crystalAsteroid(seed ^ (pl.id === "crystalA" ? 0xc1 : 0xc2), R, high ? 4 : 3)), stone);
                    axis.set(rng.range(-1, 1), 1, rng.range(-1, 1)).normalize();
                    spin = rng.range(0.05, 0.09);
                    break;
                }
                case "cruiser":
                case "cruiserB": {
                    // One hull geometry for both wrecks.
                    cruiserGeo ??= tracker.track(derelictCruiser(seed ^ 0xc7a5, !high));
                    marks = markers(cruiserGeo);
                    obj = new THREE.Mesh(cruiserGeo, metal);
                    if (pl.id === "cruiser") {
                        // Bow ahead (local -z is ahead), listing and yawed a little off the track's line.
                        q0.multiply(this.q.setFromEuler(new THREE.Euler(0.06, 0.22, 0.38)));
                    } else {
                        // Broadside, three-quarters from behind: its long flank, the torn break and the
                        // engine block drifting off read as a ship (end-on it was a ghostly ring).
                        q0.multiply(this.q.setFromEuler(new THREE.Euler(-0.18, Math.PI / 2 + 0.35, -0.45)));
                        axis.set(0.2, 0.1, 1).normalize();
                        spin = 0.01;
                    }
                    break;
                }
                case "satellite": {
                    const g = tracker.track(deadSatellite(seed ^ 0x5a7));
                    marks = markers(g);
                    obj = new THREE.Mesh(g, metal);
                    axis.set(0.3, 0.2, 1).normalize();
                    spin = 0.06;
                    q0.multiply(this.q.setFromEuler(new THREE.Euler(0.5, 0.8, 0.2)));
                    break;
                }
                case "ringSegment": {
                    const g = tracker.track(ringSegment(seed ^ 0x2196, !high));
                    marks = markers(g);
                    obj = new THREE.Mesh(g, metal);
                    // Its plane faces the ship, tilted, so the arc reads as part of a ring.
                    q0.multiply(this.q.setFromEuler(new THREE.Euler(0.45, -0.35, 0.6)));
                    axis.set(0, 0, 1);
                    spin = 0.012;
                    break;
                }
                case "gopher": {
                    const body = new THREE.Mesh(tracker.track(gopherBody(sph)), toy);
                    const arm = new THREE.Mesh(tracker.track(gopherArm(sph)), toy);
                    arm.position.set(GOPHER_SHOULDER[0], GOPHER_SHOULDER[1], GOPHER_SHOULDER[2]);
                    body.add(arm);
                    this.gopherWave = arm;
                    body.scale.setScalar(GOPHER_SCALE);
                    obj = body;
                    // Facing the ship, turned a little towards the lane (on his left), leaning back.
                    q0.multiply(this.q.setFromEuler(new THREE.Euler(-0.15, -0.35, 0.12)));
                    break;
                }
                case "whale": {
                    const body = new THREE.Mesh(tracker.track(whaleBody(sph)), toy);
                    const tail = new THREE.Mesh(tracker.track(whaleTail(sph)), toy);
                    tail.position.set(WHALE_TAIL[0], WHALE_TAIL[1], WHALE_TAIL[2]);
                    body.add(tail);
                    this.whaleFlukes = tail;
                    body.scale.setScalar(WHALE_SCALE);
                    obj = body;
                    // Its side towards the ship (three-quarters), head towards the lane.
                    q0.multiply(this.q.setFromEuler(new THREE.Euler(0.12, 0.5, -0.06)));
                    break;
                }
                case "nucleus": {
                    const R = 22;
                    obj = new THREE.Mesh(tracker.track(cometNucleus(seed ^ 0xc0e7, R, high ? 4 : 3)), ice);
                    axis.set(0.2, 1, 0.1).normalize();
                    spin = 0.025;
                    // Vents: mostly on the side facing the track and up (local directions).
                    ventDirs = [-0.2, 0.9, 0.4, 0.8, 0.5, 0.3, 0.35, 0.3, 0.88, -0.6, 0.6, -0.5, 0.1, -0.3, 0.95];
                    break;
                }
            }
            obj.name = `voyage-set-${pl.id}`;
            obj.position.set(pl.px, pl.py, pl.pz);
            obj.quaternion.copy(q0);
            obj.visible = false;
            this.group.add(obj);
            this.pieces.push({
                id: pl.id,
                obj,
                place: pl,
                s0: pl.s - SHOW_AHEAD - pl.radius,
                s1: pl.s + SHOW_BEHIND + pl.radius,
                q0,
                axis,
                spin,
                tPass: pl.t,
                marks,
            });
        }
        // Vent directions, normalised, with their length.
        this.vents = new Float32Array(ventDirs.length);
        for (let i = 0; i < ventDirs.length; i += 3) {
            const l = Math.hypot(ventDirs[i], ventDirs[i + 1], ventDirs[i + 2]) || 1;
            this.vents[i] = ventDirs[i] / l;
            this.vents[i + 1] = ventDirs[i + 1] / l;
            this.vents[i + 2] = ventDirs[i + 2] / l;
        }

        // Cargo containers.
        this.containers = scatterContainers(track, voyage, high ? 24 : 12);
        this.containerWin = new ViewWindow(this.containers.s);
        const cap = maxInWindow(this.containers.s, SHOW_AHEAD + SHOW_BEHIND) + 1;
        this.containerMesh = new Instanced(tracker.track(cargoContainer()), metal, cap, true);
        this.containerMesh.mesh.name = "voyage-set-containers";
        this.group.add(this.containerMesh.mesh);
    }

    /** The screen's aspect (width / height): Ferris moves in on portrait screens so he stays in frame. */
    setAspect(aspect: number): void {
        const g = this.ferrisGroup;
        if (!g) return;
        const o = aspect < PORTRAIT_ASPECT ? 3 : 0;
        g.position.set(this.ferrisAt[o], this.ferrisAt[o + 1], this.ferrisAt[o + 2]);
    }

    /**
     * Show the pieces near the ship (arc length sR, voyage time tR), animate them and add their lights
     * to the billboards. `time` drives the idle animations; reduced motion calms Ferris and the sparks.
     */
    update(sR: number, tR: number, time: number, reducedMotion: boolean, bb: Billboards): void {
        const P = this.pieces;
        for (let i = 0; i < P.length; i++) {
            const p = P[i];
            const vis = sR >= p.s0 && sR <= p.s1;
            p.obj.visible = vis;
            if (!vis) continue;
            if (p.spin !== 0) {
                this.q.setFromAxisAngle(p.axis, p.spin * (tR - p.tPass));
                p.obj.quaternion.multiplyQuaternions(p.q0, this.q);
            }
            this.animate(p, time, reducedMotion, bb);
        }
        this.updateContainers(sR, tR);
    }

    private animate(p: Piece, time: number, rm: boolean, bb: Billboards): void {
        const o = p.obj;
        switch (p.id) {
            case "ferris": {
                // A happy wave with the right claw, a little pinch with the left, a bouncy stance.
                const k = rm ? 0.35 : 1;
                const tw = time * (rm ? 0.5 : 1);
                this.clawR.rotation.z = -0.25 + 0.5 * k * Math.sin(tw * 6.5);
                this.clawL.rotation.z = 0.12 + 0.12 * k * Math.sin(tw * 3.1 + 1);
                this.ferrisBody.position.y = 0.12 * k * Math.abs(Math.sin(tw * 3.25));
                this.ferrisBody.rotation.z = 0.07 * k * Math.sin(tw * 1.6);
                // A crab's side-step, back and forth (with reduced motion: a gentle sway).
                this.ferrisBody.position.x = 0.45 * k * Math.sin(tw * 0.9);
                // A soft orange glow behind him, so he reads against the moon and space.
                const w = this.worldOf(o, 0, MOON_R + FERRIS_H * 0.5, -1.5, this.v);
                bb.glow(w.x, w.y, w.z, FERRIS_H * 1.1, 0.18, 0.05, 0.01, FOG_SCALE);
                break;
            }
            case "jellyA":
            case "jellyB":
            case "jellyC": {
                // Drifting up and down slowly.
                const pl = p.place;
                const f = pl.frame;
                const bob = Math.sin(time * 0.35 + pl.x) * 4;
                o.position.set(pl.px + f.ux * bob, pl.py + f.uy * bob, pl.pz + f.uz * bob);
                break;
            }
            case "arch": {
                // The lambda keystone breathes in gold.
                const m = p.marks;
                const pulse = rm ? 0.6 : 0.5 + 0.5 * Math.sin(time * 2.2);
                const w = this.worldOf(o, m[0], m[1], m[2], this.v);
                bb.glow(w.x, w.y, w.z, 6, 0.6 + 1.2 * pulse, 0.35 + 0.7 * pulse, 0.06 + 0.12 * pulse, FOG_SCALE);
                break;
            }
            case "monolith": {
                // Three motes of light circling its top.
                for (let k = 0; k < 3; k++) {
                    const a = time * (0.5 + 0.13 * k) + k * 2.1;
                    const w = this.worldOf(o, Math.cos(a) * (6 + k), 7 + 2.5 * Math.sin(a * 0.7 + k), Math.sin(a) * (6 + k), this.v);
                    bb.glow(w.x, w.y, w.z, 0.7, 0.9, 1.1, 1.4, FOG_SCALE);
                }
                break;
            }
            case "cruiser":
            case "cruiserB": {
                // Red beacons (mast, keel), each failing in its own way.
                const m = p.marks;
                const salt = p.id === "cruiser" ? 0 : 977;
                for (let k = 0; k < 12 && k + 2 < m.length; k += 9) {
                    const tick = Math.floor(time * 7 + k * 13) + salt;
                    const on = rm ? 0.7 : hash1(tick + k * 101) < 0.75 ? 1 : 0.1;
                    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + k + salt);
                    const w = this.worldOf(o, m[k], m[k + 1], m[k + 2], this.v);
                    bb.glow(w.x, w.y, w.z, 2.2, 2.6 * on * pulse, 0.25 * on * pulse, 0.12 * on * pulse, FOG_SCALE);
                }
                // Severed cables arcing at the torn break (markers 1 and 2: both sides of the break).
                for (let k = 3; k <= 6 && k + 2 < m.length; k += 3) {
                    const tick = Math.floor(time * (rm ? 3 : 16)) + k * 7 + salt;
                    const h = hash1(tick);
                    if (h > 0.5) continue;
                    const kk = rm ? 0.5 : 1 - h;
                    const w = this.worldOf(o, m[k] + (hash1(tick + 3) - 0.5) * 5, m[k + 1] + (hash1(tick + 5) - 0.5) * 5, m[k + 2] + (hash1(tick + 9) - 0.5) * 3, this.v);
                    bb.glow(w.x, w.y, w.z, 1.2 + 2.2 * kk, 0.9 * kk, 1.3 * kk, 2.6 * kk, FOG_SCALE);
                }
                // Emergency strobes at the bow and on the engine block: a white double flash.
                for (let k = 12; k + 2 < m.length; k += 3) {
                    const ph = (time * 0.6 + k * 0.17 + salt * 0.001) % 1;
                    const on = rm ? 0.5 : ph < 0.04 || (ph > 0.1 && ph < 0.14) ? 1 : 0;
                    if (on <= 0) continue;
                    const w = this.worldOf(o, m[k], m[k + 1], m[k + 2], this.v);
                    bb.glow(w.x, w.y, w.z, 4, 3 * on, 3 * on, 3.3 * on, FOG_SCALE);
                }
                break;
            }
            case "satellite": {
                const m = p.marks;
                const on = rm ? 0.6 : (time * 0.8) % 1 < 0.12 ? 1 : 0;
                if (on > 0) {
                    const w = this.worldOf(o, m[0], m[1], m[2], this.v);
                    bb.glow(w.x, w.y, w.z, 1.8, 2.6 * on, 0.3 * on, 0.15 * on, FOG_SCALE);
                }
                break;
            }
            case "ringSegment": {
                // Electrical arcs crackling at the torn ends.
                const m = p.marks;
                for (let k = 0; k < m.length; k += 3) {
                    const tick = Math.floor(time * (rm ? 3 : 14)) + k * 7;
                    const h = hash1(tick);
                    if (h > 0.55) continue;
                    const kk = rm ? 0.5 : 1 - h;
                    const w = this.worldOf(o, m[k] + (hash1(tick + 3) - 0.5) * 3, m[k + 1] + (hash1(tick + 5) - 0.5) * 3, m[k + 2], this.v);
                    bb.glow(w.x, w.y, w.z, 1.5 + 2 * kk, 0.9 * kk, 1.3 * kk, 2.4 * kk, FOG_SCALE);
                }
                break;
            }
            case "nucleus":
                this.geysers(o, time, rm, bb);
                break;
            case "gopher": {
                // Waving, drifting and slowly turning in zero g (reduced motion: a gentle wave only).
                const k = rm ? 0.3 : 1;
                if (this.gopherWave) this.gopherWave.rotation.z = -0.2 + 0.55 * Math.sin(time * (rm ? 2 : 5.5));
                this.q.setFromEuler(this.eul.set(0.12 * k * Math.sin(time * 0.7), 0.35 * k * Math.sin(time * 0.45), 0.25 * k * Math.sin(time * 0.6)));
                o.quaternion.multiplyQuaternions(p.q0, this.q);
                const pl = p.place;
                const f = pl.frame;
                const bob = 0.8 * k * Math.sin(time * 0.9);
                o.position.set(pl.px + f.ux * bob, pl.py + f.uy * bob, pl.pz + f.uz * bob);
                // A soft cyan halo and the backpack's blinking red light.
                bb.glow(o.position.x, o.position.y, o.position.z, 7.5, 0.03, 0.1, 0.13, FOG_SCALE);
                const on = rm ? 0.6 : (time * 1.2) % 1 < 0.3 ? 1 : 0.08;
                const w = this.worldOf(o, 0.62, 2.8, -1.45, this.v);
                bb.glow(w.x, w.y, w.z, 0.9, 2.2 * on, 0.2 * on, 0.1 * on, FOG_SCALE);
                break;
            }
            case "whale": {
                // Tail strokes and a slow rise and fall of the whole body.
                const k = rm ? 0.35 : 1;
                if (this.whaleFlukes) this.whaleFlukes.rotation.z = 0.3 * k * Math.sin(time * 1.6);
                this.q.setFromEuler(this.eul.set(0, 0, 0.05 * k * Math.sin(time * 0.8 + 1)));
                o.quaternion.multiplyQuaternions(p.q0, this.q);
                const pl = p.place;
                const f = pl.frame;
                const bob = 1.5 * k * Math.sin(time * 0.8);
                o.position.set(pl.px + f.ux * bob, pl.py + f.uy * bob, pl.pz + f.uz * bob);
                bb.glow(o.position.x, o.position.y, o.position.z, 30, 0.01, 0.04, 0.12, FOG_SCALE);
                break;
            }
            default:
                break;
        }
    }

    /** The comet nucleus's coma and its geysers: puffs streaming out of each vent. */
    private geysers(o: THREE.Object3D, time: number, rm: boolean, bb: Billboards): void {
        const R = 22;
        const pos = o.position;
        bb.glow(pos.x, pos.y, pos.z, R * 2.6, 0.04, 0.08, 0.12, FOG_SCALE);
        const V = this.vents;
        const puffs = this.high ? 7 : 4;
        const rate = rm ? 0.15 : 0.42;
        for (let i = 0; i < V.length; i += 3) {
            // Vent direction in world space.
            const d = this.w.set(V[i], V[i + 1], V[i + 2]).applyQuaternion(o.quaternion);
            const bx = pos.x + d.x * R * 0.92;
            const by = pos.y + d.y * R * 0.92;
            const bz = pos.z + d.z * R * 0.92;
            const L = 56 + 14 * Math.sin(time * 0.7 + i);
            // Soft, wide, dim jets (bright thin streaks read as glitches or lens flares under the bloom).
            bb.streak(bx, by, bz, d.x * L * 0.6, d.y * L * 0.6, d.z * L * 0.6, 6, 0.07, 0.12, 0.18, 1, FOG_SCALE);
            bb.glow(bx, by, bz, 5, 0.12, 0.18, 0.26, FOG_SCALE);
            for (let k = 0; k < puffs; k++) {
                const ph = (time * rate + k / puffs + i * 0.117) % 1;
                const r = ph * L;
                const sway = Math.sin(ph * 5 + i) * ph * 2;
                const g = (1 - ph) ** 1.5;
                bb.glow(bx + d.x * r + sway, by + d.y * r, bz + d.z * r - sway, 3 + ph * 12, 0.2 * g, 0.3 * g, 0.42 * g, FOG_SCALE);
            }
        }
    }

    private updateContainers(sR: number, tR: number): void {
        const C = this.containers;
        const inst = this.containerMesh;
        inst.begin();
        this.containerWin.update(sR - SHOW_BEHIND, sR + SHOW_AHEAD);
        for (let i = this.containerWin.lo; i < this.containerWin.hi; i++) {
            const dt = tR - C.t[i];
            this.v.set(C.pos[i * 3] + C.drift[i * 3] * dt, C.pos[i * 3 + 1] + C.drift[i * 3 + 1] * dt, C.pos[i * 3 + 2] + C.drift[i * 3 + 2] * dt);
            this.w.set(C.axis[i * 3], C.axis[i * 3 + 1], C.axis[i * 3 + 2]);
            this.q.setFromAxisAngle(this.w, C.phase[i] + C.spin[i] * tR);
            this.m.compose(this.v, this.q, this.sc.set(1, 1, 1));
            const paint = CONTAINER_PAINT[C.paint[i] % CONTAINER_PAINT.length];
            this.c.setRGB(paint[0] / 0.75, paint[1] / 0.75, paint[2] / 0.75);
            inst.push(this.m, this.c);
        }
        inst.end();
    }

    /** World position of a point in an object's local frame (its current transform), into out. */
    private worldOf(o: THREE.Object3D, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
        return out.set(x * o.scale.x, y * o.scale.y, z * o.scale.z).applyQuaternion(o.quaternion).add(o.position);
    }

    /** Forget the window positions (after a jump back such as Retry). */
    reset(): void {
        this.containerWin.reset();
    }

    /** How many set pieces are drawn now (tests, debugging). */
    get visibleCount(): number {
        let n = 0;
        for (let i = 0; i < this.pieces.length; i++) if (this.pieces[i].obj.visible) n++;
        return n;
    }
}
