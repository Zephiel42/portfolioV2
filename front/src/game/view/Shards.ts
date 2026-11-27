// Shatter fragments: when an obstacle hits the ship (or the ship breaks up), it bursts into lit,
// tumbling chips (one InstancedMesh, the rock material with a per-instance tint) that fly apart and
// shrink away. Pooled in typed arrays; the oldest fragments are reused when the pool is full.
// No allocation per frame.

import * as THREE from "three";

export class Shards {
    readonly mesh: THREE.InstancedMesh;
    private readonly cap: number;
    private count = 0;
    private next = 0;
    private readonly pos: Float32Array;
    private readonly vel: Float32Array;
    private readonly axis: Float32Array;
    private readonly ang: Float32Array;
    private readonly spin: Float32Array;
    private readonly size: Float32Array;
    private readonly life: Float32Array;
    private readonly maxLife: Float32Array;
    private readonly m = new THREE.Matrix4();
    private readonly q = new THREE.Quaternion();
    private readonly p = new THREE.Vector3();
    private readonly s = new THREE.Vector3();
    private readonly a = new THREE.Vector3();
    private readonly c = new THREE.Color();

    constructor(cap: number, geo: THREE.BufferGeometry, mat: THREE.Material) {
        this.cap = cap;
        this.pos = new Float32Array(cap * 3);
        this.vel = new Float32Array(cap * 3);
        this.axis = new Float32Array(cap * 3);
        this.ang = new Float32Array(cap);
        this.spin = new Float32Array(cap);
        this.size = new Float32Array(cap);
        this.life = new Float32Array(cap);
        this.maxLife = new Float32Array(cap);
        this.mesh = new THREE.InstancedMesh(geo, mat, cap);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
        this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        this.mesh.count = 0;
        this.mesh.frustumCulled = false;
        this.mesh.name = "voyage-shards";
    }

    /** n fragments of about `size` u at (x, y, z), flying apart at ~speed on top of (bvx, bvy, bvz). */
    spawn(x: number, y: number, z: number, bvx: number, bvy: number, bvz: number, n: number, size: number, r: number, g: number, b: number, speed: number, rand: () => number): void {
        for (let k = 0; k < n; k++) {
            let i: number;
            if (this.count < this.cap) i = this.count++;
            else {
                i = this.next;
                this.next = (this.next + 1) % this.cap;
            }
            const o = i * 3;
            const cz = rand() * 2 - 1;
            const a = rand() * Math.PI * 2;
            const sr = Math.sqrt(1 - cz * cz);
            const sp = speed * (0.35 + 0.65 * rand());
            this.pos[o] = x + Math.cos(a) * sr * size;
            this.pos[o + 1] = y + Math.sin(a) * sr * size;
            this.pos[o + 2] = z + cz * size;
            this.vel[o] = bvx + Math.cos(a) * sr * sp;
            this.vel[o + 1] = bvy + Math.sin(a) * sr * sp;
            this.vel[o + 2] = bvz + cz * sp;
            const ax = rand() - 0.5;
            const ay = rand() - 0.5;
            const az = rand() - 0.5;
            const l = Math.hypot(ax, ay, az) || 1;
            this.axis[o] = ax / l;
            this.axis[o + 1] = ay / l;
            this.axis[o + 2] = az / l;
            this.ang[i] = rand() * Math.PI * 2;
            this.spin[i] = (rand() - 0.5) * 14;
            this.size[i] = size * (0.18 + 0.32 * rand());
            this.life[i] = this.maxLife[i] = 1.4 + rand() * 1.2;
            this.c.setRGB(r * (0.8 + 0.4 * rand()), g * (0.8 + 0.4 * rand()), b * (0.8 + 0.4 * rand()));
            this.mesh.setColorAt(i, this.c);
        }
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }

    update(dt: number): void {
        const step = dt > 0 ? dt : 0;
        for (let i = this.count - 1; i >= 0; i--) {
            this.life[i] -= step;
            if (this.life[i] <= 0) this.kill(i);
        }
        const drag = Math.exp(-0.6 * step);
        for (let i = 0; i < this.count; i++) {
            const o = i * 3;
            this.vel[o] *= drag;
            this.vel[o + 1] *= drag;
            this.vel[o + 2] *= drag;
            this.pos[o] += this.vel[o] * step;
            this.pos[o + 1] += this.vel[o + 1] * step;
            this.pos[o + 2] += this.vel[o + 2] * step;
            this.ang[i] += this.spin[i] * step;
            const f = this.life[i] / this.maxLife[i];
            const sc = this.size[i] * Math.min(1, f * 3);
            this.q.setFromAxisAngle(this.a.set(this.axis[o], this.axis[o + 1], this.axis[o + 2]), this.ang[i]);
            this.m.compose(this.p.set(this.pos[o], this.pos[o + 1], this.pos[o + 2]), this.q, this.s.set(sc, sc, sc));
            this.mesh.setMatrixAt(i, this.m);
        }
        this.mesh.count = this.count;
        this.mesh.instanceMatrix.needsUpdate = true;
    }

    private kill(i: number): void {
        const last = --this.count;
        if (this.next > this.count) this.next = 0;
        if (i === last) return;
        this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.vel.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.axis.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.ang[i] = this.ang[last];
        this.spin[i] = this.spin[last];
        this.size[i] = this.size[last];
        this.life[i] = this.life[last];
        this.maxLife[i] = this.maxLife[last];
        const ic = this.mesh.instanceColor;
        if (ic) {
            const arr = ic.array as Float32Array;
            arr.copyWithin(i * 3, last * 3, last * 3 + 3);
            ic.needsUpdate = true;
        }
    }

    clear(): void {
        this.count = 0;
        this.next = 0;
        this.mesh.count = 0;
    }
}
