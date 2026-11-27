// View-only scenery of the voyage (never collides): a banded gas giant over the asteroid belt, a
// stormy ice giant over the comet tail, a ringed ocean planet (the arrival's climax: it only shows
// there) and an orbital station that grow ahead during the arrival, the station's
// arrival gate ring around the track (lit stripe, chasing rim lights, a glowing membrane the ship
// flies through), runway-like approach beacons pulsing towards the gate, and soft glowing gas clouds
// beside the track in the nebula and the comet tail. Everything is placed from the voyage's track
// at load and drawn only while it can be seen.
//
// The planets are far beyond the fog: their own shader lights them from the sector sun (terminator,
// atmosphere rim) and veils them with the sky haze instead; each has an atmosphere halo drawn as a
// separate back-face shell just outside its limb (additive, lit side only), so the planet's own disc
// stays opaque and crisp. The ringed planet is opaque and depth-writing and its rings transparent and
// depth-tested, so the planet hides the far half of the rings; it casts its shadow on them and they
// cast theirs on it. They are also published to the fog as
// backdrops (uPlanet* uniforms), so fogged rocks in front of a planet fade into its tone, not into the
// sky's (which showed as pale holes in the planet). The station and the gate use a reduced
// fog scale so they show from further away than the hazards. Lights go through the Billboards.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { TRACK_RADIUS, VIEW_AHEAD } from "../sim/constants";
import { mulberry32 } from "../sim/rng";
import { newFrame } from "../sim/track";
import type { Track, TrackFrame, Voyage } from "../sim/types";
import type { Billboards } from "./Billboards";
import { gateGeometry, stationGeometry } from "./geometry";
import { LOOKS } from "./palette";
import { FOG_PARS, NOISE_GLSL, patchLit, type VoyageUniforms } from "./shaders";
import { ViewWindow, rangeWeight } from "./windowing";

/** Radius of the arrival gate ring (u): just outside the flyable disc. */
export const GATE_R = TRACK_RADIUS + 2.4;
/** The ringed planet's rings: scale (planet radii per ring-geometry unit) and tilt from edge-on (rad). */
const RING_SCALE = 0.85;
const RING_TILT = 0.14;
/** Approach beacons: count and spacing before the gate (u). */
const BEACONS = 16;
const BEACON_STEP = 34;
/** The ringed planet (and its rings) emerge over this stretch at the start of the arrival (u). */
const RINGED_RAMP = 480;
/** Lights blinking along the gate's tether (gateGeometry: from the ring out to 60 u beyond it). */
const ARM_LIGHTS = 7;

const PLANET_VERT = /* glsl */ `
varying vec3 vObj;
varying vec3 vN;
varying vec3 vWorld;
varying vec3 vCentre;
void main() {
    vObj = position;
    vCentre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const PLANET_FRAG = /* glsl */ `
${FOG_PARS}
${NOISE_GLSL}
uniform vec3 uSunDir;
uniform vec3 uSunLight;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform vec3 uAtmo;
uniform float uOcean;
uniform float uOpacity;
uniform float uHaze;
uniform float uTime;
// Gas giants: strength of the extra storms (white ovals in the bands and a second great spot).
uniform float uStorm;
// The rings' plane (normal, world) and their inner / outer radius (world u); w = 0: no rings.
uniform vec4 uRingN;
uniform vec2 uRingR;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vWorld;
varying vec3 vCentre;
void main() {
    vec3 p = normalize(vObj);
    vec3 surf;
    float land = 0.0;
    float cloud = 0.0;
    if (uOcean > 0.5) {
        // Ocean world: continents, ice caps, cloud bands stretched along the latitudes.
        land = smoothstep(0.52, 0.56, vFbm(p * 2.2 + 3.0));
        float caps = smoothstep(0.78, 0.86, abs(p.y));
        cloud = smoothstep(0.52, 0.78, vFbm(p * vec3(3.2, 7.5, 3.2) + vec3(uTime * 0.004, 0.0, 0.0)));
        float shelf = smoothstep(0.44, 0.52, vFbm(p * 2.2 + 3.0)) * (1.0 - land);
        surf = mix(uA, uA * 2.2 + vec3(0.0, 0.03, 0.03), shelf);
        surf = mix(surf, uB * (0.8 + 0.5 * vFbm(p * 9.0)), land);
        surf = mix(surf, vec3(0.8), caps);
        surf = mix(surf, uC, cloud * 0.85);
    } else {
        // Gas giant: turbulent latitude bands and a storm.
        float turb = vFbm(p * vec3(2.0, 6.0, 2.0) + vec3(uTime * 0.003, 0.0, 0.0));
        float band = 0.5 + 0.5 * sin(p.y * 18.0 + turb * 5.0);
        surf = mix(uA, uB, band);
        surf = mix(surf, uC, smoothstep(0.55, 0.9, vFbm(p * 9.0)) * 0.35);
        float storm = 1.0 - smoothstep(0.0, 0.12, length(p - normalize(vec3(0.6, -0.25, 0.75))));
        surf = mix(surf, uC * 1.2, storm * 0.8);
        if (uStorm > 0.0) {
            // A second great spot with a dark eye, and white ovals strung along the bands.
            vec3 q = p - normalize(vec3(-0.35, 0.3, 0.88));
            float big = 1.0 - smoothstep(0.0, 0.2, length(q * vec3(1.0, 1.8, 1.0)));
            float swirl = 0.5 + 0.5 * sin(atan(q.y, q.x) * 3.0 + length(q) * 40.0);
            surf = mix(surf, mix(uC, uB * 0.6, swirl * 0.5), big * uStorm);
            surf = mix(surf, uB * 0.35, (1.0 - smoothstep(0.0, 0.035, length(q * vec3(1.0, 1.8, 1.0)))) * uStorm);
            float ovals = smoothstep(0.74, 0.8, vNoise(p * vec3(11.0, 34.0, 11.0) + vec3(uTime * 0.002, 0.0, 0.0)));
            surf = mix(surf, uC * 1.1, ovals * 0.7 * uStorm);
        }
    }
    vec3 V = normalize(cameraPosition - vWorld);
    float ndl = dot(vN, uSunDir);
    float diff = smoothstep(-0.08, 0.7, ndl);
    // The rings' shadow: where the ray towards the sun crosses the ring band (soft edged).
    if (uRingN.w > 0.5) {
        vec3 C = vCentre;
        float dn = dot(uSunDir, uRingN.xyz);
        if (abs(dn) > 1e-3) {
            float t = dot(C - vWorld, uRingN.xyz) / dn;
            float r = length(vWorld + uSunDir * t - C);
            float w = (uRingR.y - uRingR.x) * 0.04;
            float band = smoothstep(uRingR.x, uRingR.x + w, r) * (1.0 - smoothstep(uRingR.y - w, uRingR.y, r));
            band *= 0.55 + 0.45 * vNoise(vec3(r / uRingR.y * 40.0, 0.5, 0.5));
            diff *= 1.0 - 0.7 * band * step(0.0, t);
        }
    }
    // A thin, coloured limb (the halo shell carries the glow beyond it): a thick white rim blew out.
    float rim = pow(1.0 - max(dot(vN, V), 0.0), 3.0);
    vec3 col = surf * (diff * uSunLight * 0.45 + 0.035);
    if (uOcean > 0.5) {
        // Sun glint on the open sea, and city lights on the night side's land.
        vec3 H = normalize(uSunDir + V);
        col += uSunLight * 0.35 * pow(max(dot(vN, H), 0.0), 60.0) * (1.0 - land) * (1.0 - cloud) * diff;
        float night = smoothstep(0.05, -0.2, ndl);
        float city = smoothstep(0.8, 0.95, vNoise(p * 260.0)) * smoothstep(0.55, 0.75, vFbm(p * 7.0 + 1.0));
        col += vec3(1.0, 0.62, 0.28) * 0.16 * city * land * night * (1.0 - cloud * 0.9);
        // Night side: a faint blue skylight instead of a muddy dark brown.
        col += uAtmo * 0.03 * night * (0.4 + 0.6 * (1.0 - land));
    }
    // Atmosphere: a thin fresnel layer in its own blue, brightest on the lit limb.
    col += uAtmo * rim * smoothstep(-0.25, 0.6, ndl) * 0.8;
    col = mix(col, voyageHaze(-V), uHaze);
    gl_FragColor = vec4(col, uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

const RING_VERT = /* glsl */ `
varying vec2 vP;
varying vec3 vWorld;
void main() {
    vP = position.xy;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const RING_FRAG = /* glsl */ `
${FOG_PARS}
${NOISE_GLSL}
uniform vec3 uSunDir;
uniform vec3 uSunLight;
uniform vec3 uColor;
uniform vec3 uCentre;
uniform float uRadius;
uniform float uOpacity;
uniform float uHaze;
varying vec2 vP;
varying vec3 vWorld;
void main() {
    float r = length(vP);
    float bands = vNoise(vec3(r * 22.0, 0.5, 0.5)) * 0.7 + vNoise(vec3(r * 90.0, 1.5, 0.5)) * 0.3;
    float gap = smoothstep(0.02, 0.0, abs(r - 1.78)) + smoothstep(0.015, 0.0, abs(r - 2.05));
    float edge = smoothstep(1.32, 1.42, r) * (1.0 - smoothstep(2.2, 2.3, r));
    // Dense, nearly opaque bands (thin, see-through rings over the planet's disc read as the planet
    // being transparent), with the gaps cut clean.
    float a = edge * mix(0.86, 1.0, bands) * (1.0 - 0.92 * gap);
    // The planet's shadow on the rings.
    vec3 toC = uCentre - vWorld;
    float t = dot(toC, uSunDir);
    float miss = length(toC - uSunDir * t);
    // Soft-edged (a hard terminator showed as a straight dark band across the sky).
    float lit = t > 0.0 ? mix(1.0, 0.2, smoothstep(uRadius * 1.03, uRadius * 0.9, miss)) : 1.0;
    vec3 col = uColor * uSunLight * (0.25 + 0.5 * bands) * lit;
    vec3 V = normalize(cameraPosition - vWorld);
    col = mix(col, voyageHaze(-V), uHaze);
    gl_FragColor = vec4(col, a * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

/** Atmosphere halo: the back faces of a shell just outside the planet, glowing on the lit side. */
const HALO_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vWorld;
void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const HALO_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uAtmo;
uniform float uHaze;
uniform float uEdge;
varying vec3 vN;
varying vec3 vWorld;
void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    // Back faces: -dot(N, V) runs from 0 at the shell's outline to uEdge at the planet's limb.
    float k = smoothstep(0.0, uEdge, -dot(vN, V));
    float lit = smoothstep(-0.25, 0.75, dot(vN, uSunDir));
    // Thin and tinted, bright on the lit limb only: a strong, even one read as a blurred white
    // cut-out edge.
    vec3 c = uAtmo * (k * k * k * k * lit * lit * 0.3 * (1.0 - uHaze));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

/** Shell radius of the atmosphere halos (planet radii). */
const HALO_R = 1.022;

const MEMBRANE_FRAG = /* glsl */ `
${FOG_PARS}
uniform float uTime;
uniform float uGlow;
uniform vec3 uColor;
uniform float uR;
varying vec2 vP;
varying vec3 vWorld;
void main() {
    float r = length(vP) / uR;
    float a = atan(vP.y, vP.x);
    float swirl = 0.5 + 0.5 * sin(a * 6.0 + r * 14.0 - uTime * 2.2);
    float edge = smoothstep(0.55, 1.0, r);
    float core = 1.0 - r;
    vec3 c = uColor * (0.05 + 0.3 * edge * swirl + 0.2 * core * core) * uGlow;
    c *= 1.0 - voyageFog(length(vWorld - cameraPosition) * 0.4);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

interface Planet {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    /** Haze once fully visible. */
    haze: number;
    /** Visible stretch (arc length) and fade ramp. */
    s0: number;
    s1: number;
    ramp: number;
    /** Slot in the fog's planet backdrops (VoyageUniforms.uPlanet*), -1 for the rings. */
    backdrop: number;
    /** Its atmosphere halo shell (null for the rings). */
    halo: THREE.Mesh | null;
}

export class Scenery {
    readonly group = new THREE.Group();
    private readonly planets: Planet[] = [];
    private readonly ringMat: THREE.ShaderMaterial;
    private readonly rings: THREE.Mesh;
    private readonly station: THREE.Mesh;
    private readonly gate: THREE.Mesh;
    private readonly membrane: THREE.Mesh;
    private readonly membraneMat: THREE.ShaderMaterial;
    private readonly gateFrame: TrackFrame = newFrame();
    private readonly beacons: Float32Array;
    private readonly cloudS: Float64Array;
    private readonly clouds: Float32Array;
    private readonly cloudWin: ViewWindow;
    private readonly stationQ = new THREE.Quaternion();
    /** Beacon positions on the station (local x, y, z triplets). */
    private readonly stationMarks: readonly number[];
    private readonly tmp = new THREE.Vector3();
    private readonly spinQ = new THREE.Quaternion();
    private readonly axis = new THREE.Vector3();
    /** Gate glow boost after the ship passes through (decays). */
    gateFlash = 0;

    constructor(
        tracker: ResourceTracker,
        private readonly U: VoyageUniforms,
        private readonly voyage: Voyage,
        private readonly track: Track,
        quality: "high" | "low",
    ) {
        const f = newFrame();
        const sectors = voyage.sectors;
        const gateS = voyage.gateS;
        const sphere = tracker.track(new THREE.SphereGeometry(1, quality === "high" ? 96 : 64, quality === "high" ? 64 : 40));
        const planetMat = (a: number, b: number, c: number, atmo: number, ocean: boolean, haze: number) =>
            tracker.track(
                new THREE.ShaderMaterial({
                    vertexShader: PLANET_VERT,
                    fragmentShader: PLANET_FRAG,
                    // Opaque, with depth: the rings behind the planet are hidden by it.
                    transparent: false,
                    depthWrite: true,
                    uniforms: {
                        uSkyA: U.uSkyA,
                        uSkyB: U.uSkyB,
                        uSkyMix: U.uSkyMix,
                        uFog: U.uFog,
                        uFogTint: U.uFogTint,
                        uFlash: U.uFlash,
                        uSunDir: U.uSunDir,
                        uSunLight: U.uSunLight,
                        uTime: U.uTime,
                        uA: { value: new THREE.Color(a) },
                        uB: { value: new THREE.Color(b) },
                        uC: { value: new THREE.Color(c) },
                        uAtmo: { value: new THREE.Color(atmo) },
                        uOcean: { value: ocean ? 1 : 0 },
                        uStorm: { value: 0 },
                        uOpacity: { value: 1 },
                        uHaze: { value: haze },
                        uRingN: { value: new THREE.Vector4(0, 1, 0, 0) },
                        uRingR: { value: new THREE.Vector2(1, 2) },
                    },
                }),
            );
        /** The atmosphere halo of a planet mesh (shares the sphere; its own small material). */
        const haloOf = (planet: THREE.Mesh, mat: THREE.ShaderMaterial): THREE.Mesh => {
            const halo = new THREE.Mesh(
                sphere,
                tracker.track(
                    new THREE.ShaderMaterial({
                        vertexShader: HALO_VERT,
                        fragmentShader: HALO_FRAG,
                        transparent: true,
                        depthWrite: false,
                        blending: THREE.AdditiveBlending,
                        side: THREE.BackSide,
                        uniforms: {
                            uSunDir: U.uSunDir,
                            uAtmo: mat.uniforms.uAtmo,
                            uHaze: mat.uniforms.uHaze,
                            uEdge: { value: Math.sqrt(1 - 1 / (HALO_R * HALO_R)) },
                        },
                    }),
                ),
            );
            halo.position.copy(planet.position);
            halo.scale.setScalar(planet.scale.x * HALO_R);
            halo.renderOrder = -895;
            halo.frustumCulled = false;
            return halo;
        };
        /** Register a planet as a fog backdrop: its mean surface colour and atmosphere (shaders.ts). */
        const backdrop = (slot: number, mat: THREE.ShaderMaterial, mean: THREE.Color): number => {
            U.uPlanetSurf.value[slot].set(mean.r, mean.g, mean.b, 1);
            const atmo = mat.uniforms.uAtmo.value as THREE.Color;
            U.uPlanetAtmo.value[slot].set(atmo.r, atmo.g, atmo.b);
            return slot;
        };

        // Gas giant over the belt: far ahead-left of the belt's middle.
        {
            const belt = sectors[2];
            track.frameAt((belt.s0 + belt.s1) / 2, f);
            const mat = planetMat(0xc98a52, 0x6e3f22, 0xf3d6a8, 0xffb070, false, 0.3);
            const mesh = new THREE.Mesh(sphere, mat);
            mesh.position.set(f.px - f.rx * 1900 + f.ux * 650 + f.tx * 2500, f.py - f.ry * 1900 + f.uy * 650 + f.ty * 2500, f.pz - f.rz * 1900 + f.uz * 650 + f.tz * 2500);
            mesh.scale.setScalar(1300);
            mesh.rotation.set(0.35, 0, 0.2);
            // Mean tone: half the bands each, a little of the light swirls.
            const u = mat.uniforms;
            const mean = (u.uA.value as THREE.Color).clone().lerp(u.uB.value as THREE.Color, 0.5).lerp(u.uC.value as THREE.Color, 0.08);
            const slot = backdrop(0, mat, mean);
            // Gone before the wreck field: hazed into its dark red sky it read as a flat red wash with a
            // hard edge filling half the view.
            this.planets.push({ mesh, mat, haze: 0.3, s0: sectors[2].s0 + 150, s1: sectors[2].s1 - 380, ramp: 400, backdrop: slot, halo: haloOf(mesh, mat) });
        }
        // Stormy ice giant over the comet tail: high and to the right, filling a corner of the sky (a
        // different world and framing from the arrival's ringed planet).
        {
            const comets = sectors[4];
            track.frameAt((comets.s0 + comets.s1) / 2, f);
            const mat = planetMat(0x86d3e0, 0x1f5f86, 0xeefcff, 0x8fe6ff, false, 0.22);
            mat.uniforms.uStorm.value = 1;
            const mesh = new THREE.Mesh(sphere, mat);
            mesh.position.set(f.px + f.rx * 1700 + f.ux * 1150 + f.tx * 2600, f.py + f.ry * 1700 + f.uy * 1150 + f.ty * 2600, f.pz + f.rz * 1700 + f.uz * 1150 + f.tz * 2600);
            mesh.scale.setScalar(1150);
            mesh.rotation.set(-0.3, 0.6, 0.45);
            const u = mat.uniforms;
            const mean = (u.uA.value as THREE.Color).clone().lerp(u.uB.value as THREE.Color, 0.5).lerp(u.uC.value as THREE.Color, 0.12);
            const slot = backdrop(2, mat, mean);
            this.planets.push({ mesh, mat, haze: 0.22, s0: comets.s0 - 60, s1: comets.s1 + 60, ramp: 420, backdrop: slot, halo: haloOf(mesh, mat) });
        }
        // Ringed ocean planet beyond the gate (the arrival's backdrop).
        track.frameAt(gateS, f);
        const pc = new THREE.Vector3(f.px + f.tx * 2300 - f.ux * 380 + f.rx * 420, f.py + f.ty * 2300 - f.uy * 380 + f.ry * 420, f.pz + f.tz * 2300 - f.uz * 380 + f.rz * 420);
        const PR = 1000;
        {
            const mat = planetMat(0x08357a, 0x4c7a3a, 0xf0f5f8, 0x3f8cff, true, 0.08);
            const mesh = new THREE.Mesh(sphere, mat);
            mesh.position.copy(pc);
            mesh.scale.setScalar(PR);
            mesh.rotation.set(0.2, 0.5, -0.25);
            // Mean tone: mostly ocean, some land, ice caps and a cloud layer.
            const u = mat.uniforms;
            const mean = (u.uA.value as THREE.Color)
                .clone()
                .lerp(u.uB.value as THREE.Color, 0.3)
                .lerp(new THREE.Color(0.8, 0.8, 0.8), 0.1)
                .lerp(u.uC.value as THREE.Color, 0.25);
            const slot = backdrop(1, mat, mean);
            this.planets.push({ mesh, mat, haze: 0.08, s0: sectors[5].s0 - 120, s1: Infinity, ramp: RINGED_RAMP, backdrop: slot, halo: haloOf(mesh, mat) });
        }
        this.ringMat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: RING_VERT,
                fragmentShader: RING_FRAG,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
                uniforms: {
                    uSkyA: U.uSkyA,
                    uSkyB: U.uSkyB,
                    uSkyMix: U.uSkyMix,
                    uFog: U.uFog,
                    uFogTint: U.uFogTint,
                    uFlash: U.uFlash,
                    uSunDir: U.uSunDir,
                    uSunLight: U.uSunLight,
                    uColor: { value: new THREE.Color(0xd8c3a0) },
                    uCentre: { value: pc.clone() },
                    uRadius: { value: PR },
                    uOpacity: { value: 0 },
                    uHaze: { value: 0.25 },
                },
            }),
        );
        const rings = new THREE.Mesh(tracker.track(new THREE.RingGeometry(1.3, 2.3, quality === "high" ? 192 : 96, 1)), this.ringMat);
        rings.position.copy(pc);
        rings.scale.setScalar(PR * RING_SCALE);
        // Ring plane seen RING_TILT above its edge from the gate (the planet sits below the track):
        // the near arc crosses in front of the planet's lower half and the far arc passes behind it,
        // like a real ringed planet, not a halo around it (seen more open, the near arc swept below
        // the planet's disc and the planet looked pasted on its ring). The track stays above the
        // plane.
        const toGate = new THREE.Vector3(f.px - pc.x, f.py - pc.y, f.pz - pc.z).normalize();
        const upG = new THREE.Vector3(f.ux, f.uy, f.uz).addScaledVector(toGate, -(f.ux * toGate.x + f.uy * toGate.y + f.uz * toGate.z)).normalize();
        const n = upG.multiplyScalar(Math.cos(RING_TILT)).addScaledVector(toGate, Math.sin(RING_TILT)).normalize();
        rings.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        {
            const u = (this.planets[2].mat as THREE.ShaderMaterial).uniforms;
            (u.uRingN.value as THREE.Vector4).set(n.x, n.y, n.z, 1);
            (u.uRingR.value as THREE.Vector2).set(1.32 * PR * RING_SCALE, 2.3 * PR * RING_SCALE);
        }
        rings.renderOrder = -890;
        for (const p of this.planets) {
            p.mesh.renderOrder = -900;
            p.mesh.frustumCulled = false;
            this.group.add(p.mesh);
            if (p.halo) this.group.add(p.halo);
        }
        rings.frustumCulled = false;
        this.group.add(rings);
        this.rings = rings;
        this.planets.push({ mesh: rings, mat: this.ringMat, haze: 0.25, s0: sectors[5].s0 - 120, s1: Infinity, ramp: RINGED_RAMP, backdrop: -1, halo: null });

        // Station (beside and beyond the gate) and the gate ring itself.
        const metal = (key: string, fleck: THREE.Vector3, fogScale: number) =>
            tracker.track(
                patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.6, envMapIntensity: 1.1 }), U, {
                    key,
                    rim: 0.35,
                    fleck: 1,
                    fleckColor: fleck,
                    fogScale,
                }),
            );
        // Station: painted hull tones, its windows and teal trim glowing in their own colours.
        const stationGeo = tracker.track(stationGeometry(voyage.seed));
        this.stationMarks = (stationGeo.userData.markers as number[] | undefined) ?? [];
        const stationMat = tracker.track(
            patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35, envMapIntensity: 1.1 }), U, {
                key: "station",
                rim: 0.35,
                fleck: 2.6,
                fleckAlbedo: true,
                fleckColor: new THREE.Vector3(1, 1, 1),
                fogScale: 0.3,
            }),
        );
        this.station = new THREE.Mesh(stationGeo, stationMat);
        track.frameAt(gateS + 60, f);
        this.station.position.set(f.px - f.rx * (GATE_R + 115) + f.ux * 12, f.py - f.ry * (GATE_R + 115) + f.uy * 12, f.pz - f.rz * (GATE_R + 115) + f.uz * 12);
        // Hub axis mostly along the track, turned towards the track side and tipped up: the habitat
        // ring faces the incoming ship at an angle (it reads as a wheel in space, not a flat disc).
        this.axis.set(-f.tx + f.rx * 0.65 + f.ux * 0.35, -f.ty + f.ry * 0.65 + f.uy * 0.35, -f.tz + f.rz * 0.65 + f.uz * 0.35).normalize();
        this.stationQ.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.axis);
        this.station.quaternion.copy(this.stationQ);
        this.station.frustumCulled = false;

        this.gate = new THREE.Mesh(tracker.track(gateGeometry(GATE_R)), metal("gate", new THREE.Vector3(0.9, 2.2, 2.6), 0.4));
        const gf = track.frameAt(gateS, this.gateFrame);
        const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(gf.rx, gf.ry, gf.rz), new THREE.Vector3(gf.ux, gf.uy, gf.uz), new THREE.Vector3(-gf.tx, -gf.ty, -gf.tz));
        this.gate.quaternion.setFromRotationMatrix(basis);
        this.gate.position.set(gf.px, gf.py, gf.pz);
        this.gate.frustumCulled = false;
        this.membraneMat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: RING_VERT,
                fragmentShader: MEMBRANE_FRAG,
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
                    uGlow: { value: 0 },
                    uColor: { value: new THREE.Vector3(0.6, 1.4, 1.8) },
                    uR: { value: GATE_R - 0.6 },
                },
            }),
        );
        this.membrane = new THREE.Mesh(tracker.track(new THREE.CircleGeometry(GATE_R - 0.6, 64)), this.membraneMat);
        this.membrane.position.copy(this.gate.position);
        this.membrane.quaternion.copy(this.gate.quaternion);
        this.membrane.renderOrder = 8;
        this.membrane.frustumCulled = false;
        this.group.add(this.station, this.gate, this.membrane);

        // Approach beacons: pairs on both sides of the disc, every BEACON_STEP before the gate.
        this.beacons = new Float32Array(BEACONS * 2 * 4);
        for (let i = 0; i < BEACONS; i++) {
            const s = gateS - BEACON_STEP * (i + 1);
            track.frameAt(s, f);
            for (let side = 0; side < 2; side++) {
                const x = (side === 0 ? 1 : -1) * (TRACK_RADIUS + 2.2);
                const y = -1.2;
                const o = (i * 2 + side) * 4;
                this.beacons[o] = f.px + f.rx * x + f.ux * y;
                this.beacons[o + 1] = f.py + f.ry * x + f.uy * y;
                this.beacons[o + 2] = f.pz + f.rz * x + f.uz * y;
                this.beacons[o + 3] = s;
            }
        }

        // Glowing gas clouds beside the track (nebula and comet tail), coloured from the sector sky.
        const rng = mulberry32(voyage.seed ^ 0x1c0ad5);
        const cs: number[] = [];
        const cd: number[] = [];
        const step = quality === "high" ? 16 : 30;
        for (const si of [1, 4]) {
            const sec = sectors[si];
            const sky = LOOKS[si].sky;
            for (let s = sec.s0 - 100; s < sec.s1 + 100; s += step * rng.range(0.6, 1.4)) {
                track.frameAt(s, f);
                const size = rng.range(18, 42);
                const R = TRACK_RADIUS + 10 + size * 0.8 + rng.next() * 60;
                const a = rng.range(0, Math.PI * 2);
                const c = rng.next() < 0.6 ? sky.nebA : sky.nebB;
                const k = rng.range(0.025, 0.06);
                cs.push(s);
                cd.push(
                    f.px + (f.rx * Math.cos(a) + f.ux * Math.sin(a)) * R,
                    f.py + (f.ry * Math.cos(a) + f.uy * Math.sin(a)) * R,
                    f.pz + (f.rz * Math.cos(a) + f.uz * Math.sin(a)) * R,
                    size,
                    c[0] * k,
                    c[1] * k,
                    c[2] * k,
                    0,
                );
            }
        }
        // Sort by s (two sectors were appended in order already; keep it robust).
        const order = cs.map((_, i) => i).sort((a, b) => cs[a] - cs[b]);
        this.cloudS = Float64Array.from(order, (i) => cs[i]);
        this.clouds = new Float32Array(order.length * 8);
        order.forEach((i, j) => this.clouds.set(cd.slice(i * 8, i * 8 + 8), j * 8));
        this.cloudWin = new ViewWindow(this.cloudS);
    }

    /** World position of the gate centre, into out. */
    gateWorld(out: THREE.Vector3): THREE.Vector3 {
        const g = this.gateFrame;
        return out.set(g.px, g.py, g.pz);
    }

    /** Visibility, animation and lights for the ship at arc length sR. */
    update(sR: number, dt: number, time: number, reducedMotion: boolean, bb: Billboards): void {
        for (let i = 0; i < this.planets.length; i++) {
            const p = this.planets[i];
            const w = rangeWeight(sR, p.s0, p.s1, p.ramp);
            // Planets emerge out of the sky haze (a translucent planet would show the stars through it).
            p.mesh.visible = w > 0.001;
            if (p.halo) p.halo.visible = p.mesh.visible;
            const haze = 1 - w * (1 - p.haze);
            p.mat.uniforms.uHaze.value = haze;
            if (p.mesh === this.rings) p.mat.uniforms.uOpacity.value = w;
            if (p.backdrop >= 0) {
                // The fog sees the planet only while it is drawn (radius 0 turns the slot off).
                const pos = p.mesh.position;
                this.U.uPlanetGeo.value[p.backdrop].set(pos.x, pos.y, pos.z, p.mesh.visible ? p.mesh.scale.x : 0);
                this.U.uPlanetSurf.value[p.backdrop].w = haze;
            }
        }
        const gateS = this.voyage.gateS;
        const toGate = gateS - sR;
        const near = toGate < 1100 && toGate > -900;
        this.station.visible = near;
        this.gate.visible = near;
        this.membrane.visible = near;
        this.gateFlash = Math.max(0, this.gateFlash - (dt > 0 ? dt : 0) * 0.8);
        if (!near) return;
        // Station spin about its hub, and its beacons: red and green in turn, white strobes.
        this.spinQ.setFromAxisAngle(this.axis, time * 0.03);
        this.station.quaternion.multiplyQuaternions(this.spinQ, this.stationQ);
        const SM = this.stationMarks;
        for (let k = 0, j = 0; k < SM.length; k += 3, j++) {
            const ph = (time * 0.7 + j * 0.27) % 1;
            const on = reducedMotion ? 0.6 : ph < 0.14 ? 1 : 0.08;
            const w = this.tmp.set(SM[k], SM[k + 1], SM[k + 2]).applyQuaternion(this.station.quaternion).add(this.station.position);
            const kind = j % 3;
            const r = kind === 0 ? 2.6 : kind === 1 ? 0.2 : 2.2;
            const gg = kind === 0 ? 0.15 : kind === 1 ? 2.4 : 2.3;
            const b = kind === 0 ? 0.1 : kind === 1 ? 0.6 : 2.6;
            bb.glow(w.x, w.y, w.z, 2.4, r * on, gg * on, b * on, 0.3);
        }
        // Membrane glows up on approach and flares as the ship passes.
        const approach = 1 - Math.min(1, Math.max(0, toGate) / 600);
        this.membraneMat.uniforms.uGlow.value = 0.35 + 1.6 * approach * approach + 4 * this.gateFlash;

        const motion = reducedMotion ? 0 : 1;
        // Gate rim lights chasing around the ring.
        const g = this.gateFrame;
        for (let i = 0; i < 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            const ph = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.cos((time * 0.9 - i / 24) * Math.PI * 2);
            const k = 0.25 + 1.4 * ph ** 6 + 2 * this.gateFlash;
            const x = Math.cos(a) * (GATE_R + 0.15);
            const y = Math.sin(a) * (GATE_R + 0.15);
            bb.glow(g.px + g.rx * x + g.ux * y, g.py + g.ry * x + g.uy * y, g.pz + g.rz * x + g.uz * y, 0.7, 0.5 * k, 1.1 * k, 1.4 * k, 0.4);
        }
        // Lights running along the tether, out from the ring towards the station.
        for (let i = 0; i < ARM_LIGHTS; i++) {
            const x = -(GATE_R + 4 + i * 8.5);
            const ph = reducedMotion ? 0.5 : Math.max(0, Math.cos((time * 0.8 - i * 0.12) * Math.PI * 2)) ** 8;
            const k = 0.35 + 1.6 * ph;
            bb.glow(g.px + g.rx * x + g.ux * 1.1, g.py + g.ry * x + g.uy * 1.1, g.pz + g.rz * x + g.uz * 1.1, 0.8, 0.5 * k, 1.3 * k, 1.6 * k, 0.4);
        }
        // Approach beacons: a pulse running down the runway towards the gate.
        const B = this.beacons;
        for (let i = 0; i < BEACONS * 2; i++) {
            const o = i * 4;
            const s = B[o + 3];
            if (s < sR - 40 || s > sR + VIEW_AHEAD * 2) continue;
            const idx = i >> 1;
            const pulse = motion ? Math.max(0, Math.cos((time * 1.4 + idx * 0.09) * Math.PI * 2)) ** 10 : 0.4;
            const k = 0.3 + 2.2 * pulse;
            bb.glow(B[o], B[o + 1], B[o + 2], 0.55 + 0.4 * pulse, 1.6 * k, 0.95 * k, 0.45 * k, 0.5);
        }
    }

    /** The nebula / comet gas clouds near the ship (big, faint additive glows). */
    updateClouds(sR: number, bb: Billboards): void {
        this.cloudWin.update(sR - 60, sR + VIEW_AHEAD);
        const C = this.clouds;
        for (let i = this.cloudWin.lo; i < this.cloudWin.hi; i++) {
            const o = i * 8;
            bb.glow(C[o], C[o + 1], C[o + 2], C[o + 3], C[o + 4], C[o + 5], C[o + 6]);
        }
    }

    reset(): void {
        this.cloudWin.reset();
        this.gateFlash = 0;
    }
}
