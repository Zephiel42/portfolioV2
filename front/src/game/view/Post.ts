// Post-processing of the voyage frame.
//
// HIGH: the scene renders into a half-float HDR target (4x MSAA on desktop, until the frame-rate
// governor drops it: setMsaa), then a cheap mip bloom:
// a soft-knee threshold into half resolution (each pixel's brightness clamped first, so the sun's
// core blooms into a halo, not a blown-out blob), four dual-filter (Kawase) downsamples and additive
// upsamples back, about ten tiny full-screen passes. The composite antialiases the scene (FXAA, in
// the same pass: it reads the HDR scene, judging edges on a compressed luma; full strength where the
// target has no MSAA, light where it has, for the shading aliasing MSAA does not touch), adds the
// bloom, darkens the corners (vignette), tints the edges red on a hit, adds the gate / warp flashes,
// tone maps (the renderer's ACES and exposure) and converts to the output colour space, then adds a
// subtle grain.
// LOW: the scene renders straight to the screen (tone mapped per material); glows come from the
// additive billboards only, and one premultiplied overlay triangle draws the vignette and flashes.
//
// Render targets follow the drawing buffer size (the engine's DPR governor may change it at any
// time), capped at MAX_PIXELS (4K screens render the HDR pass slightly below native, without MSAA),
// and are only allocated on the high path. Everything is tracked for disposal.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { FULLSCREEN_VERT, fullscreenTriangle } from "./shaders";

export interface PostParams {
    /** Bloom strength and threshold (linear HDR brightness; high only). */
    bloom: number;
    bloomThreshold: number;
    /** Corner darkening 0..1. */
    vignette: number;
    /** Film grain amplitude (high only). */
    grain: number;
    /** Red edge flash after a hit, 0..1. */
    hit: number;
    /** White flash (gate), 0..1+. */
    flash: number;
    /** Blue-white warp glow, 0..1. */
    warp: number;
    time: number;
}

export const newPostParams = (): PostParams => ({ bloom: 0.7, bloomThreshold: 0.9, vignette: 0.5, grain: 0.02, hit: 0, flash: 0, warp: 0, time: 0 });

const MIPS = 5;
/** Largest HDR target (pixels): bigger drawing buffers render the scene a little below native. */
const MAX_PIXELS = 4_200_000;
/** MSAA only up to this size (a 4x half-float target grows fast). */
const MSAA_PIXELS = 2_400_000;
/** Brightest linear HDR value a pixel feeds into the bloom (the sun's disc is far brighter). */
const BLOOM_CLAMP = 5;
/** FXAA strength without MSAA, and with it (only the shading aliasing is left then). */
const FXAA_FULL = 1;
const FXAA_MSAA = 0.5;

const PREFILTER = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
uniform float uClampBr;
varying vec2 vUv;
vec3 pick(vec2 uv) {
    vec3 c = texture(uSrc, uv).rgb;
    float br = max(c.r, max(c.g, c.b));
    // Clamp the brightest pixels (the sun's disc): a defined halo, not a white flood.
    c *= min(1.0, uClampBr / max(br, 1e-4));
    br = min(br, uClampBr);
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-4);
    float k = max(soft, br - uThreshold) / max(br, 1e-4);
    // Tame single bright pixels (fireflies) a little.
    return c * k / (1.0 + 0.15 * br);
}
void main() {
    vec2 o = uTexel;
    vec3 c = pick(vUv + vec2(-o.x, -o.y)) + pick(vUv + vec2(o.x, -o.y)) + pick(vUv + vec2(-o.x, o.y)) + pick(vUv + vec2(o.x, o.y));
    gl_FragColor = vec4(c * 0.25, 1.0);
}
`;

const DOWN = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
    vec2 o = uTexel;
    vec3 c = texture(uSrc, vUv).rgb * 4.0;
    c += texture(uSrc, vUv - o).rgb;
    c += texture(uSrc, vUv + o).rgb;
    c += texture(uSrc, vUv + vec2(o.x, -o.y)).rgb;
    c += texture(uSrc, vUv - vec2(o.x, -o.y)).rgb;
    gl_FragColor = vec4(c / 8.0, 1.0);
}
`;

const UP = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
    vec2 o = uTexel;
    vec3 c = texture(uSrc, vUv + vec2(-2.0 * o.x, 0.0)).rgb;
    c += texture(uSrc, vUv + vec2(2.0 * o.x, 0.0)).rgb;
    c += texture(uSrc, vUv + vec2(0.0, -2.0 * o.y)).rgb;
    c += texture(uSrc, vUv + vec2(0.0, 2.0 * o.y)).rgb;
    c += texture(uSrc, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
    c += texture(uSrc, vUv + vec2(o.x, -o.y)).rgb * 2.0;
    c += texture(uSrc, vUv + vec2(-o.x, o.y)).rgb * 2.0;
    c += texture(uSrc, vUv + vec2(o.x, o.y)).rgb * 2.0;
    gl_FragColor = vec4(c / 12.0, 1.0);
}
`;

const EFFECTS = /* glsl */ `
uniform float uVignette;
uniform float uHit;
uniform float uFlash;
uniform float uWarp;
uniform vec2 uAspect;
float edgeOf(vec2 uv) {
    vec2 q = (uv - 0.5) * 2.0 * uAspect;
    return length(q);
}
`;

const COMPOSITE = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomK;
uniform float uGrain;
uniform float uTime;
uniform vec2 uTexel;
uniform float uAA;
${EFFECTS}
varying vec2 vUv;
// Luma for edge detection, compressed (HDR highlights would swamp the contrast test).
float lumaOf(vec3 c) {
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    return l / (1.0 + l);
}
// FXAA (Lottes' console variant): 4 diagonal taps + the centre find the edge and its direction, then
// 2 or 4 taps along it. Only edges with enough contrast are touched.
vec3 sceneAA(vec2 uv) {
    vec3 rgbM = texture(uScene, uv).rgb;
    if (uAA <= 0.0) return rgbM;
    vec2 px = uTexel;
    float lNW = lumaOf(texture(uScene, uv + vec2(-1.0, -1.0) * px).rgb);
    float lNE = lumaOf(texture(uScene, uv + vec2(1.0, -1.0) * px).rgb);
    float lSW = lumaOf(texture(uScene, uv + vec2(-1.0, 1.0) * px).rgb);
    float lSE = lumaOf(texture(uScene, uv + vec2(1.0, 1.0) * px).rgb);
    float lM = lumaOf(rgbM);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
    float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    if (lMax - lMin < max(0.02, lMax * 0.12)) return rgbM;
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
    float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
    float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
    dir = clamp(dir * rcp, -8.0, 8.0) * px;
    vec3 rgbA = 0.5 * (texture(uScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture(uScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
    vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(uScene, uv - dir * 0.5).rgb + texture(uScene, uv + dir * 0.5).rgb);
    float lB = lumaOf(rgbB);
    vec3 aa = (lB < lMin || lB > lMax) ? rgbA : rgbB;
    return mix(rgbM, aa, uAA);
}
void main() {
    vec3 c = sceneAA(vUv) + texture(uBloom, vUv).rgb * uBloomK;
    float e = edgeOf(vUv);
    c *= 1.0 - uVignette * smoothstep(0.45, 1.25, e);
    float edge = smoothstep(0.4, 1.2, e);
    c = mix(c, vec3(1.4, 0.07, 0.03), clamp(uHit * edge * 0.75, 0.0, 1.0));
    c += vec3(1.0, 0.96, 0.9) * uFlash * 2.0 + vec3(0.45, 0.75, 1.2) * uWarp * (0.4 + edge);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float n = fract(sin(dot(vUv * 1000.0 + uTime * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
    gl_FragColor.rgb += (n - 0.5) * uGrain;
}
`;

const OVERLAY = /* glsl */ `
${EFFECTS}
varying vec2 vUv;
void main() {
    float e = edgeOf(vUv);
    float va = uVignette * smoothstep(0.45, 1.25, e) * 0.8;
    float ha = clamp(uHit * smoothstep(0.4, 1.2, e) * 0.6, 0.0, 1.0);
    float fa = clamp(uFlash + uWarp * 0.5 * (0.4 + smoothstep(0.4, 1.2, e)), 0.0, 1.0);
    // Premultiplied "over": black vignette, then red, then white / blue.
    vec3 c = vec3(0.0);
    float a = va;
    c = vec3(0.85, 0.05, 0.02) * ha + c * (1.0 - ha);
    a = ha + a * (1.0 - ha);
    vec3 fc = mix(vec3(1.0, 0.97, 0.92), vec3(0.7, 0.85, 1.0), clamp(uWarp, 0.0, 1.0));
    c = fc * fa + c * (1.0 - fa);
    a = fa + a * (1.0 - fa);
    gl_FragColor = vec4(c, a);
}
`;

export class Post {
    private high: boolean;
    /** MSAA samples the device allows (0 on touch), and whether the governor still allows them. */
    private readonly maxMsaa: number;
    private msaa: number;
    private hdr: THREE.WebGLRenderTarget | null = null;
    private readonly mips: THREE.WebGLRenderTarget[] = [];
    private readonly quadScene = new THREE.Scene();
    private readonly quad: THREE.Mesh;
    private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly prefilter: THREE.ShaderMaterial;
    private readonly down: THREE.ShaderMaterial;
    private readonly up: THREE.ShaderMaterial;
    private readonly composite: THREE.ShaderMaterial;
    private readonly overlay: THREE.ShaderMaterial;
    private readonly size = new THREE.Vector2();
    private w = 0;
    private h = 0;

    constructor(
        private readonly tracker: ResourceTracker,
        quality: "high" | "low",
        touch: boolean,
    ) {
        this.high = quality === "high";
        this.maxMsaa = touch ? 0 : 4;
        this.msaa = this.maxMsaa;
        const tri = tracker.track(fullscreenTriangle());
        const mk = (frag: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
            tracker.track(new THREE.ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }));
        this.prefilter = mk(PREFILTER, { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0.9 }, uKnee: { value: 0.5 }, uClampBr: { value: BLOOM_CLAMP } });
        this.down = mk(DOWN, { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
        this.up = mk(UP, { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
        const fx = () => ({ uVignette: { value: 0.5 }, uHit: { value: 0 }, uFlash: { value: 0 }, uWarp: { value: 0 }, uAspect: { value: new THREE.Vector2(1, 1) } });
        this.composite = mk(COMPOSITE, { uScene: { value: null }, uBloom: { value: null }, uBloomK: { value: 0.7 }, uGrain: { value: 0.02 }, uTime: { value: 0 }, uTexel: { value: new THREE.Vector2() }, uAA: { value: FXAA_FULL }, ...fx() }, { toneMapped: true });
        this.overlay = mk(OVERLAY, fx(), { transparent: true, premultipliedAlpha: true, blending: THREE.NormalBlending });
        this.quad = new THREE.Mesh(tri, this.composite);
        this.quad.frustumCulled = false;
        this.quadScene.add(this.quad);
    }

    get isHigh(): boolean {
        return this.high;
    }

    setQuality(q: "high" | "low"): void {
        const high = q === "high";
        if (high === this.high) return;
        this.high = high;
        if (!high) this.freeTargets();
    }

    /** Allow MSAA on the HDR target (when the device has it). The target is rebuilt on the next frame. */
    setMsaa(on: boolean): void {
        const samples = on ? this.maxMsaa : 0;
        if (samples === this.msaa) return;
        this.msaa = samples;
        this.w = this.h = 0; // ensureTargets compares sizes first: force the sample check
    }

    /**
     * The target the scene is drawn into this frame (the HDR target on the high path, else the
     * screen: null). Used to compile shaders ahead of time for the right output.
     */
    sceneTarget(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget | null {
        if (!this.high) return null;
        renderer.getDrawingBufferSize(this.size);
        this.ensureTargets(Math.max(1, Math.floor(this.size.x)), Math.max(1, Math.floor(this.size.y)));
        return this.hdr;
    }

    private freeTargets(): void {
        if (this.hdr) {
            this.tracker.untrack(this.hdr);
            this.hdr.dispose();
            this.hdr = null;
        }
        for (const m of this.mips) {
            this.tracker.untrack(m);
            m.dispose();
        }
        this.mips.length = 0;
        this.w = this.h = 0;
    }

    private ensureTargets(bw: number, bh: number): void {
        const k = Math.min(1, Math.sqrt(MAX_PIXELS / Math.max(1, bw * bh)));
        const w = Math.max(1, Math.floor(bw * k));
        const h = Math.max(1, Math.floor(bh * k));
        if (this.hdr && w === this.w && h === this.h) return;
        this.w = w;
        this.h = h;
        const samples = w * h <= MSAA_PIXELS ? this.msaa : 0;
        if (this.hdr && this.hdr.samples !== samples) {
            // The sample count is fixed at creation: rebuild the target.
            this.tracker.untrack(this.hdr);
            this.hdr.dispose();
            this.hdr = null;
        }
        if (!this.hdr) this.hdr = this.tracker.track(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: true }));
        if (this.mips.length === 0) {
            for (let i = 0; i < MIPS; i++) {
                this.mips.push(this.tracker.track(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })));
            }
        }
        this.hdr.setSize(w, h);
        let mw = w;
        let mh = h;
        for (let i = 0; i < MIPS; i++) {
            mw = Math.max(1, mw >> 1);
            mh = Math.max(1, mh >> 1);
            this.mips[i].setSize(mw, mh);
        }
    }

    private pass(renderer: THREE.WebGLRenderer, mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
        this.quad.material = mat;
        renderer.setRenderTarget(target);
        renderer.render(this.quadScene, this.quadCam);
    }

    private setEffects(mat: THREE.ShaderMaterial, p: Readonly<PostParams>, w: number, h: number): void {
        const u = mat.uniforms;
        u.uVignette.value = p.vignette;
        u.uHit.value = p.hit;
        u.uFlash.value = p.flash;
        u.uWarp.value = p.warp;
        // Elliptical falloff that follows the screen shape halfway (round on square screens).
        const a = Math.sqrt(w / Math.max(1, h));
        (u.uAspect.value as THREE.Vector2).set(a, 1 / a);
    }

    /**
     * Draw the scene with post-processing into `target` (usually null: the screen). The caller saves
     * and restores the renderer state; this sets the render target, clears and draws.
     */
    render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, p: Readonly<PostParams>, target: THREE.WebGLRenderTarget | null): void {
        if (target) this.size.set(target.width, target.height);
        else renderer.getDrawingBufferSize(this.size);
        const w = Math.max(1, Math.floor(this.size.x));
        const h = Math.max(1, Math.floor(this.size.y));

        if (!this.high) {
            renderer.setRenderTarget(target);
            renderer.clear(true, true, false);
            renderer.render(scene, camera);
            if (p.vignette > 0 || p.hit > 0.001 || p.flash > 0.001 || p.warp > 0.001) {
                this.setEffects(this.overlay, p, w, h);
                this.pass(renderer, this.overlay, target);
            }
            return;
        }

        this.ensureTargets(w, h);
        const hdr = this.hdr!;
        const hw = this.w;
        const hh = this.h;
        renderer.setRenderTarget(hdr);
        renderer.clear(true, true, false);
        renderer.render(scene, camera);

        // Bloom: threshold into mip 0, down the chain, then back up additively.
        const M = this.mips;
        this.prefilter.uniforms.uSrc.value = hdr.texture;
        this.prefilter.uniforms.uThreshold.value = p.bloomThreshold;
        (this.prefilter.uniforms.uTexel.value as THREE.Vector2).set(0.5 / hw, 0.5 / hh);
        this.pass(renderer, this.prefilter, M[0]);
        for (let i = 1; i < MIPS; i++) {
            this.down.uniforms.uSrc.value = M[i - 1].texture;
            (this.down.uniforms.uTexel.value as THREE.Vector2).set(1 / M[i - 1].width, 1 / M[i - 1].height);
            this.pass(renderer, this.down, M[i]);
        }
        for (let i = MIPS - 1; i > 0; i--) {
            this.up.uniforms.uSrc.value = M[i].texture;
            (this.up.uniforms.uTexel.value as THREE.Vector2).set(0.5 / M[i].width, 0.5 / M[i].height);
            this.pass(renderer, this.up, M[i - 1]);
        }

        const u = this.composite.uniforms;
        u.uScene.value = hdr.texture;
        u.uBloom.value = M[0].texture;
        u.uBloomK.value = p.bloom;
        u.uGrain.value = p.grain;
        u.uTime.value = p.time % 1000;
        (u.uTexel.value as THREE.Vector2).set(1 / hw, 1 / hh);
        u.uAA.value = hdr.samples > 0 ? FXAA_MSAA : FXAA_FULL;
        this.setEffects(this.composite, p, w, h);
        this.pass(renderer, this.composite, target);
    }

    dispose(): void {
        this.freeTargets();
        this.quadScene.clear();
    }
}
