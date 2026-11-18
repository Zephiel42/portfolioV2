// Pure face-frame definitions shared by physics, layout, input and render (no three.js import).
// Each face has an outward normal n and a tangent frame (U, V) with n = U x V.
// Face-local coordinates: (u, v) along U/V on the face plane, h = height above the face surface.

import { H } from "../physics/constants";
import type { Vec3 } from "../physics/vec3";

export type FaceId = "top" | "bottom" | "left" | "right" | "front" | "back";

export const FACE_IDS: readonly FaceId[] = ["top", "bottom", "left", "right", "front", "back"];

export interface FaceFrame {
    readonly n: Readonly<Vec3>;
    readonly U: Readonly<Vec3>;
    readonly V: Readonly<Vec3>;
}

const f = (n: [number, number, number], U: [number, number, number], V: [number, number, number]): FaceFrame => ({
    n: { x: n[0], y: n[1], z: n[2] },
    U: { x: U[0], y: U[1], z: U[2] },
    V: { x: V[0], y: V[1], z: V[2] },
});

/** U x V == n for every face (checked by tests). */
export const FACE_FRAMES: Readonly<Record<FaceId, FaceFrame>> = {
    top: f([0, 1, 0], [1, 0, 0], [0, 0, -1]),
    bottom: f([0, -1, 0], [1, 0, 0], [0, 0, 1]),
    front: f([0, 0, 1], [1, 0, 0], [0, 1, 0]),
    back: f([0, 0, -1], [-1, 0, 0], [0, 1, 0]),
    right: f([1, 0, 0], [0, 0, -1], [0, 1, 0]),
    left: f([-1, 0, 0], [0, 0, 1], [0, 1, 0]),
};

export const OPPOSITE: Readonly<Record<FaceId, FaceId>> = {
    top: "bottom",
    bottom: "top",
    left: "right",
    right: "left",
    front: "back",
    back: "front",
};

export const isAdjacent = (a: FaceId, b: FaceId): boolean => a !== b && OPPOSITE[a] !== b;

export const ADJACENT: Readonly<Record<FaceId, readonly FaceId[]>> = Object.fromEntries(
    FACE_IDS.map((a) => [a, FACE_IDS.filter((b) => isAdjacent(a, b))]),
) as Record<FaceId, FaceId[]>;

/** Cube-local point at face coords (u, v) and height h above the face surface (surface is at distance H). */
export function faceToLocal(face: FaceId, u: number, v: number, h = 0, halfSize = H): Vec3 {
    const { n, U, V } = FACE_FRAMES[face];
    const k = halfSize + h;
    return {
        x: n.x * k + U.x * u + V.x * v,
        y: n.y * k + U.y * u + V.y * v,
        z: n.z * k + U.z * u + V.z * v,
    };
}

/** Inverse of faceToLocal. */
export function localToFace(face: FaceId, p: Vec3, halfSize = H): { u: number; v: number; h: number } {
    const { n, U, V } = FACE_FRAMES[face];
    return {
        u: p.x * U.x + p.y * U.y + p.z * U.z,
        v: p.x * V.x + p.y * V.y + p.z * V.z,
        h: p.x * n.x + p.y * n.y + p.z * n.z - halfSize,
    };
}

/** Face whose normal is most aligned with direction d (no hysteresis). */
export function faceFromDirection(d: Vec3): FaceId {
    let best: FaceId = "top";
    let bs = -Infinity;
    for (const id of FACE_IDS) {
        const n = FACE_FRAMES[id].n;
        const s = d.x * n.x + d.y * n.y + d.z * n.z;
        if (s > bs) {
            bs = s;
            best = id;
        }
    }
    return best;
}

// ---------------------------------------------------------------------------------------------
// Presentation metadata (pure data, shared by render / HUD). Extracted from engine/OrientationGizmo.

/** Per-face accent colours (from the old OrientationGizmo FACE_META). */
export const FACE_META: Readonly<Record<FaceId, { readonly bg: string; readonly fg: string }>> = {
    right: { bg: "#6495ed", fg: "#fff" },
    left: { bg: "#3cb371", fg: "#fff" },
    top: { bg: "#ffd700", fg: "#222" },
    bottom: { bg: "#4a7a7a", fg: "#fff" },
    front: { bg: "#ff6347", fg: "#fff" },
    back: { bg: "#ba55d3", fg: "#fff" },
};

/**
 * Big-cube orientation (quaternion [x,y,z,w]) that turns each face toward a camera on +Z
 * (from the old OrientationGizmo TARGET_QUATS).
 */
export const TARGET_QUATS: Readonly<Record<FaceId, readonly [number, number, number, number]>> = (() => {
    const s = Math.SQRT1_2;
    return {
        front: [0, 0, 0, 1],
        back: [0, 1, 0, 0],
        right: [0, -s, 0, s],
        left: [0, s, 0, s],
        top: [s, 0, 0, s],
        bottom: [-s, 0, 0, s],
    };
})();
