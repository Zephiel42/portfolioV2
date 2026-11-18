// Per-face gravity field. Pure module.
// c = clamp(p, ±(H - inset)), d = p - c, g = -G * d/|d|.
// Exactly -G*n above a face interior; radial around edges/corners (continuous).

import { FACE_FRAMES, FACE_IDS, type FaceId } from "../layout/faceFrames";
import { FACE_HYSTERESIS, G, GRAVITY_INSET, H } from "./constants";
import type { Vec3 } from "./vec3";

const CORE = H - GRAVITY_INSET;

/** Writes gravity at (x,y,z) into out; returns out. */
export function gravityXYZ(x: number, y: number, z: number, out: Vec3): Vec3 {
    const cx = x < -CORE ? -CORE : x > CORE ? CORE : x;
    const cy = y < -CORE ? -CORE : y > CORE ? CORE : y;
    const cz = z < -CORE ? -CORE : z > CORE ? CORE : z;
    let dx = x - cx;
    let dy = y - cy;
    let dz = z - cz;
    let l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-9) {
        // Inside the core (deep inside the big cube): pull along the dominant axis outward-face.
        const ax = Math.abs(x);
        const ay = Math.abs(y);
        const az = Math.abs(z);
        dx = dy = dz = 0;
        if (ax >= ay && ax >= az) dx = x >= 0 ? 1 : -1;
        else if (ay >= az) dy = y >= 0 ? 1 : -1;
        else dz = z >= 0 ? 1 : -1;
        l = 1;
    }
    const k = -G / l;
    out.x = dx * k;
    out.y = dy * k;
    out.z = dz * k;
    return out;
}

export function gravityAt(p: Vec3, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
    return gravityXYZ(p.x, p.y, p.z, out);
}

/**
 * Face for an "up" direction (-g, any length): largest dot with a face normal.
 * With `prev`, the previous face is kept unless another beats it by more than `hysteresis`.
 */
export function faceOf(up: Vec3, prev?: FaceId, hysteresis = FACE_HYSTERESIS): FaceId {
    const l = Math.hypot(up.x, up.y, up.z) || 1;
    let best: FaceId = "top";
    let bs = -Infinity;
    let ps = -Infinity;
    for (const id of FACE_IDS) {
        const n = FACE_FRAMES[id].n;
        const s = (up.x * n.x + up.y * n.y + up.z * n.z) / l;
        if (s > bs) {
            bs = s;
            best = id;
        }
        if (id === prev) ps = s;
    }
    if (prev !== undefined && best !== prev && ps >= bs - hysteresis) return prev;
    return best;
}

const tmp: Vec3 = { x: 0, y: 0, z: 0 };
/** Face "under" point p according to the gravity field. */
export function faceAtPoint(p: Vec3, prev?: FaceId): FaceId {
    gravityXYZ(p.x, p.y, p.z, tmp);
    return faceOf({ x: -tmp.x, y: -tmp.y, z: -tmp.z }, prev);
}

/** True if gravity is exactly uniform (-G*n) for every point within `radius` of p. */
export function inUniformRegion(p: Vec3, radius: number): boolean {
    const ax = Math.abs(p.x);
    const ay = Math.abs(p.y);
    const az = Math.abs(p.z);
    const lim = CORE - radius;
    // Exactly one axis must be beyond the core by more than radius, the other two inside by radius.
    const outX = ax - radius > CORE;
    const outY = ay - radius > CORE;
    const outZ = az - radius > CORE;
    if (outX) return ay <= lim && az <= lim;
    if (outY) return ax <= lim && az <= lim;
    if (outZ) return ax <= lim && ay <= lim;
    return false;
}
