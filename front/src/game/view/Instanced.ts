// Thin wrapper over an InstancedMesh written compactly each frame (begin / push / end): only the
// live count is drawn and uploaded, colours go through instanceColor. No allocation per frame.

import * as THREE from "three";

export class Instanced {
    readonly mesh: THREE.InstancedMesh;
    private n = 0;

    constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly capacity: number, colors = true) {
        this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, capacity));
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (colors) {
            this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 3).fill(1), 3);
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
        const n = this.n;
        this.mesh.count = n;
        this.mesh.visible = n > 0;
        if (n === 0) return;
        const im = this.mesh.instanceMatrix;
        im.clearUpdateRanges();
        im.addUpdateRange(0, n * 16);
        im.needsUpdate = true;
        const ic = this.mesh.instanceColor;
        if (ic) {
            ic.clearUpdateRanges();
            ic.addUpdateRange(0, n * 3);
            ic.needsUpdate = true;
        }
    }

    get count(): number {
        return this.n;
    }
}
