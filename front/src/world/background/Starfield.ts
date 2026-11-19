// Placeholder space background: twinkling points with a slow drift and pointer parallax.

import * as THREE from "three";
import type { BackgroundInitOptions, BackgroundLayer, BackgroundUpdateContext } from "./BackgroundLayer";

const PARALLAX = (2 * Math.PI) / 180; // +-2 deg

const VERT = /* glsl */ `
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform float uPixelRatio;
uniform float uTwinkle;
varying float vAlpha;
void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float tw = 0.65 + 0.35 * sin(uTime * (0.6 + fract(aPhase * 7.13) * 1.8) + aPhase * 6.2831);
    vAlpha = mix(0.8, tw, uTwinkle);
    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform vec3 uColorA;
uniform vec3 uColorB;
varying float vAlpha;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.0, d) * vAlpha;
    gl_FragColor = vec4(mix(uColorA, uColorB, d * 2.0), a);
}`;

export class Starfield implements BackgroundLayer {
    readonly scene = new THREE.Scene();
    readonly camera = new THREE.PerspectiveCamera(50, 1, 1, 400);
    animated = true;
    private points: THREE.Points | null = null;
    private material: THREE.ShaderMaterial | null = null;
    private geometry: THREE.BufferGeometry | null = null;
    private yaw = 0;
    private pitch = 0;

    init(renderer: THREE.WebGLRenderer, opts: BackgroundInitOptions): void {
        const count = opts.quality === "low" ? 900 : 2500;
        const pos = new Float32Array(count * 3);
        const size = new Float32Array(count);
        const phase = new Float32Array(count);
        // Deterministic PRNG so the sky is stable between visits.
        let seed = 1337;
        const rnd = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        for (let i = 0; i < count; i++) {
            const u = rnd() * 2 - 1;
            const th = rnd() * Math.PI * 2;
            const r = 120 + rnd() * 150;
            const s = Math.sqrt(1 - u * u);
            pos[i * 3] = r * s * Math.cos(th);
            pos[i * 3 + 1] = r * u;
            pos[i * 3 + 2] = r * s * Math.sin(th);
            const big = rnd();
            size[i] = big > 0.985 ? 3.4 : big > 0.9 ? 2.2 : 1.2 + rnd() * 0.6;
            phase[i] = rnd();
        }
        this.geometry = new THREE.BufferGeometry();
        this.geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        this.geometry.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
        this.geometry.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
        this.material = new THREE.ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uTime: { value: 0 },
                uPixelRatio: { value: renderer.getPixelRatio() },
                uTwinkle: { value: opts.reducedMotion ? 0 : 1 },
                uColorA: { value: new THREE.Color("#ffffff") },
                uColorB: { value: new THREE.Color("#8fb0ff") },
            },
        });
        this.points = new THREE.Points(this.geometry, this.material);
        this.points.frustumCulled = false;
        this.scene.add(this.points);
        this.scene.background = new THREE.Color("#060612");
        this.animated = !opts.reducedMotion;
        this.renderer = renderer;
    }

    private renderer: THREE.WebGLRenderer | null = null;

    update(dt: number, t: number, ctx: BackgroundUpdateContext): void {
        if (!this.points || !this.material) return;
        this.material.uniforms.uTime.value = t;
        if (this.renderer) this.material.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
        this.material.uniforms.uTwinkle.value = ctx.reducedMotion ? 0 : 1;
        if (!ctx.reducedMotion) {
            this.points.rotation.y += dt * 0.004;
            this.points.rotation.x += dt * 0.0012;
        }
        // Pointer parallax (eased), independent of the big cube.
        const k = ctx.reducedMotion ? 1 : 1 - Math.exp(-dt * 3);
        this.yaw += (-ctx.pointer.x * PARALLAX - this.yaw) * k;
        this.pitch += (ctx.pointer.y * PARALLAX - this.pitch) * k;
        this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    }

    resize(width: number, height: number): void {
        this.camera.aspect = width / Math.max(1, height);
        this.camera.updateProjectionMatrix();
    }

    dispose(): void {
        this.geometry?.dispose();
        this.material?.dispose();
        if (this.points) this.scene.remove(this.points);
        this.points = null;
        this.geometry = null;
        this.material = null;
        this.renderer = null;
    }
}
