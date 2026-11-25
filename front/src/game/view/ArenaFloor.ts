// Arena floor: a grid plane (lines every 2 u, accent blue at low alpha, fading toward the edges) and
// a neon border (two additive line loops, the outer one fainter).

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";

const ACCENT = new THREE.Color("#3b82f6");

const VERT = /* glsl */ `
varying vec2 vPos;
void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec2 uHalf;
uniform float uAlpha;
varying vec2 vPos;
void main() {
    vec2 g = abs(fract(vPos / 2.0 - 0.5) - 0.5) * 2.0;
    vec2 w = fwidth(vPos / 2.0) * 2.0;
    vec2 l = 1.0 - smoothstep(vec2(0.0), w * 1.5, g);
    float line = max(l.x, l.y);
    // Inside the arena: full grid; outside: fades out within 5 u.
    vec2 d = max(abs(vPos) - uHalf, 0.0);
    float out_ = clamp(length(d) / 5.0, 0.0, 1.0);
    // Toward the arena edge the grid fades a little (centre brighter).
    vec2 e = abs(vPos) / uHalf;
    float centre = 1.0 - 0.45 * smoothstep(0.4, 1.0, max(e.x, e.y));
    float a = line * uAlpha * centre * (1.0 - out_);
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor, a);
}`;

export class ArenaFloor {
    readonly group = new THREE.Group();

    constructor(hw: number, hh: number, tracker: ResourceTracker) {
        const pad = 6;
        const geo = tracker.track(new THREE.PlaneGeometry((hw + pad) * 2, (hh + pad) * 2, 1, 1));
        const mat = tracker.track(
            new THREE.ShaderMaterial({
                vertexShader: VERT,
                fragmentShader: FRAG,
                transparent: true,
                depthWrite: false,
                uniforms: {
                    uColor: { value: ACCENT.clone() },
                    uHalf: { value: new THREE.Vector2(hw, hh) },
                    // 7 % alpha by design, doubled: thin 1 px lines on near black read fainter than a flat fill.
                    uAlpha: { value: 0.14 },
                },
            }),
        );
        const plane = new THREE.Mesh(geo, mat);
        plane.rotation.x = -Math.PI / 2; // plane xy -> world x, -z (sim y = -z: vPos.y is sim y)
        plane.position.y = -0.02;
        plane.renderOrder = -1;
        this.group.add(plane);

        // Dark backing just under the arena, so the starfield reads as "outside".
        const back = new THREE.Mesh(
            tracker.track(new THREE.PlaneGeometry(hw * 2, hh * 2)),
            tracker.track(new THREE.MeshBasicMaterial({ color: "#05061a", transparent: true, opacity: 0.55, depthWrite: false })),
        );
        back.rotation.x = -Math.PI / 2;
        back.position.y = -0.04;
        back.renderOrder = -2;
        this.group.add(back);

        const loop = (inset: number, opacity: number) => {
            const x = hw + inset;
            const z = hh + inset;
            const g = tracker.track(
                new THREE.BufferGeometry().setFromPoints([
                    new THREE.Vector3(-x, 0, -z),
                    new THREE.Vector3(x, 0, -z),
                    new THREE.Vector3(x, 0, z),
                    new THREE.Vector3(-x, 0, z),
                ]),
            );
            const m = tracker.track(
                new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
            );
            const l = new THREE.LineLoop(g, m);
            l.position.y = 0.01;
            return l;
        };
        this.group.add(loop(0, 0.8), loop(0.12, 0.25), loop(0.24, 0.12));

        // Corner beacons.
        const beaconGeo = tracker.track(new THREE.OctahedronGeometry(0.22, 0));
        const beaconMat = tracker.track(new THREE.MeshBasicMaterial({ color: "#8ab8ff", toneMapped: false }));
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
            const b = new THREE.Mesh(beaconGeo, beaconMat);
            b.position.set(sx * hw, 0.25, sz * hh);
            this.group.add(b);
        }
    }
}
