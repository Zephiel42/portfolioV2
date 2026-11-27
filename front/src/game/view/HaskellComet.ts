// The Haskell comet (easter egg): once per voyage, in the comet tail, a real little comet whose icy
// nucleus carries the Haskell logo (the ">" chevron, the lambda and the bars of >>=, in the classic
// purple palette, glowing) plays around the track along an erratic, unpredictable path (cometPath.ts:
// pure, view-only, never inside the flyable disc), trailing a wide violet-to-pink tail.
//
// HEAD. One small mesh turned to face the camera every frame (with a little wobble), so the logo
// always faces the ship and is never distorted by any curvature: a luminous icy nucleus (a lumpy disc shaded as a sphere lit by the sector sun:
// lavender frost over violet ice, glowing from within, white-hot at its heart, with a violet limb)
// and the logo on it as an emissive decal in the Haskell purples, white-hot towards its centre and
// bright enough to bloom. Around it, an additive coma: a hot core glow, a violet coma and a wide
// lavender halo. The head is drawn after the additive glows, so the coma surrounds it without washing
// the logo out. The view keeps far rocks out of CLEAR_R around it (Hazards.clearZone).
//
// TAIL, in two parts. The DUST tail is the comet's own recent path as seen from the ship (the path is
// a pure function of time, so its past poses are simply evaluated at earlier times, placed relative
// to where the ship is now and streaming back a little), drawn as ONE wide additive ribbon that faces
// the camera: soft across its width, widening away from the head, violet at the head through pink to
// nothing at its end, so its zig-zags and loops read as a glowing comet tail, shedding twinkling ice
// sparkles. The ION tail is a long, straight blue-white streak pointing away from the sun. The ribbon
// stops well ahead of the camera. Allocation free per frame.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { newFrame, paceS } from "../sim/track";
import type { Track, TrackFrame } from "../sim/types";
import type { Billboards } from "./Billboards";
import { COMET_T0, cometPose, newCometPose } from "./cometPath";
import { haskellLogo } from "./setPieceGeometry";
import { FOG_PARS, NOISE_GLSL, type VoyageUniforms } from "./shaders";

/** World size of one unit of the logo's 17 x 12 drawing (u): the logo is about 10.5 u wide. */
const LOGO_SCALE = 0.62;
/** Radius of the icy nucleus behind the logo (drawing units). */
const NUCLEUS_R = 11.6;
/** The logo's palette, this many times its flat colours: an emissive decal glowing on the ice. */
const LOGO_GAIN = 8;
/** Fog distance scale of the comet's glows and logo (it shows from further away than hazards). */
const FOG_SCALE = 0.45;
/** Tail: time between samples of the past path (s), and how fast it streams back from the head (u/s). */
const TRAIL_DT = 0.07;
const TRAIL_DRIFT = 14;
/** The tail stops this far ahead of the ship (u): it never reaches the camera. */
const TRAIL_NEAR = 14;
/** Tail ribbon half width at the head and at its far end (u). */
const TAIL_W0 = 1.8;
const TAIL_W1 = 6;

const LOGO_VERT = /* glsl */ `
attribute vec3 color;
attribute float aIce;
varying vec3 vColor;
varying vec3 vRay;
varying vec2 vP;
varying float vIce;
void main() {
    vColor = color;
    vIce = aIce;
    vP = position.xy / ${NUCLEUS_R.toFixed(2)};
    vec4 w = modelMatrix * vec4(position, 1.0);
    vRay = w.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const LOGO_FRAG = /* glsl */ `
${FOG_PARS}
${NOISE_GLSL}
uniform float uOpacity;
uniform vec3 uLight; // towards the sun, in the head's own (camera-facing) frame
varying vec3 vColor;
varying vec3 vRay;
varying vec2 vP;
varying float vIce;
void main() {
    vec3 c;
    float a = 1.0;
    float heart = 1.0 - smoothstep(0.0, 0.62, length(vP));
    if (vIce > 0.5) {
        // The nucleus: a lumpy ball of violet ice under lavender frost, lit by the sun and glowing
        // from within (white-hot at its heart), with a bright violet limb. A comet, not dark rock.
        float ang = atan(vP.y, vP.x);
        float lump = 0.92 + 0.05 * sin(ang * 3.0 + 1.3) + 0.03 * sin(ang * 7.0);
        float r = length(vP) / lump;
        if (r > 1.0) discard;
        vec3 n = vec3(vP / lump, sqrt(max(0.0, 1.0 - r * r)));
        float h = 0.55 * vNoise(vec3(vP * 4.0, 1.0)) + 0.3 * vNoise(vec3(vP * 11.0, 3.0)) + 0.15 * vNoise(vec3(vP * 29.0, 5.0));
        float frost = smoothstep(0.45, 0.7, h);
        vec3 iceDeep = mix(vec3(0.07, 0.04, 0.16), vec3(0.16, 0.1, 0.3), h);
        vec3 ice = mix(iceDeep, vec3(0.62, 0.58, 0.92), frost);
        // Pits: darker where the noise is low.
        ice *= 0.7 + 0.3 * smoothstep(0.18, 0.4, h);
        float lit = 0.25 + 0.9 * max(dot(n, uLight), 0.0);
        float rim = pow(1.0 - n.z, 2.5);
        c = ice * lit + vec3(0.55, 0.3, 1.1) * rim * 0.9 + vec3(0.7, 0.55, 1.1) * heart * heart * 0.35 + vec3(0.1, 0.05, 0.22);
        a = smoothstep(1.0, 0.93, r);
    } else {
        // The logo: emissive (independent of the light), so it always reads, with a violet floor so
        // the darkest stroke (the ">" chevron) still stands out, white-hot towards the centre.
        c = vColor + vec3(0.14, 0.07, 0.3);
        c = mix(c, vec3(1.5, 1.3, 1.8), 0.16 * heart * heart);
    }
    c = mix(c, voyageHaze(normalize(vRay)), voyageFog(length(vRay) * ${FOG_SCALE.toFixed(2)}));
    gl_FragColor = vec4(c, a * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

const TAIL_VERT = /* glsl */ `
attribute vec3 color;
attribute float aSide;
varying vec3 vColor;
varying float vSide;
varying float vDist;
void main() {
    vColor = color;
    vSide = aSide;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vDist = length(w.xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const TAIL_FRAG = /* glsl */ `
${FOG_PARS}
varying vec3 vColor;
varying float vSide;
varying float vDist;
void main() {
    // Soft across the width (a gaussian-like profile): a glowing veil, not a hard-edged band.
    float across = 1.0 - vSide * vSide;
    float k = across * across * (1.0 - voyageFog(vDist * ${FOG_SCALE.toFixed(2)}));
    gl_FragColor = vec4(vColor * k, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

/** The head: the nucleus disc (aIce 1) and the logo decal on it (aIce 0), facing +z. */
function cometHead(): THREE.BufferGeometry {
    const disc = new THREE.CircleGeometry(NUCLEUS_R, 48).toNonIndexed();
    disc.deleteAttribute("uv");
    disc.deleteAttribute("normal");
    const nd = disc.getAttribute("position").count;
    disc.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nd * 3), 3));
    disc.setAttribute("aIce", new THREE.BufferAttribute(new Float32Array(nd).fill(1), 1));
    const logo = haskellLogo(0, 0, LOGO_GAIN);
    logo.setAttribute("aIce", new THREE.BufferAttribute(new Float32Array(logo.getAttribute("position").count), 1));
    const g = mergeGeometries([disc, logo], false);
    disc.dispose();
    logo.dispose();
    if (!g) throw new Error("voyage geometry: comet head merge failed");
    g.computeBoundingSphere();
    return g;
}

/** Tail colour along the ribbon, a = 0 at the head .. 1 at its end (linear RGB, before fading). */
function tailColour(a: number, out: THREE.Vector3): THREE.Vector3 {
    // Violet at the head, magenta-pink in the middle, a dusky rose at the end.
    if (a < 0.45) {
        const t = a / 0.45;
        return out.set(0.55 + 0.6 * t, 0.3 + 0.05 * t, 1.25 - 0.45 * t);
    }
    const t = (a - 0.45) / 0.55;
    return out.set(1.15 - 0.35 * t, 0.35 - 0.1 * t, 0.8 - 0.2 * t);
}

export class HaskellComet {
    /** Radius (u) kept clear of far rocks around the head (Hazards.clearZone). */
    static readonly CLEAR_R = 15;
    /** Head and tail (add this to the scene). */
    readonly group = new THREE.Group();
    readonly mesh: THREE.Mesh;
    private readonly mat: THREE.ShaderMaterial;
    private readonly tail: THREE.Mesh;
    private readonly tailPos: THREE.BufferAttribute;
    private readonly tailCol: THREE.BufferAttribute;
    private readonly pose = newCometPose();
    private readonly past = newCometPose();
    private readonly f: TrackFrame = newFrame();
    private readonly trail: number;
    /** Tail points (head + trail samples): x, y, z each, and how many are valid this frame. */
    private readonly pts: Float32Array;
    private readonly q = new THREE.Quaternion();
    private readonly z = new THREE.Vector3(0, 0, 1);
    private readonly toCam = new THREE.Vector3();
    private readonly w = new THREE.Vector3();
    private readonly col = new THREE.Vector3();
    private readonly qi = new THREE.Quaternion();
    private readonly light = new THREE.Vector3(0, 0, 1);
    /** Current head position (world), for tests and effects. */
    readonly head = new THREE.Vector3();
    /** Whether the comet is drawn this frame. */
    active = false;

    constructor(
        tracker: ResourceTracker,
        private readonly U: VoyageUniforms,
        private readonly track: Track,
        quality: "high" | "low",
    ) {
        this.trail = quality === "high" ? 40 : 20;
        this.mat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: LOGO_VERT,
                fragmentShader: LOGO_FRAG,
                transparent: true,
                depthWrite: true,
                side: THREE.DoubleSide,
                uniforms: {
                    uSkyA: U.uSkyA,
                    uSkyB: U.uSkyB,
                    uSkyMix: U.uSkyMix,
                    uFog: U.uFog,
                    uFogTint: U.uFogTint,
                    uFlash: U.uFlash,
                    uOpacity: { value: 0 },
                    uLight: { value: this.light },
                },
            }),
        );
        this.mesh = new THREE.Mesh(tracker.track(cometHead()), this.mat);
        this.mesh.scale.setScalar(LOGO_SCALE);
        this.mesh.name = "voyage-haskell-comet";
        // Drawn after the additive glows: its own coma and tail (which point back at the ship, the sun
        // being ahead) stream out from behind the head instead of veiling the logo.
        this.mesh.renderOrder = 11;
        this.mesh.visible = false;
        this.mesh.frustumCulled = false;

        // Tail ribbon: trail + 1 points, two vertices each (sides -1 / +1), quads between points.
        const np = this.trail + 1;
        this.pts = new Float32Array(np * 3);
        this.tailPos = new THREE.BufferAttribute(new Float32Array(np * 2 * 3), 3);
        this.tailCol = new THREE.BufferAttribute(new Float32Array(np * 2 * 3), 3);
        this.tailPos.setUsage(THREE.DynamicDrawUsage);
        this.tailCol.setUsage(THREE.DynamicDrawUsage);
        const side = new Float32Array(np * 2);
        for (let i = 0; i < np; i++) {
            side[i * 2] = -1;
            side[i * 2 + 1] = 1;
        }
        const index: number[] = [];
        for (let i = 0; i < np - 1; i++) {
            const a = i * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", this.tailPos);
        g.setAttribute("color", this.tailCol);
        g.setAttribute("aSide", new THREE.BufferAttribute(side, 1));
        g.setIndex(index);
        tracker.track(g);
        const tm = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: TAIL_VERT,
                fragmentShader: TAIL_FRAG,
                uniforms: { uSkyA: U.uSkyA, uSkyB: U.uSkyB, uSkyMix: U.uSkyMix, uFog: U.uFog, uFogTint: U.uFogTint, uFlash: U.uFlash },
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide,
            }),
        );
        this.tail = new THREE.Mesh(g, tm);
        this.tail.name = "voyage-haskell-tail";
        this.tail.frustumCulled = false;
        this.tail.renderOrder = 10;
        this.tail.visible = false;
        this.group.add(this.tail, this.mesh);
    }

    /** World position of the cross-section point (x, y) at arc length s, into out. */
    private world(s: number, x: number, y: number, out: THREE.Vector3): THREE.Vector3 {
        const f = this.track.frameAt(s, this.f);
        return out.set(f.px + f.rx * x + f.ux * y, f.py + f.ry * x + f.uy * y, f.pz + f.rz * x + f.uz * y);
    }

    /** Pose the comet for voyage time tR and write its glows. */
    update(tR: number, time: number, camera: THREE.Camera, reducedMotion: boolean, bb: Billboards): void {
        const P = cometPose(tR, this.pose, reducedMotion);
        this.active = P.active && P.fade > 0.001;
        this.mesh.visible = this.active;
        this.tail.visible = this.active;
        if (!this.active) return;
        const k = P.fade;
        const h = this.world(P.s, P.x, P.y, this.head);
        // Head: facing the camera, wobbling a little, slightly in front of the coma.
        const m = this.mesh;
        this.toCam.copy(camera.position).sub(h).normalize();
        m.position.copy(h).addScaledVector(this.toCam, 1.2);
        m.quaternion.copy(camera.quaternion).multiply(this.q.setFromAxisAngle(this.z, 0.18 * Math.sin(time * 2.3)));
        this.mat.uniforms.uOpacity.value = k;
        const sd = this.U.uSunDir.value;
        this.light.copy(sd).applyQuaternion(this.qi.copy(m.quaternion).invert());

        // Coma: a hot core glow, a violet coma around the nucleus and a wide lavender halo.
        bb.glow(h.x, h.y, h.z, 9, 0.6 * k, 0.35 * k, 1.1 * k, FOG_SCALE);
        bb.glow(h.x, h.y, h.z, 17, 0.55 * k, 0.2 * k, 0.95 * k, FOG_SCALE);
        bb.glow(h.x, h.y, h.z, 36, 0.12 * k, 0.06 * k, 0.24 * k, FOG_SCALE);
        // Ion tail: straight, soft and long, blue at the head, away from the sun.
        bb.streak(h.x, h.y, h.z, -sd.x * 55, -sd.y * 55, -sd.z * 55, 4.5, 0.1 * k, 0.26 * k, 0.75 * k, 1, FOG_SCALE);

        // Dust tail: the past path relative to the ship, streaming back from the head.
        const pts = this.pts;
        pts[0] = h.x;
        pts[1] = h.y;
        pts[2] = h.z;
        let np = 1;
        const n = this.trail;
        const step = TRAIL_DT * (30 / n);
        const sShip = paceS(tR);
        const w = this.w;
        for (let j = 1; j <= n; j++) {
            const tj = tR - j * step;
            if (tj < COMET_T0) break;
            const Q = cometPose(tj, this.past, reducedMotion);
            const sj = sShip + Q.ahead - TRAIL_DRIFT * (tR - tj);
            if (sj < sShip + TRAIL_NEAR) break;
            this.world(sj, Q.x, Q.y, w);
            pts[np * 3] = w.x;
            pts[np * 3 + 1] = w.y;
            pts[np * 3 + 2] = w.z;
            np++;
            // Ice sparkles shed along the loops, twinkling, drifting off the ribbon as they age.
            if (j % 2 === 0) {
                const a = 1 - j / (n + 1);
                const tw = 0.35 + 0.65 * Math.max(0, Math.sin(time * 9 + j * 1.7));
                const g = a * k * tw;
                const off = (1 - a) * 3;
                bb.glow(w.x + Math.sin(j * 2.1) * off, w.y + Math.cos(j * 1.3) * off, w.z, 0.55 + 0.9 * a, 1.4 * g, 1 * g, 1.9 * g, FOG_SCALE);
            }
        }
        this.writeTail(np, camera.position, k);
    }

    /** Ribbon through the first `np` tail points, facing the camera; the rest collapse on the last. */
    private writeTail(np: number, cam: THREE.Vector3, k: number): void {
        const P = this.tailPos.array as Float32Array;
        const C = this.tailCol.array as Float32Array;
        const pts = this.pts;
        const total = this.trail + 1;
        const last = Math.max(0, np - 1);
        // Previous side vector: the side keeps its orientation from point to point (where a loop turns
        // back on screen, a flipped side twisted the ribbon into a sharp bow-tie).
        let qx = 0;
        let qy = 0;
        let qz = 0;
        for (let i = 0; i < total; i++) {
            const j = Math.min(i, last);
            const x = pts[j * 3];
            const y = pts[j * 3 + 1];
            const z = pts[j * 3 + 2];
            // Direction along the ribbon (central difference), side = direction x view ray.
            const j0 = Math.max(0, j - 1);
            const j1 = Math.min(last, j + 1);
            const dx = pts[j1 * 3] - pts[j0 * 3];
            const dy = pts[j1 * 3 + 1] - pts[j0 * 3 + 1];
            const dz = pts[j1 * 3 + 2] - pts[j0 * 3 + 2];
            const vx = x - cam.x;
            const vy = y - cam.y;
            const vz = z - cam.z;
            let sx = dy * vz - dz * vy;
            let sy = dz * vx - dx * vz;
            let sz = dx * vy - dy * vx;
            const sl = Math.hypot(sx, sy, sz);
            const a = last > 0 ? j / last : 1;
            const hw = i > last ? 0 : TAIL_W0 + (TAIL_W1 - TAIL_W0) * Math.sqrt(a);
            if (sl > 1e-6) {
                const flip = sx * qx + sy * qy + sz * qz < 0 ? -1 : 1;
                sx = (flip * sx) / sl;
                sy = (flip * sy) / sl;
                sz = (flip * sz) / sl;
                qx = sx;
                qy = sy;
                qz = sz;
                sx *= hw;
                sy *= hw;
                sz *= hw;
            } else sx = sy = sz = 0;
            const v = i * 2;
            P[v * 3] = x - sx;
            P[v * 3 + 1] = y - sy;
            P[v * 3 + 2] = z - sz;
            P[v * 3 + 3] = x + sx;
            P[v * 3 + 4] = y + sy;
            P[v * 3 + 5] = z + sz;
            // Bright near the head, fading out towards the end (and at the very head, so the ribbon
            // starts inside the coma instead of with a hard edge).
            const fade = i > last ? 0 : k * (1 - a) ** 2.5 * Math.min(1, a * 8 + 0.25) * 0.7;
            tailColour(a, this.col);
            for (let s = 0; s < 2; s++) {
                C[(v + s) * 3] = this.col.x * fade;
                C[(v + s) * 3 + 1] = this.col.y * fade;
                C[(v + s) * 3 + 2] = this.col.z * fade;
            }
        }
        this.tailPos.needsUpdate = true;
        this.tailCol.needsUpdate = true;
        this.tail.visible = np > 1;
    }
}
