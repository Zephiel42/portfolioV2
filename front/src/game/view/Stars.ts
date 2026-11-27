// Crisp point stars over the baked sky (Sky.ts). The bake's texels are about 2.5 screen pixels wide,
// so stars painted into it read as soft blobs ("snow"); here they are GL points sized in real pixels:
// most of them 1-1.6 px and faint, a few bright ones up to about 3 px with a soft halo, tinted from
// blue-white to warm. Like the dome they sit at the far plane (depth tested: every object and planet
// hides them, the sky dome under them does not), and they are veiled by the nebula: the vertex
// shader reads the same blurred sky mip as the fog and dims a star where the gas is bright. The
// sector's star density cross-fades with the sky (each star has a rank; ranks above the density are
// dropped). One draw call, no CPU work per star; the CPU only sets four uniforms a frame.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import type { VoyageUniforms } from "./shaders";

const VERT = /* glsl */ `
attribute vec4 aStar; // x: size (px at DPR 1), y: brightness, z: warmth 0..1, w: rank 0..1
uniform samplerCube uSkyA;
uniform samplerCube uSkyB;
uniform float uSkyMix;
uniform vec4 uFog;
uniform float uPx;
uniform float uDensity;
varying vec3 vColor;
varying float vSoft;
void main() {
    vec3 d = normalize(position);
    vec4 p = projectionMatrix * vec4((viewMatrix * vec4(d, 0.0)).xyz, 1.0);
    gl_Position = p.xyww;
    gl_Position.z = gl_Position.w * 0.99998;
    // Veil: bright gas hides the faint stars first.
    vec3 haze = mix(textureLod(uSkyA, d, uFog.w).rgb, textureLod(uSkyB, d, uFog.w).rgb, uSkyMix);
    float lum = dot(haze, vec3(0.2126, 0.7152, 0.0722));
    float veil = 1.0 / (1.0 + lum * 9.0);
    // Density: stars ranked above the sector's density fade out.
    float keep = clamp((uDensity - aStar.w) * 12.0, 0.0, 1.0);
    // Points never go below 1.5 px (no shimmering sub-pixel points): smaller stars spread the same
    // light over the minimum size, so they read as fainter, not bigger.
    float want = aStar.x * uPx;
    float size = max(1.5, want);
    float energy = (want * want) / (size * size);
    vec3 tint = mix(vec3(0.68, 0.8, 1.0), vec3(1.0, 0.84, 0.66), aStar.z);
    vColor = tint * aStar.y * energy * veil * keep;
    vSoft = clamp((want - 2.0) / 2.5, 0.0, 1.0);
    gl_PointSize = keep > 0.0 ? size : 0.0;
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vSoft;
void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(q, q);
    if (r2 > 1.0) discard;
    // Small stars: a tight disc. Big ones: a bright core with a soft halo.
    float core = exp(-r2 * mix(2.5, 9.0, vSoft));
    float halo = (1.0 - r2) * 0.25 * vSoft;
    gl_FragColor = vec4(vColor * (core + halo), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

export class Stars {
    readonly mesh: THREE.Points;
    private readonly mat: THREE.ShaderMaterial;

    constructor(tracker: ResourceTracker, U: VoyageUniforms, count: number, seed: number) {
        const pos = new Float32Array(count * 3);
        const star = new Float32Array(count * 4);
        let h = (seed ^ 0x51a7f00d) >>> 0;
        const rnd = (): number => {
            h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
            return h / 4294967296;
        };
        for (let i = 0; i < count; i++) {
            // Uniform on the sphere.
            const z = rnd() * 2 - 1;
            const a = rnd() * Math.PI * 2;
            const r = Math.sqrt(1 - z * z);
            pos[i * 3] = r * Math.cos(a);
            pos[i * 3 + 1] = z;
            pos[i * 3 + 2] = r * Math.sin(a);
            // Magnitudes: a steep power law, so only about one star in twenty is big and bright.
            const m = rnd() ** 7;
            const big = m > 0.6;
            star[i * 4] = big ? 1.6 + 2.2 * m : 0.9 + 0.7 * rnd();
            star[i * 4 + 1] = big ? 1 + 2.4 * m : 0.16 + 0.5 * rnd() ** 2;
            star[i * 4 + 2] = rnd() ** 2;
            star[i * 4 + 3] = rnd();
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("aStar", new THREE.BufferAttribute(star, 4));
        tracker.track(g);
        this.mat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: VERT,
                fragmentShader: FRAG,
                transparent: true,
                depthWrite: false,
                depthTest: true,
                blending: THREE.AdditiveBlending,
                uniforms: {
                    uSkyA: U.uSkyA,
                    uSkyB: U.uSkyB,
                    uSkyMix: U.uSkyMix,
                    uFog: U.uFog,
                    uPx: { value: 1 },
                    uDensity: { value: 1 },
                },
            }),
        );
        this.mesh = new THREE.Points(g, this.mat);
        this.mesh.frustumCulled = false;
        // First of the transparent pass (after every opaque object, before the planets' rings).
        this.mesh.renderOrder = -950;
        this.mesh.name = "voyage-stars";
    }

    /**
     * Pixel ratio of the frame (point sizes are in CSS px) and the star density 0..1 of the sectors on
     * screen (palette sky.stars, cross-faded).
     */
    update(pixelRatio: number, density: number): void {
        const u = this.mat.uniforms;
        u.uPx.value = pixelRatio;
        u.uDensity.value = density;
    }
}
