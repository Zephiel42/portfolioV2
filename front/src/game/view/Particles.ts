// Pooled additive particles: one InstancedMesh of small octahedra, state in typed arrays.
// Used for explosions, sparks, the thruster trail and muzzle flashes. New particles are dropped when
// the pool is full. No allocation per frame.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";

const STRIDE = 3;

export class Particles {
    readonly mesh: THREE.InstancedMesh;
    private readonly cap: number;
    private count = 0;
    private readonly pos: Float32Array;
    private readonly vel: Float32Array;
    private readonly col: Float32Array;
    private readonly life: Float32Array;
    private readonly maxLife: Float32Array;
    private readonly size: Float32Array;
    private readonly drag: Float32Array;
    private readonly tmpColor = new THREE.Color();
    /** Multiplier on spawn counts (0.5 with reduced motion). */
    density = 1;

    constructor(cap: number, tracker: ResourceTracker) {
        this.cap = cap;
        this.pos = new Float32Array(cap * STRIDE);
        this.vel = new Float32Array(cap * STRIDE);
        this.col = new Float32Array(cap * 3);
        this.life = new Float32Array(cap);
        this.maxLife = new Float32Array(cap);
        this.size = new Float32Array(cap);
        this.drag = new Float32Array(cap);
        const geo = tracker.track(new THREE.OctahedronGeometry(1, 0));
        const mat = tracker.track(
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
        );
        this.mesh = new THREE.InstancedMesh(geo, mat, cap);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        this.mesh.count = 0;
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 5;
    }

    /** One particle at (x, y, z) three coords. Returns false when the pool is full. */
    emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, life: number, size: number, drag = 2.5): boolean {
        if (this.count >= this.cap) return false;
        const i = this.count++;
        const o = i * STRIDE;
        this.pos[o] = x;
        this.pos[o + 1] = y;
        this.pos[o + 2] = z;
        this.vel[o] = vx;
        this.vel[o + 1] = vy;
        this.vel[o + 2] = vz;
        this.col[i * 3] = color.r;
        this.col[i * 3 + 1] = color.g;
        this.col[i * 3 + 2] = color.b;
        this.life[i] = this.maxLife[i] = life;
        this.size[i] = size;
        this.drag[i] = drag;
        return true;
    }

    /** Radial burst on the arena plane at sim (x, y). */
    burst(sx: number, sy: number, n: number, color: THREE.Color, speed: number, life: number, size: number, rand: () => number): void {
        const count = Math.max(1, Math.round(n * this.density));
        for (let i = 0; i < count; i++) {
            const a = rand() * Math.PI * 2;
            const s = speed * (0.35 + rand() * 0.75);
            const up = (rand() - 0.3) * speed * 0.35;
            this.tmpColor.copy(color).multiplyScalar(0.7 + rand() * 0.6);
            if (!this.emit(sx, 0.3, -sy, Math.cos(a) * s, up, -Math.sin(a) * s, this.tmpColor, life * (0.6 + rand() * 0.6), size * (0.6 + rand() * 0.8))) return;
        }
    }

    update(dt: number): void {
        const p = this.pos;
        const v = this.vel;
        for (let i = this.count - 1; i >= 0; i--) {
            this.life[i] -= dt;
            if (this.life[i] <= 0) {
                this.kill(i);
                continue;
            }
            const o = i * STRIDE;
            const k = Math.exp(-this.drag[i] * dt);
            v[o] *= k;
            v[o + 1] *= k;
            v[o + 2] *= k;
            p[o] += v[o] * dt;
            p[o + 1] += v[o + 1] * dt;
            p[o + 2] += v[o + 2] * dt;
        }
        const m = this.mesh.instanceMatrix.array as Float32Array;
        const c = this.mesh.instanceColor!.array as Float32Array;
        for (let i = 0; i < this.count; i++) {
            const f = this.life[i] / this.maxLife[i];
            const s = this.size[i] * (0.3 + 0.7 * f);
            const o = i * 16;
            m[o] = s;
            m[o + 1] = 0;
            m[o + 2] = 0;
            m[o + 3] = 0;
            m[o + 4] = 0;
            m[o + 5] = s;
            m[o + 6] = 0;
            m[o + 7] = 0;
            m[o + 8] = 0;
            m[o + 9] = 0;
            m[o + 10] = s;
            m[o + 11] = 0;
            m[o + 12] = p[i * 3];
            m[o + 13] = p[i * 3 + 1];
            m[o + 14] = p[i * 3 + 2];
            m[o + 15] = 1;
            const fade = Math.min(1, f * 1.6);
            c[i * 3] = this.col[i * 3] * fade;
            c[i * 3 + 1] = this.col[i * 3 + 1] * fade;
            c[i * 3 + 2] = this.col[i * 3 + 2] * fade;
        }
        this.mesh.count = this.count;
        this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.instanceColor!.needsUpdate = true;
    }

    private kill(i: number): void {
        const last = --this.count;
        if (i === last) return;
        this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.vel.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.col.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.life[i] = this.life[last];
        this.maxLife[i] = this.maxLife[last];
        this.size[i] = this.size[last];
        this.drag[i] = this.drag[last];
    }

    clear(): void {
        this.count = 0;
        this.mesh.count = 0;
    }

    get alive(): number {
        return this.count;
    }
}
