// Tracks GPU resources (geometries, materials, textures, render targets) for disposal.

import * as THREE from "three";

type Disposable = { dispose(): void };

export class ResourceTracker {
    private readonly items = new Set<Disposable>();

    /** Track a resource, or an Object3D subtree (its geometries, materials and their textures). */
    track<T>(res: T): T {
        if (!res) return res;
        if (res instanceof THREE.Object3D) {
            res.traverse((o) => {
                const m = o as Partial<THREE.Mesh>;
                if (m.geometry) this.items.add(m.geometry);
                if (m.material) {
                    const mats = Array.isArray(m.material) ? m.material : [m.material];
                    for (const mat of mats) this.trackMaterial(mat);
                }
            });
            return res;
        }
        if (res instanceof THREE.Material) {
            this.trackMaterial(res);
            return res;
        }
        if (typeof (res as Partial<Disposable>).dispose === "function") this.items.add(res as unknown as Disposable);
        return res;
    }

    untrack(res: Disposable): void {
        this.items.delete(res);
    }

    private trackMaterial(mat: THREE.Material): void {
        this.items.add(mat);
        for (const v of Object.values(mat)) {
            if (v instanceof THREE.Texture) this.items.add(v);
        }
        const u = (mat as Partial<THREE.ShaderMaterial>).uniforms;
        if (u) {
            for (const k of Object.keys(u)) {
                const val = u[k]?.value;
                if (val instanceof THREE.Texture) this.items.add(val);
            }
        }
    }

    /** Dispose everything tracked so far. */
    dispose(): void {
        for (const r of this.items) {
            try {
                r.dispose();
            } catch {
                /* ignore */
            }
        }
        this.items.clear();
    }

    get size(): number {
        return this.items.size;
    }
}
