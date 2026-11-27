// The voyage's sky: a procedural nebula per sector, baked into cube render targets off the hot path,
// drawn as a dome around the camera with a cross-fade between two sectors, and used as the scene's
// environment (reflections on the ship and the ice) and as the colour of the sky fog (shaders.ts).
//
// BAKE. The sky-gen shader (domain-warped fbm in two or three colour layers from the sector palette,
// a galaxy band with dust lanes, faint unresolved star dust (the stars themselves are Stars.ts), a distant sun
// with its glow, a broad glow lobe) runs once per texel into a half-float cube (512^2 faces on high,
// 256^2 on low; mipmapped, the fog samples a blurred mip), then into a small 64^2 cube that goes
// through PMREM for the environment. skyPlan.planBake() schedules it: the visible sector is baked at
// once (at load or after a jump), the next one a face per frame while the current one is on screen.
//
// DOME. A unit box drawn first, depth off, at the far plane, sampling both cubes and the lightning
// flash of the nebula. Every resource is tracked; the PMREM targets and generator are disposed here.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { LOOKS, type SkyBlend, type SkyLook } from "./palette";
import { NOISE_GLSL, type VoyageUniforms } from "./shaders";
import { BAKE_STEPS, newBakeJob, planBake, type SkySlot } from "./skyPlan";

const GEN_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const GEN_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uDeep;
uniform vec3 uNebA;
uniform vec3 uNebB;
uniform vec3 uNebC;
uniform vec4 uNeb; // amount, scale, warp, stars
uniform vec3 uGlowDir;
uniform vec3 uGlow;
uniform vec3 uBandN;
uniform vec3 uBand;
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform float uSunSize;
uniform vec3 uSeed;
uniform float uStarSigma;
uniform vec2 uStarGrid; // x: cell scale factor, y: density factor (coarser cells on low)
uniform float uStarsOn;
${NOISE_GLSL}

// One layer of stars: cells of 1/scale rad, a star in some of them; the 8 cells around the nearest
// corner are tested so no star is clipped by its cell.
vec3 starLayer(vec3 d, float scale, float density, float bright) {
    vec3 p = d * scale;
    vec3 base = floor(p - 0.5);
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 8; i++) {
        vec3 c = base + vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1));
        vec3 h = vHash3(c + uSeed);
        if (h.x > density) continue;
        vec3 sp = c + 0.2 + 0.6 * vHash3(c * 1.7 + 11.3);
        float r = length(p - sp) / scale;
        float g = exp(-(r * r) / (uStarSigma * uStarSigma));
        float mag = bright * (0.08 + 4.0 * pow(h.y, 9.0));
        vec3 tint = mix(vec3(0.62, 0.74, 1.0), vec3(1.0, 0.8, 0.58), h.z * h.z);
        acc += tint * (g * mag);
    }
    return acc;
}

void main() {
    vec3 d = normalize(vDir);
    float amount = uNeb.x;
    vec3 p = d * uNeb.y + uSeed;
    // Domain-warped fbm (Quilez): two levels of warp, then the density.
    vec3 q = vec3(vFbm(p), vFbm(p + vec3(5.2, 1.3, 2.8)), vFbm(p + vec3(1.7, 9.2, 4.1)));
    vec3 r = vec3(vFbm(p + uNeb.z * q + vec3(1.7, 9.2, 0.3)), vFbm(p + uNeb.z * q + vec3(8.3, 2.8, 1.1)), 0.0);
    float n = vFbm(p + uNeb.z * vec3(r.x, r.y, r.x));
    float body = smoothstep(0.62 - 0.3 * amount, 0.9, n);
    float wisps = pow(clamp(r.x, 0.0, 1.0), 3.0);
    float ridge = pow(1.0 - abs(2.0 * n - 1.0), 10.0) * body;
    float dust = smoothstep(0.5, 0.78, q.y);
    vec3 neb = uNebA * body * (0.5 + q.x) + uNebB * wisps * (0.35 + r.y) + uNebC * ridge;
    neb *= (1.0 - 0.75 * dust) * amount;

    vec3 col = uDeep + neb;
    col += uGlow * pow(max(dot(d, uGlowDir), 0.0), 3.0) * (0.6 + n);

    // Galaxy band with dust lanes.
    float bd = dot(d, uBandN);
    float band = exp(-bd * bd * 26.0);
    float lanes = smoothstep(0.42, 0.7, vFbm(d * 9.0 + uSeed.zxy));
    col += uBand * band * (0.45 + vFbm(d * 4.0 + uSeed.yzx)) * (1.0 - 0.75 * lanes);

    // Unresolved star dust, mostly in the galaxy band, veiled by the nebula. Only faint: the crisp,
    // pixel-sized stars are points drawn over the sky (Stars.ts); stars baked into a texel 2-3 screen
    // pixels wide read as soft blobs.
    if (uStarsOn > 0.5) {
        float veil = 1.0 - 0.75 * body * amount;
        vec3 s = starLayer(d, 95.0 * uStarGrid.x, 0.1 * uStarGrid.y * uNeb.w * (0.25 + 3.0 * band), 0.22);
        col += s * veil;
    }

    // Sun: a defined disc (a crisp limb), a tight corona, a soft halo and a wide faint glow. A broad
    // corona bloomed into a blown-out blob with no disc.
    float ang = acos(clamp(dot(d, uSunDir), -1.0, 1.0));
    float disc = 1.0 - smoothstep(uSunSize * 0.88, uSunSize, ang);
    float glow = exp(-ang / (uSunSize * 1.4)) * 0.2 + exp(-ang / (uSunSize * 6.0)) * 0.045 + exp(-ang * 2.5) * 0.025;
    col += uSun * (disc + glow);

    gl_FragColor = vec4(col, 1.0);
}
`;

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4((viewMatrix * vec4(position, 0.0)).xyz, 1.0);
    gl_Position = p.xyww;
    gl_Position.z = gl_Position.w * 0.99999;
}
`;

const DOME_FRAG = /* glsl */ `
varying vec3 vDir;
uniform samplerCube uSkyA;
uniform samplerCube uSkyB;
uniform float uSkyMix;
uniform vec3 uFlash;
uniform vec3 uFlashDir;
void main() {
    vec3 d = normalize(vDir);
    vec3 c = mix(texture(uSkyA, d).rgb, texture(uSkyB, d).rgb, uSkyMix);
    c += uFlash * (0.25 + 1.6 * pow(max(dot(d, uFlashDir), 0.0), 5.0));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

interface Slot extends SkySlot {
    readonly rt: THREE.WebGLCubeRenderTarget;
    readonly env: THREE.WebGLCubeRenderTarget;
    pmrem: THREE.WebGLRenderTarget | null;
}

/** Environment cube size (faces) before PMREM. */
const ENV_SIZE = 64;

export class Sky {
    readonly dome: THREE.Mesh;
    private readonly slots: Slot[] = [];
    private readonly genScene = new THREE.Scene();
    private readonly genMat: THREE.ShaderMaterial;
    private readonly cubeCam: THREE.CubeCamera;
    private pmrem: THREE.PMREMGenerator | null = null;
    private readonly job = newBakeJob();
    private envSlot = -1;
    /** The faces' texel angle drives the star size, so stars stay crisp at both resolutions. */
    private readonly starSigma: number;
    /** Star cell scale and density factors (see the constructor). */
    private readonly starGrid: THREE.Vector2;

    constructor(
        tracker: ResourceTracker,
        private readonly U: VoyageUniforms,
        quality: "high" | "low",
        private readonly seed: number,
    ) {
        const size = quality === "high" ? 512 : 256;
        // A star's Gaussian must fade out within half a star cell (starLayer only tests the 8 cells
        // around the nearest corner), or it is clipped into a square and the sky fills with blocks.
        // Low: a texel spans about 1.6 cells of the fine layer, so the cells are twice as coarse and a
        // little more often occupied, and the stars stay under a texel: fine specks once magnified
        // (one-texel-wide stars read as big soft squares on a phone).
        this.starSigma = (Math.PI / 2 / size) * (quality === "high" ? 0.85 : 0.6);
        this.starGrid = quality === "high" ? new THREE.Vector2(1, 1) : new THREE.Vector2(0.5, 1.5);
        for (let i = 0; i < 2; i++) {
            const rt = tracker.track(
                new THREE.WebGLCubeRenderTarget(size, {
                    type: THREE.HalfFloatType,
                    generateMipmaps: true,
                    minFilter: THREE.LinearMipmapLinearFilter,
                    magFilter: THREE.LinearFilter,
                    depthBuffer: false,
                }),
            );
            const env = tracker.track(
                new THREE.WebGLCubeRenderTarget(ENV_SIZE, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, depthBuffer: false }),
            );
            this.slots.push({ rt, env, pmrem: null, sector: -1, step: 0 });
        }
        this.genMat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: GEN_VERT,
                fragmentShader: GEN_FRAG,
                side: THREE.BackSide,
                depthTest: false,
                depthWrite: false,
                uniforms: {
                    uDeep: { value: new THREE.Vector3() },
                    uNebA: { value: new THREE.Vector3() },
                    uNebB: { value: new THREE.Vector3() },
                    uNebC: { value: new THREE.Vector3() },
                    uNeb: { value: new THREE.Vector4() },
                    uGlowDir: { value: new THREE.Vector3() },
                    uGlow: { value: new THREE.Vector3() },
                    uBandN: { value: new THREE.Vector3() },
                    uBand: { value: new THREE.Vector3() },
                    uSunDir: { value: new THREE.Vector3() },
                    uSun: { value: new THREE.Vector3() },
                    uSunSize: { value: 0.01 },
                    uSeed: { value: new THREE.Vector3() },
                    uStarSigma: { value: this.starSigma },
                    uStarGrid: { value: this.starGrid },
                    uStarsOn: { value: 1 },
                },
            }),
        );
        const box = tracker.track(new THREE.BoxGeometry(2, 2, 2));
        const gen = new THREE.Mesh(box, this.genMat);
        gen.frustumCulled = false;
        this.genScene.add(gen);
        this.cubeCam = new THREE.CubeCamera(0.1, 10, this.slots[0].rt);

        const domeMat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: DOME_VERT,
                fragmentShader: DOME_FRAG,
                side: THREE.BackSide,
                depthTest: false,
                depthWrite: false,
                uniforms: { uSkyA: U.uSkyA, uSkyB: U.uSkyB, uSkyMix: U.uSkyMix, uFlash: U.uFlash, uFlashDir: U.uFlashDir },
            }),
        );
        this.dome = new THREE.Mesh(box, domeMat);
        this.dome.frustumCulled = false;
        this.dome.renderOrder = -1000;
        this.dome.name = "voyage-sky";
    }

    /** Top mip level used for the fog haze (a ~16 texel face: the nebula colour without the stars). */
    get hazeLod(): number {
        return Math.max(0, Math.log2(this.slots[0].rt.width) - 4);
    }

    /**
     * Bake what this frame needs, then point the dome and the fog at the two visible sectors.
     * Returns the environment texture (PMREM of the dominant sector) or null before the first bake.
     * Leaves the renderer's render target as it found it.
     */
    update(renderer: THREE.WebGLRenderer, blend: Readonly<SkyBlend>): THREE.Texture | null {
        const job = planBake(this.slots, blend.a, blend.b, blend.k, this.job);
        if (job) {
            const slot = this.slots[job.slot];
            if (slot.sector !== job.sector) {
                slot.sector = job.sector;
                slot.step = 0;
                if (this.envSlot === job.slot) this.envSlot = -1;
            }
            const prevTarget = renderer.getRenderTarget();
            const prevFace = renderer.getActiveCubeFace();
            const prevMip = renderer.getActiveMipmapLevel();
            do this.bakeStep(renderer, slot);
            while (job.now && slot.step < BAKE_STEPS);
            renderer.setRenderTarget(prevTarget, prevFace, prevMip);
        }
        const sa = this.find(blend.a);
        const sb = this.find(blend.b);
        const A = sa >= 0 && this.slots[sa].step >= BAKE_STEPS ? this.slots[sa] : null;
        const B = sb >= 0 && this.slots[sb].step >= BAKE_STEPS ? this.slots[sb] : A;
        this.U.uSkyA.value = A ? A.rt.texture : null;
        this.U.uSkyB.value = B ? B.rt.texture : null;
        this.U.uSkyMix.value = B && B !== A ? blend.k : 0;
        const env = blend.k >= 0.5 && B ? B : A;
        this.envSlot = env ? this.slots.indexOf(env) : -1;
        return env?.pmrem?.texture ?? null;
    }

    private find(sector: number): number {
        for (let i = 0; i < this.slots.length; i++) if (this.slots[i].sector === sector) return i;
        return -1;
    }

    private setLook(sky: SkyLook, sector: number): void {
        const u = this.genMat.uniforms;
        (u.uDeep.value as THREE.Vector3).fromArray(sky.deep);
        (u.uNebA.value as THREE.Vector3).fromArray(sky.nebA);
        (u.uNebB.value as THREE.Vector3).fromArray(sky.nebB);
        (u.uNebC.value as THREE.Vector3).fromArray(sky.nebC);
        (u.uNeb.value as THREE.Vector4).set(sky.nebAmount, sky.nebScale, sky.warp, sky.stars);
        (u.uGlowDir.value as THREE.Vector3).fromArray(sky.glowDir);
        (u.uGlow.value as THREE.Vector3).fromArray(sky.glow);
        (u.uBandN.value as THREE.Vector3).fromArray(sky.bandN);
        (u.uBand.value as THREE.Vector3).fromArray(sky.band);
        (u.uSunDir.value as THREE.Vector3).fromArray(sky.sunDir);
        (u.uSun.value as THREE.Vector3).fromArray(sky.sun);
        u.uSunSize.value = sky.sunSize;
        // Different clouds per sector and per voyage seed (kept small: float precision in the hash).
        const h = ((this.seed * 2654435761) >>> 0) / 4294967296;
        (u.uSeed.value as THREE.Vector3).set(13.7 * sector + 40 * h, 7.3 * sector + 3.1, 5.9 * sector + 17 * h);
    }

    /** One bake step for a slot: steps 0-5 sky faces, 6-11 environment faces, 12 the PMREM. */
    private bakeStep(renderer: THREE.WebGLRenderer, slot: Slot): void {
        const step = slot.step;
        const look = LOOKS[Math.min(LOOKS.length - 1, Math.max(0, slot.sector))].sky;
        if (step < 12) {
            this.setLook(look, slot.sector);
            const cam = this.cubeCam;
            if (cam.coordinateSystem !== renderer.coordinateSystem) {
                cam.coordinateSystem = renderer.coordinateSystem;
                cam.updateCoordinateSystem();
            }
            cam.updateMatrixWorld();
            const env = step >= 6;
            const face = step % 6;
            const target = env ? slot.env : slot.rt;
            this.genMat.uniforms.uStarsOn.value = env ? 0 : 1;
            // Mipmaps are generated when the last face is drawn (like CubeCamera.update).
            target.texture.generateMipmaps = !env && face === 5;
            renderer.setRenderTarget(target, face);
            renderer.render(this.genScene, cam.children[face] as THREE.Camera);
            if (!env && face === 5) target.texture.generateMipmaps = true;
        } else {
            if (!this.pmrem) {
                this.pmrem = new THREE.PMREMGenerator(renderer);
            }
            slot.pmrem = this.pmrem.fromCubemap(slot.env.texture as unknown as THREE.CubeTexture, slot.pmrem);
        }
        slot.step++;
    }

    dispose(): void {
        for (const s of this.slots) {
            s.pmrem?.dispose();
            s.pmrem = null;
        }
        this.pmrem?.dispose();
        this.pmrem = null;
        this.genScene.clear();
    }
}
