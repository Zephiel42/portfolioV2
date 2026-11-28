// Pads (content pads and action pads such as the spaceship's boarding pad): emissive disc +
// pulsing ring + progress fill + label sprite (per pad).

import * as THREE from "three";
import { FACE_FRAMES, type FaceId } from "../layout/faceFrames";
import type { PadDesc } from "../physics/pads";
import { H } from "../physics/constants";
import { SHIP_BOARD_ID } from "../layout/worldLayout";
import { disposeLabel, makeLabel } from "./labels";
import type { ResourceTracker } from "./ResourceTracker";

/** Resolves a pad's label / subtitle keys to display strings. */
export type PadLabelResolver = (pad: PadVisual) => { name: string; subtitle: string };

/** What PadsView needs of a pad (PadLayout and ActionPadLayout both qualify). */
export type PadVisual = PadDesc & { label: string; subtitle?: string; color: string };

const FILL_SEGMENTS = 64;
const LABEL_HEIGHT = 1.05;
const LABEL_SCALE = 0.56;
/** The boarding pad's label: lower, and this many pad radii beside the pad (see setLabels). */
const BOARD_LABEL_HEIGHT = 0.35;
const BOARD_LABEL_SIDE = 3.6;
const BOARD_LABEL_SCALE = 1.3;
/**
 * Labels fade out when their face turns past this grazing angle (facing = cos of the view angle),
 * over a short ramp: half-transparent labels beside a face seen edge-on read as rendering bleed.
 */
const LABEL_FACING_MIN = 0.45;
const LABEL_FACING_RAMP = 0.15;

/**
 * Label size multiplier for the viewport width (CSS px). On a phone the whole cube is zoomed out to
 * fit, so world-sized labels would shrink to an unreadable few pixels: they grow there instead.
 */
export function labelBoostFor(width: number): number {
    return width < 480 ? 1.5 : width < 760 ? 1.25 : 1;
}

interface PadEntry {
    pad: PadVisual;
    group: THREE.Group;
    discMat: THREE.MeshBasicMaterial;
    ringMat: THREE.MeshBasicMaterial;
    ring: THREE.Mesh;
    fill: THREE.Mesh;
    fillGeo: THREE.RingGeometry;
    label: THREE.Sprite | null;
    /** Label sprite size at boost 1. */
    labelW: number;
    labelH: number;
    normal: THREE.Vector3;
    progress: number;
    phase: number;
}

/** Orientation taking local +z (circle geometry normal) to the face normal. */
function faceOrientation(face: FaceId): THREE.Quaternion {
    const { n, U, V } = FACE_FRAMES[face];
    // Basis: x -> U, y -> V, z -> n (right-handed: U x V = n).
    const m = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(U.x, U.y, U.z),
        new THREE.Vector3(V.x, V.y, V.z),
        new THREE.Vector3(n.x, n.y, n.z),
    );
    return new THREE.Quaternion().setFromRotationMatrix(m);
}

export class PadsView {
    readonly group = new THREE.Group();
    private readonly entries: PadEntry[] = [];
    private labelBoost = 1;
    private readonly byId = new Map<string, PadEntry>();
    private readonly tmpN = new THREE.Vector3();

    constructor(
        pads: readonly PadVisual[],
        tracker: ResourceTracker,
        resolve: PadLabelResolver,
    ) {
        const disc = tracker.track(new THREE.CircleGeometry(1, 40));
        const ring = tracker.track(new THREE.RingGeometry(1.06, 1.2, 48));

        pads.forEach((pad, i) => {
            const { n, U, V } = FACE_FRAMES[pad.face];
            const group = new THREE.Group();
            group.position.set(
                n.x * (H + 0.012) + U.x * pad.u + V.x * pad.v,
                n.y * (H + 0.012) + U.y * pad.u + V.y * pad.v,
                n.z * (H + 0.012) + U.z * pad.u + V.z * pad.v,
            );
            group.quaternion.copy(faceOrientation(pad.face));
            group.scale.setScalar(pad.r);

            const color = new THREE.Color(pad.color);
            const discMat = tracker.track(
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }),
            );
            const ringMat = tracker.track(
                new THREE.MeshBasicMaterial({ color: color.clone().lerp(new THREE.Color("#ffffff"), 0.35), transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }),
            );
            const fillGeo = tracker.track(new THREE.RingGeometry(0.62, 0.92, FILL_SEGMENTS, 1, Math.PI / 2, Math.PI * 2));
            fillGeo.setDrawRange(0, 0);
            const fillMat = tracker.track(
                new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
            );

            const discMesh = new THREE.Mesh(disc, discMat);
            const ringMesh = new THREE.Mesh(ring, ringMat);
            ringMesh.position.z = 0.002 / pad.r;
            const fillMesh = new THREE.Mesh(fillGeo, fillMat);
            fillMesh.position.z = 0.004 / pad.r;
            group.add(discMesh, ringMesh, fillMesh);
            discMesh.renderOrder = ringMesh.renderOrder = fillMesh.renderOrder = 1;
            this.group.add(group);

            const entry: PadEntry = {
                pad,
                group,
                discMat,
                ringMat,
                ring: ringMesh,
                fill: fillMesh,
                fillGeo,
                label: null,
                labelW: 0,
                labelH: 0,
                normal: new THREE.Vector3(n.x, n.y, n.z),
                progress: 0,
                phase: i * 0.7,
            };
            this.entries.push(entry);
            this.byId.set(pad.id, entry);
        });
        this.setLabels(resolve);
    }

    /** (Re)build every label sprite (language change). */
    setLabels(resolve: PadLabelResolver): void {
        for (const e of this.entries) {
            if (e.label) disposeLabel(e.label);
            const { name, subtitle } = resolve(e.pad);
            // The boarding pad's label sits low, beside the pad (+U), so it never covers the ship's
            // engines and deck right behind the pad; a little larger, so its second line reads.
            const board = e.pad.id === SHIP_BOARD_ID;
            const s = makeLabel(name, subtitle, board ? LABEL_SCALE * BOARD_LABEL_SCALE : LABEL_SCALE);
            const { n, U, V } = FACE_FRAMES[e.pad.face];
            const k = H + (board ? BOARD_LABEL_HEIGHT : LABEL_HEIGHT);
            const u = e.pad.u + (board ? e.pad.r * BOARD_LABEL_SIDE : 0);
            s.position.set(
                n.x * k + U.x * u + V.x * e.pad.v,
                n.y * k + U.y * u + V.y * e.pad.v,
                n.z * k + U.z * u + V.z * e.pad.v,
            );
            s.renderOrder = 10;
            e.labelW = s.scale.x;
            e.labelH = s.scale.y;
            s.scale.set(e.labelW * this.labelBoost, e.labelH * this.labelBoost, 1);
            e.label = s;
            this.group.add(s);
        }
    }

    /** Scale every label by k (see labelBoostFor); kept across setLabels. */
    setLabelBoost(k: number): void {
        if (k === this.labelBoost) return;
        this.labelBoost = k;
        for (const e of this.entries) e.label?.scale.set(e.labelW * k, e.labelH * k, 1);
    }

    /** Dwell progress 0..1 for a pad (progress fill ring). */
    setProgress(id: string, progress: number): void {
        const e = this.byId.get(id);
        if (!e) return;
        e.progress = Math.max(0, Math.min(1, progress));
        const segs = Math.round(e.progress * FILL_SEGMENTS);
        e.fillGeo.setDrawRange(0, segs * 6);
    }

    clearProgress(): void {
        for (const e of this.entries) if (e.progress > 0) this.setProgress(e.pad.id, 0);
    }

    /**
     * Animate the rings and fade labels of faces turned away from the camera.
     * `cubeQuat` = big cube world rotation; `viewDir` = unit vector from the cube towards the camera.
     */
    update(t: number, cubeQuat: THREE.Quaternion, viewDir: THREE.Vector3, animate: boolean): void {
        for (const e of this.entries) {
            const pulse = animate ? 0.5 + 0.5 * Math.sin(t * 2.6 + e.phase) : 0.6;
            const s = 1 + 0.08 * pulse;
            e.ring.scale.set(s, s, 1);
            e.ringMat.opacity = 0.45 + 0.4 * pulse;
            e.discMat.opacity = 0.45 + 0.15 * pulse + 0.3 * e.progress;
            if (e.label) {
                const facing = this.tmpN.copy(e.normal).applyQuaternion(cubeQuat).dot(viewDir);
                const a = THREE.MathUtils.clamp((facing - LABEL_FACING_MIN) / LABEL_FACING_RAMP, 0, 1);
                e.label.visible = a > 0.01;
                e.label.material.opacity = a;
            }
        }
    }

    dispose(): void {
        for (const e of this.entries) {
            if (e.label) disposeLabel(e.label);
            e.label = null;
        }
    }
}
