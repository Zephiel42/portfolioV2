// Jump preview: a ghost ring at the landing spot and the predicted arc (cube-local space).

import * as THREE from "three";
import { HALF_S } from "../physics/constants";
import type { Vec3 } from "../physics/vec3";
import type { ResourceTracker } from "./ResourceTracker";

const MAX_POINTS = 512;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

export type PreviewMode = "hover" | "flight" | "buffered";

export class PreviewView {
    readonly group = new THREE.Group();
    private readonly ring: THREE.Mesh;
    private readonly ringMat: THREE.MeshBasicMaterial;
    private readonly arc: THREE.Line;
    private readonly arcMat: THREE.LineDashedMaterial;
    private readonly arcGeo: THREE.BufferGeometry;
    private readonly arcPos: THREE.BufferAttribute;
    private mode: PreviewMode | null = null;
    private fade = 0;

    constructor(tracker: ResourceTracker) {
        this.ringMat = tracker.track(
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
        );
        this.ring = new THREE.Mesh(tracker.track(new THREE.RingGeometry(0.32, 0.4, 40)), this.ringMat);
        this.ring.renderOrder = 3;
        this.ring.visible = false;

        this.arcGeo = tracker.track(new THREE.BufferGeometry());
        this.arcPos = new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 3), 3);
        this.arcPos.setUsage(THREE.DynamicDrawUsage);
        this.arcGeo.setAttribute("position", this.arcPos);
        this.arcGeo.setDrawRange(0, 0);
        this.arcMat = tracker.track(
            new THREE.LineDashedMaterial({ color: 0xcfe0ff, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.55, depthWrite: false }),
        );
        this.arc = new THREE.Line(this.arcGeo, this.arcMat);
        this.arc.frustumCulled = false;
        this.arc.visible = false;
        this.group.add(this.ring, this.arc);
    }

    get active(): PreviewMode | null {
        return this.mode;
    }

    /**
     * Show a preview. `target` = landing centroid, `normal` = surface normal there.
     * `path` = plan.path (centroid per fixed step), or null for ring only.
     */
    show(mode: PreviewMode, target: Vec3, normal: Vec3, path: Float32Array | null, ok = true): void {
        this.mode = mode;
        this.fade = 1;
        this.ring.visible = true;
        this.ring.position.set(target.x - normal.x * (HALF_S - 0.02), target.y - normal.y * (HALF_S - 0.02), target.z - normal.z * (HALF_S - 0.02));
        this.ring.quaternion.setFromUnitVectors(Z_AXIS, new THREE.Vector3(normal.x, normal.y, normal.z));
        this.ringMat.color.set(ok ? (mode === "flight" ? 0xffe08a : 0xffffff) : 0xff5a5a);

        if (path && path.length >= 6) {
            const n = Math.min(MAX_POINTS, Math.floor(path.length / 3));
            const stride = Math.max(1, Math.ceil(path.length / 3 / MAX_POINTS));
            const a = this.arcPos.array as Float32Array;
            let k = 0;
            for (let i = 0; i < n; i++) {
                const j = Math.min(i * stride, path.length / 3 - 1) * 3;
                a[k++] = path[j];
                a[k++] = path[j + 1];
                a[k++] = path[j + 2];
            }
            this.arcPos.needsUpdate = true;
            this.arcGeo.setDrawRange(0, n);
            this.arc.computeLineDistances();
            this.arc.visible = true;
        } else {
            this.arc.visible = false;
        }
        this.applyOpacity();
    }

    hide(mode?: PreviewMode): void {
        if (mode && this.mode !== mode) return;
        this.mode = null;
        this.ring.visible = false;
        this.arc.visible = false;
    }

    /** Fade the flight preview out over time; returns true while something is visible. */
    update(dt: number, t: number): boolean {
        if (!this.mode) return false;
        if (this.mode === "flight") {
            this.fade = Math.max(0, this.fade - dt * 0.6);
            if (this.fade <= 0) {
                this.hide();
                return false;
            }
        }
        const s = 1 + 0.06 * Math.sin(t * 6);
        this.ring.scale.set(s, s, 1);
        this.applyOpacity();
        return true;
    }

    private applyOpacity(): void {
        this.ringMat.opacity = 0.65 * this.fade;
        this.arcMat.opacity = 0.5 * this.fade;
    }
}
