// The big cube: rounded box with a per-face tint (FACE_META colours). Floor art lives in FaceArtView.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { FACE_META, type FaceId } from "../layout/faceFrames";
import { H } from "../physics/constants";
import type { ResourceTracker } from "./ResourceTracker";

/** BoxGeometry group order: +x, -x, +y, -y, +z, -z. */
const GROUP_FACES: readonly FaceId[] = ["right", "left", "top", "bottom", "front", "back"];
const BASE = new THREE.Color("#1a1d33");
const CORNER_RADIUS = 0.18;

export class BigCubeView {
    readonly group = new THREE.Group();
    readonly mesh: THREE.Mesh;
    private readonly materials: THREE.MeshStandardMaterial[];

    constructor(tracker: ResourceTracker, opts: { receiveShadow?: boolean } = {}) {
        const geo = tracker.track(new RoundedBoxGeometry(2 * H, 2 * H, 2 * H, 4, CORNER_RADIUS));
        this.materials = GROUP_FACES.map((f) =>
            tracker.track(
                new THREE.MeshStandardMaterial({
                    color: BASE.clone().lerp(new THREE.Color(FACE_META[f].bg), 0.055),
                    roughness: 0.88,
                    metalness: 0.04,
                }),
            ),
        );
        this.mesh = new THREE.Mesh(geo, this.materials);
        this.mesh.receiveShadow = !!opts.receiveShadow;
        this.mesh.name = "bigCube";
        this.group.add(this.mesh);
    }

    /** Subtle highlight of the face the little cube stands on (0..1). */
    setActiveFace(face: FaceId | null): void {
        GROUP_FACES.forEach((f, i) => {
            const m = this.materials[i];
            m.emissive.set(FACE_META[f].bg);
            m.emissiveIntensity = f === face ? 0.08 : 0.02;
        });
    }
}
