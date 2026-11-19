// The little jelly cube: a 4x4x4-segment box skinned trilinearly to the 27 particles.
// Lives in cube-local space (child of the big cube group), interpolated between fixed steps.

import * as THREE from "three";
import { FACE_FRAMES } from "../layout/faceFrames";
import { GRID, PARTICLES, S } from "../physics/constants";
import type { PhysicsSnapshot } from "../physics/PhysicsWorld";
import { makeHit, sdScene, type ShapeCollider } from "../physics/sdf";
import type { ResourceTracker } from "./ResourceTracker";

const SEG = 4;
const SQUASH_N = 0.28;
const SQUASH_T = 0.12;
const SHAKE_TIME = 0.35;

export class LittleCubeView {
    readonly group = new THREE.Group();
    readonly mesh: THREE.Mesh;
    private readonly geo: THREE.BoxGeometry;
    private readonly pos: THREE.BufferAttribute;
    /** 8 particle indices + 8 weights per vertex. */
    private readonly idx: Uint8Array;
    private readonly wts: Float32Array;
    private readonly P = new Float32Array(PARTICLES * 3);
    private readonly blob: THREE.Mesh | null;
    private readonly blobMat: THREE.MeshBasicMaterial | null;
    private readonly hit = makeHit();
    private shakeT = 0;
    private readonly shakeDir = new THREE.Vector3();
    /** Interpolated centroid of the last update (cube-local). */
    readonly centroid = new THREE.Vector3();

    constructor(
        tracker: ResourceTracker,
        private readonly colliders: readonly ShapeCollider[],
        opts: { castShadow?: boolean; blob?: boolean } = {},
    ) {
        this.geo = tracker.track(new THREE.BoxGeometry(1, 1, 1, SEG, SEG, SEG));
        this.pos = this.geo.getAttribute("position") as THREE.BufferAttribute;
        this.pos.setUsage(THREE.DynamicDrawUsage);
        const n = this.pos.count;
        this.idx = new Uint8Array(n * 8);
        this.wts = new Float32Array(n * 8);
        for (let v = 0; v < n; v++) {
            const g = [this.pos.getX(v), this.pos.getY(v), this.pos.getZ(v)].map((c) => (c + 0.5) * (GRID - 1));
            const i0 = g.map((x) => Math.min(Math.floor(x), GRID - 2));
            const f = g.map((x, k) => x - i0[k]);
            let k = 0;
            for (let a = 0; a < 2; a++)
                for (let b = 0; b < 2; b++)
                    for (let c = 0; c < 2; c++) {
                        const ix = i0[0] + a;
                        const iy = i0[1] + b;
                        const iz = i0[2] + c;
                        this.idx[v * 8 + k] = ix * 9 + iy * 3 + iz;
                        this.wts[v * 8 + k] = (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (c ? f[2] : 1 - f[2]);
                        k++;
                    }
        }
        const mat = tracker.track(
            new THREE.MeshStandardMaterial({ color: "#e63946", roughness: 0.38, metalness: 0.05, emissive: "#3a0508", emissiveIntensity: 0.6 }),
        );
        this.mesh = new THREE.Mesh(this.geo, mat);
        this.mesh.frustumCulled = false;
        this.mesh.castShadow = !!opts.castShadow;
        this.mesh.name = "littleCube";
        this.group.add(this.mesh);

        if (opts.blob) {
            const tex = tracker.track(makeBlobTexture());
            this.blobMat = tracker.track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.6, toneMapped: false }));
            this.blob = new THREE.Mesh(tracker.track(new THREE.PlaneGeometry(1, 1)), this.blobMat);
            this.blob.renderOrder = 2;
            this.blob.frustumCulled = false;
            this.group.add(this.blob);
        } else {
            this.blob = null;
            this.blobMat = null;
        }
    }

    /** Play the "can't reach" shake. */
    shake(): void {
        this.shakeT = SHAKE_TIME;
    }

    update(snap: PhysicsSnapshot, dt: number, t: number): void {
        const { prev, curr, alpha } = snap;
        const P = this.P;
        let cx = 0, cy = 0, cz = 0;
        for (let i = 0; i < P.length; i += 3) {
            P[i] = prev[i] + (curr[i] - prev[i]) * alpha;
            P[i + 1] = prev[i + 1] + (curr[i + 1] - prev[i + 1]) * alpha;
            P[i + 2] = prev[i + 2] + (curr[i + 2] - prev[i + 2]) * alpha;
            cx += P[i];
            cy += P[i + 1];
            cz += P[i + 2];
        }
        cx /= PARTICLES;
        cy /= PARTICLES;
        cz /= PARTICLES;
        this.centroid.set(cx, cy, cz);

        const n = FACE_FRAMES[snap.face].n;
        const sq = snap.squash;
        let ox = 0, oy = 0, oz = 0;
        if (this.shakeT > 0) {
            this.shakeT = Math.max(0, this.shakeT - dt);
            const U = FACE_FRAMES[snap.face].U;
            const a = Math.sin(t * 55) * 0.06 * (this.shakeT / SHAKE_TIME);
            this.shakeDir.set(U.x, U.y, U.z);
            ox = U.x * a;
            oy = U.y * a;
            oz = U.z * a;
        }

        const pos = this.pos.array as Float32Array;
        const count = this.pos.count;
        for (let v = 0; v < count; v++) {
            let x = 0, y = 0, z = 0;
            const b = v * 8;
            for (let k = 0; k < 8; k++) {
                const w = this.wts[b + k];
                if (w === 0) continue;
                const p = this.idx[b + k] * 3;
                x += P[p] * w;
                y += P[p + 1] * w;
                z += P[p + 2] * w;
            }
            if (sq > 0) {
                const rx = x - cx, ry = y - cy, rz = z - cz;
                const dn = rx * n.x + ry * n.y + rz * n.z;
                const tx = rx - dn * n.x, ty = ry - dn * n.y, tz = rz - dn * n.z;
                // Squash along the normal, keeping the base on the ground; bulge sideways.
                const k = 1 - SQUASH_N * sq;
                const shift = (S / 2) * (1 - k);
                x = cx + tx * (1 + SQUASH_T * sq) + n.x * (dn * k - shift);
                y = cy + ty * (1 + SQUASH_T * sq) + n.y * (dn * k - shift);
                z = cz + tz * (1 + SQUASH_T * sq) + n.z * (dn * k - shift);
            }
            pos[v * 3] = x + ox;
            pos[v * 3 + 1] = y + oy;
            pos[v * 3 + 2] = z + oz;
        }
        this.pos.needsUpdate = true;
        this.geo.computeVertexNormals();

        if (this.blob && this.blobMat) this.updateBlob(cx, cy, cz, n);
    }

    private updateBlob(cx: number, cy: number, cz: number, n: { x: number; y: number; z: number }): void {
        // March down along -n to the ground.
        let d = 0;
        let hitGround = false;
        for (let i = 0; i < 24 && d < 4; i++) {
            const h = sdScene(this.colliders, cx - n.x * d, cy - n.y * d, cz - n.z * d, this.hit);
            if (h.d < 0.004) {
                hitGround = true;
                break;
            }
            d += Math.max(h.d, 0.01);
        }
        const blob = this.blob!;
        if (!hitGround) {
            blob.visible = false;
            return;
        }
        const height = Math.max(0, d - S / 2);
        const hn = this.hit.n;
        blob.visible = true;
        blob.position.set(cx - n.x * d + hn.x * 0.015, cy - n.y * d + hn.y * 0.015, cz - n.z * d + hn.z * 0.015);
        blob.quaternion.setFromUnitVectors(Z_AXIS, TMP.set(hn.x, hn.y, hn.z));
        const s = S * 1.6 * (1 + height * 0.35);
        blob.scale.set(s, s, 1);
        this.blobMat!.opacity = 0.55 / (1 + height * 1.2);
    }
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const TMP = new THREE.Vector3();

function makeBlobTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(0,0,0,0.85)");
    g.addColorStop(0.5, "rgba(0,0,0,0.4)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
}
