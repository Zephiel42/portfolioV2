// Trackball rotation of the big cube (extracted from engine/OrientationGizmo), with inertia.
// Horizontal drag spins around the world Y axis, vertical drag around the world X axis.

import * as THREE from "three";

/** Inertia half-life (s). */
export const INERTIA_HALF_LIFE = 0.18;
/** Below this angular speed (rad/s) inertia stops. */
const STOP_SPEED = 0.05;
/** Above this angular speed (rad/s) the cube counts as "spinning" (clicks are ignored). */
export const SPINNING_SPEED = 0.35;

const AX = new THREE.Vector3();
const DQ = new THREE.Quaternion();

/** Apply a world-space rotation vector (axis * angle) to q (pre-multiply). */
export function applyRotationVector(q: THREE.Quaternion, rv: THREE.Vector3): void {
    const a = rv.length();
    if (a < 1e-9) return;
    AX.copy(rv).divideScalar(a);
    DQ.setFromAxisAngle(AX, a);
    q.premultiply(DQ).normalize();
}

export class Trackball {
    /** Angular velocity (world rotation vector per second). */
    readonly omega = new THREE.Vector3();
    private dragging = false;
    private lastMoveT = 0;
    private readonly rv = new THREE.Vector3();

    constructor(
        private readonly target: THREE.Quaternion,
        /** Radians per pixel (updated on resize). */
        public radPerPx = 0.005,
        public inertia = true,
    ) {}

    /** Set the drag sensitivity from the viewport size (a full-height drag ~ 180 deg). */
    resize(width: number, height: number): void {
        this.radPerPx = Math.PI / Math.max(200, Math.min(width, height));
    }

    begin(): void {
        this.dragging = true;
        this.omega.set(0, 0, 0);
    }

    /** dx, dy in px; t in ms (performance.now()). */
    drag(dx: number, dy: number, t: number): void {
        if (!this.dragging) this.begin();
        this.rv.set(dy * this.radPerPx, dx * this.radPerPx, 0);
        applyRotationVector(this.target, this.rv);
        const dt = Math.max(1, t - this.lastMoveT) / 1000;
        if (this.lastMoveT > 0 && dt < 0.1) {
            // EMA of the instantaneous angular velocity.
            const inst = this.rv.clone().divideScalar(dt);
            this.omega.lerp(inst, 0.5);
        } else {
            this.omega.set(0, 0, 0);
        }
        this.lastMoveT = t;
    }

    end(t: number): void {
        this.dragging = false;
        // A pause before release means no fling.
        if (!this.inertia || t - this.lastMoveT > 80) this.omega.set(0, 0, 0);
        const max = 12;
        if (this.omega.length() > max) this.omega.setLength(max);
        this.lastMoveT = 0;
    }

    /** Stop any inertia (grab, programmatic rotation). */
    stop(): void {
        this.omega.set(0, 0, 0);
    }

    get isDragging(): boolean {
        return this.dragging;
    }

    get spinning(): boolean {
        return !this.dragging && this.omega.length() > SPINNING_SPEED;
    }

    /** Advance inertia. Returns true while the rotation changed. */
    update(dt: number): boolean {
        if (this.dragging) return false;
        const s = this.omega.length();
        if (s < STOP_SPEED) {
            this.omega.set(0, 0, 0);
            return false;
        }
        this.rv.copy(this.omega).multiplyScalar(dt);
        applyRotationVector(this.target, this.rv);
        this.omega.multiplyScalar(Math.pow(0.5, dt / INERTIA_HALF_LIFE));
        return true;
    }
}
