// Thin wrapper over an InstancedMesh written compactly each frame (begin / push / end): only the
// alive count is uploaded, colours go through instanceColor. No allocation per frame.

import * as THREE from "three";

export class Instanced {
    readonly mesh: THREE.InstancedMesh;
    private n = 0;

    constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly capacity: number, colors = true) {
        this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (colors) {
            this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
            this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        }
        this.mesh.count = 0;
        this.mesh.frustumCulled = false;
    }

    begin(): void {
        this.n = 0;
    }

    push(m: THREE.Matrix4, c?: THREE.Color): void {
        if (this.n >= this.capacity) return;
        this.mesh.setMatrixAt(this.n, m);
        if (c && this.mesh.instanceColor) this.mesh.setColorAt(this.n, c);
        this.n++;
    }

    end(): void {
        this.mesh.count = this.n;
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
}

/** Scratch transform: compose a matrix from sim coords without allocating. */
export class Xf {
    readonly o = new THREE.Object3D();

    /** Sim (x, y) at height h, yaw so the model's -z points along sim heading `a` (rad, 0 = +x). */
    set(x: number, y: number, h: number, a: number, s: number, sy = s): THREE.Matrix4 {
        const o = this.o;
        o.position.set(x, h, -y);
        o.rotation.set(0, a - Math.PI / 2, 0, "YXZ");
        o.scale.set(s, sy, s);
        o.updateMatrix();
        return o.matrix;
    }

    /** Free rotation (tumbling asteroids). */
    tumble(x: number, y: number, h: number, rx: number, ry: number, s: number): THREE.Matrix4 {
        const o = this.o;
        o.position.set(x, h, -y);
        o.rotation.set(rx, ry, rx * 0.6, "XYZ");
        o.scale.setScalar(s);
        o.updateMatrix();
        return o.matrix;
    }
}
