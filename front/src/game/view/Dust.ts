// Space dust and speed streaks: a few hundred motes in a box that wraps around the camera (in the
// vertex shader: no CPU work per mote), drawn as additive capsules stretched along the camera's
// motion, so the near ones streak past and give the sense of speed while the far ones are specks.
// They fade near the edges of the box and right in front of the lens. Reduced motion: specks only
// (no streaks). One draw call; the CPU only uploads the camera position and velocity.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";

/** Size of the wrapping box (u). */
const BOX = 70;

const VERT = /* glsl */ `
attribute vec4 iSeed; // xyz: position in the box (0..1), w: brightness / size
uniform vec3 uCamMod;  // camera position modulo the box
uniform vec3 uVel;     // camera velocity (world, u/s)
uniform float uStreak; // exposure time of the streaks (s)
uniform float uBox;
varying vec2 vLocal;
varying float vLen;
varying float vWidth;
varying float vAlpha;
void main() {
    vec3 rel = mod(iSeed.xyz * uBox - uCamMod, uBox) - 0.5 * uBox;
    float dist = length(rel);
    float w = 0.012 + 0.02 * iSeed.w;
    vec4 head = viewMatrix * vec4(cameraPosition + rel, 1.0);
    // The mote moves at -uVel relative to the camera: its tail points where it came from.
    vec3 ax = (viewMatrix * vec4(uVel * uStreak, 0.0)).xyz;
    float len = length(ax);
    vec3 along = len > 1e-4 ? ax / len : vec3(1.0, 0.0, 0.0);
    vec3 side = cross(along, normalize(head.xyz));
    float sl = length(side);
    side = sl > 1e-4 ? side / sl : vec3(0.0, 1.0, 0.0);
    float t = mix(-w, len + w, position.x * 0.5 + 0.5);
    vec3 p = head.xyz + along * t + side * (position.y * w);
    vLocal = vec2(t, position.y * w);
    vLen = len;
    vWidth = w;
    vAlpha = (0.35 + 0.65 * iSeed.w) * (1.0 - smoothstep(0.3 * uBox, 0.5 * uBox, dist)) * smoothstep(1.0, 3.0, dist);
    gl_Position = projectionMatrix * vec4(p, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
varying vec2 vLocal;
varying float vLen;
varying float vWidth;
varying float vAlpha;
void main() {
    float t = vLocal.x;
    float dt = t < 0.0 ? -t : (t > vLen ? t - vLen : 0.0);
    float d = length(vec2(dt, vLocal.y)) / vWidth;
    if (d >= 1.0) discard;
    float g = 1.0 - d;
    // Longer streaks spread the same light: keep their brightness per pixel modest.
    float spread = 1.0 / (1.0 + vLen * 0.35);
    float tail = vLen > 0.0 ? 1.0 - 0.8 * clamp(t / vLen, 0.0, 1.0) : 1.0;
    gl_FragColor = vec4(uColor * (g * g * vAlpha * tail * (0.4 + 0.6 * spread)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

const wrap = (v: number): number => ((v % BOX) + BOX) % BOX;

export class Dust {
    readonly mesh: THREE.Mesh;
    private readonly mat: THREE.ShaderMaterial;

    constructor(count: number, tracker: ResourceTracker, seed: number) {
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        const s = new Float32Array(count * 4);
        let h = (seed ^ 0x9e3779b9) >>> 0;
        const rnd = () => {
            h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
            return h / 4294967296;
        };
        for (let i = 0; i < count; i++) {
            s[i * 4] = rnd();
            s[i * 4 + 1] = rnd();
            s[i * 4 + 2] = rnd();
            s[i * 4 + 3] = rnd() ** 3;
        }
        g.setAttribute("iSeed", new THREE.InstancedBufferAttribute(s, 4));
        g.instanceCount = count;
        tracker.track(g);
        this.mat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: VERT,
                fragmentShader: FRAG,
                uniforms: {
                    uCamMod: { value: new THREE.Vector3() },
                    uVel: { value: new THREE.Vector3() },
                    uStreak: { value: 0.05 },
                    uBox: { value: BOX },
                    uColor: { value: new THREE.Vector3(1, 1, 1) },
                },
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            }),
        );
        this.mesh = new THREE.Mesh(g, this.mat);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 9;
        this.mesh.name = "voyage-dust";
    }

    /**
     * Camera position and velocity (world), the streak exposure (s; 0 = specks) and the tint.
     * The position is wrapped on the CPU in double precision so the shader stays precise far out.
     */
    update(cam: THREE.Vector3, vel: THREE.Vector3, streak: number, r: number, g: number, b: number): void {
        const u = this.mat.uniforms;
        (u.uCamMod.value as THREE.Vector3).set(wrap(cam.x), wrap(cam.y), wrap(cam.z));
        (u.uVel.value as THREE.Vector3).copy(vel);
        u.uStreak.value = streak;
        (u.uColor.value as THREE.Vector3).set(r, g, b);
    }
}
