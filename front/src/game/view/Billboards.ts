// Every additive light effect of the voyage in ONE draw call: round glows (engine glow, pickup halos,
// approach and gate lights, meteor heads) and streaks (meteor trails, sparks, catch bursts). An
// instanced quad expanded in the vertex shader: a glow faces the camera; a streak is a capsule from
// its head to head + axis, turned around its axis to face the camera, fading from head to tail.
// Written compactly each frame (begin / glow / streak / end): only the live count is uploaded, no
// allocation. Fogged like everything else (fades to black into the nebula), with a per-instance fog
// scale so beacons can shine from further away.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { FOG_PARS, type VoyageUniforms } from "./shaders";

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iAxis;   // xyz: head -> tail (world), w: half width
attribute vec4 iColor;  // rgb: colour x intensity, a: tail fade 0..1
attribute float iFog;   // fog distance scale
varying vec2 vLocal;    // along (u), across (u)
varying float vLen;
varying float vWidth;
varying vec4 vColor;
varying float vDist;
void main() {
    vec4 head = viewMatrix * vec4(iPos, 1.0);
    vec3 ax = (viewMatrix * vec4(iAxis.xyz, 0.0)).xyz;
    float w = iAxis.w;
    float len = length(ax);
    vec3 along;
    vec3 side;
    if (len < 1e-4) {
        along = vec3(1.0, 0.0, 0.0);
        side = vec3(0.0, 1.0, 0.0);
    } else {
        along = ax / len;
        side = cross(along, normalize(head.xyz));
        float sl = length(side);
        side = sl > 1e-4 ? side / sl : vec3(0.0, 1.0, 0.0);
    }
    // position.x in [-1, 1] spans [-w, len + w] along the axis; position.y spans [-w, w] across.
    float t = mix(-w, len + w, position.x * 0.5 + 0.5);
    float s = position.y * w;
    vec3 p = head.xyz + along * t + side * s;
    vLocal = vec2(t, s);
    vLen = len;
    vWidth = w;
    vColor = iColor;
    vDist = length(iPos - cameraPosition) * iFog;
    gl_Position = projectionMatrix * vec4(p, 1.0);
}
`;

const FRAG = /* glsl */ `
${FOG_PARS}
varying vec2 vLocal;
varying float vLen;
varying float vWidth;
varying vec4 vColor;
varying float vDist;
void main() {
    float t = vLocal.x;
    float dt = t < 0.0 ? -t : (t > vLen ? t - vLen : 0.0);
    float d = length(vec2(dt, vLocal.y)) / vWidth;
    if (d >= 1.0) discard;
    float g = 1.0 - d;
    float glow = g * g * (0.35 + 0.65 * g) + pow(g, 8.0) * 1.5;
    float along = vLen > 0.0 ? clamp(t / vLen, 0.0, 1.0) : 0.0;
    float fade = 1.0 - vColor.a * along;
    vec3 c = vColor.rgb * glow * fade * fade * (1.0 - voyageFog(vDist));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

/** Upload only the first n instances of an attribute. */
function upload(a: THREE.InstancedBufferAttribute, n: number): void {
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = true;
}

export class Billboards {
    readonly mesh: THREE.Mesh;
    private readonly geo: THREE.InstancedBufferGeometry;
    private readonly pos: THREE.InstancedBufferAttribute;
    private readonly axis: THREE.InstancedBufferAttribute;
    private readonly color: THREE.InstancedBufferAttribute;
    private readonly fog: THREE.InstancedBufferAttribute;
    private n = 0;
    /** Multiplier on every intensity written (reduced effects, fades). */
    gain = 1;

    constructor(
        readonly capacity: number,
        U: VoyageUniforms,
        tracker: ResourceTracker,
    ) {
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        this.pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        this.axis = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        this.color = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        this.fog = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
        for (const a of [this.pos, this.axis, this.color, this.fog]) a.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute("iPos", this.pos);
        g.setAttribute("iAxis", this.axis);
        g.setAttribute("iColor", this.color);
        g.setAttribute("iFog", this.fog);
        g.instanceCount = 0;
        this.geo = tracker.track(g);
        const mat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: VERT,
                fragmentShader: FRAG,
                uniforms: { uSkyA: U.uSkyA, uSkyB: U.uSkyB, uSkyMix: U.uSkyMix, uFog: U.uFog, uFogTint: U.uFogTint, uFlash: U.uFlash },
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            }),
        );
        this.mesh = new THREE.Mesh(g, mat);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 10;
        this.mesh.name = "voyage-glows";
    }

    begin(): void {
        this.n = 0;
    }

    /** A streak from (x, y, z) to (x, y, z) + (ax, ay, az), half width w; `tail` fades it towards the tail. */
    streak(x: number, y: number, z: number, ax: number, ay: number, az: number, w: number, r: number, g: number, b: number, tail = 1, fog = 1): void {
        if (this.n >= this.capacity || !(w > 0)) return;
        const i = this.n++;
        const P = this.pos.array as Float32Array;
        const A = this.axis.array as Float32Array;
        const C = this.color.array as Float32Array;
        P[i * 3] = x;
        P[i * 3 + 1] = y;
        P[i * 3 + 2] = z;
        A[i * 4] = ax;
        A[i * 4 + 1] = ay;
        A[i * 4 + 2] = az;
        A[i * 4 + 3] = w;
        const k = this.gain;
        C[i * 4] = r * k;
        C[i * 4 + 1] = g * k;
        C[i * 4 + 2] = b * k;
        C[i * 4 + 3] = tail;
        (this.fog.array as Float32Array)[i] = fog;
    }

    /** A round glow of radius w. */
    glow(x: number, y: number, z: number, w: number, r: number, g: number, b: number, fog = 1): void {
        this.streak(x, y, z, 0, 0, 0, w, r, g, b, 0, fog);
    }

    end(): void {
        const n = this.n;
        this.geo.instanceCount = n;
        if (n === 0) return;
        upload(this.pos, n);
        upload(this.axis, n);
        upload(this.color, n);
        upload(this.fog, n);
    }

    get count(): number {
        return this.n;
    }
}
