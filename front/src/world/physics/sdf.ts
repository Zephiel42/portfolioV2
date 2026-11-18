// Signed distance colliders: the big cube plus boxes/pyramids placed in face frames. Pure module.

import { FACE_FRAMES, type FaceId } from "../layout/faceFrames";
import { H } from "./constants";
import type { MaterialId } from "./materials";
import type { Vec3 } from "./vec3";

/** Generic terrain description (layout supplies these; extra fields are ignored). */
export interface ShapeDesc {
    face: FaceId;
    /** Base centre in face coords. */
    u: number;
    v: number;
    kind: "box" | "pyramid";
    /** Footprint width along U (pyramids: square base side). */
    w: number;
    /** Height above the face. */
    h: number;
    /** Optional footprint depth along V for boxes (defaults to w). */
    d?: number;
}

export interface ShapeCollider {
    index: number;
    face: FaceId;
    kind: "box" | "pyramid";
    mat: MaterialId;
    /** Half extents in face frame (along U, n, V). */
    hu: number;
    hh: number;
    hv: number;
    /** Base centre on the face plane (cube-local). */
    ox: number;
    oy: number;
    oz: number;
    U: Vec3;
    N: Vec3;
    V: Vec3;
    /** World AABB (no margin). */
    min: Vec3;
    max: Vec3;
}

export interface SdfHit {
    d: number;
    n: Vec3;
    mat: MaterialId;
    /** -1 = big cube, otherwise collider index. */
    shapeId: number;
}

export const makeHit = (): SdfHit => ({ d: Infinity, n: { x: 0, y: 1, z: 0 }, mat: "face", shapeId: -1 });

/** Slope angle (deg) -> pyramid height for base side w. */
export const pyramidHeightForSlope = (w: number, deg: number): number => (w / 2) * Math.tan((deg * Math.PI) / 180);

// ---------------------------------------------------------------------------------------------
// Primitive SDFs

/** Box centred at origin with half extents (bx,by,bz). */
export function sdBox(px: number, py: number, pz: number, bx: number, by: number, bz: number): number {
    const qx = Math.abs(px) - bx;
    const qy = Math.abs(py) - by;
    const qz = Math.abs(pz) - bz;
    const mx = qx > 0 ? qx : 0;
    const my = qy > 0 ? qy : 0;
    const mz = qz > 0 ? qz : 0;
    const outside = Math.sqrt(mx * mx + my * my + mz * mz);
    const inside = Math.min(Math.max(qx, qy, qz), 0);
    return outside + inside;
}

/**
 * Inigo Quilez's exact pyramid: square base [-0.5,0.5]^2 on y=0, apex at (0,h,0).
 * https://iquilezles.org/articles/distfunctions/
 */
export function sdPyramidUnit(px: number, py: number, pz: number, h: number): number {
    const m2 = h * h + 0.25;
    let x = Math.abs(px);
    let z = Math.abs(pz);
    if (z > x) {
        const t = x;
        x = z;
        z = t;
    }
    x -= 0.5;
    z -= 0.5;
    const qx = z;
    const qy = h * py - 0.5 * x;
    const qz = h * x + 0.5 * py;
    const s = Math.max(-qx, 0);
    const t = Math.min(Math.max((qy - 0.5 * z) / (m2 + 0.25), 0), 1);
    const a = m2 * (qx + s) * (qx + s) + qy * qy;
    const b = m2 * (qx + 0.5 * t) * (qx + 0.5 * t) + (qy - m2 * t) * (qy - m2 * t);
    const d2 = Math.min(qy, -qx * m2 - qy * 0.5) > 0 ? 0 : Math.min(a, b);
    const sign = Math.max(qz, -py) >= 0 ? 1 : -1;
    return Math.sqrt((d2 + qz * qz) / m2) * sign;
}

/** Pyramid with base side w (square) on y=0 and height h. */
export function sdPyramid(px: number, py: number, pz: number, w: number, h: number): number {
    if (py < 0) {
        // Below the base plane the closest point is on the base square (IQ's formula has no base).
        const ex = Math.max(Math.abs(px) - w / 2, 0);
        const ez = Math.max(Math.abs(pz) - w / 2, 0);
        return Math.sqrt(ex * ex + ez * ez + py * py);
    }
    return sdPyramidUnit(px / w, py / w, pz / w, h / w) * w;
}

// ---------------------------------------------------------------------------------------------
// Colliders

export function buildColliders(shapes: readonly ShapeDesc[]): ShapeCollider[] {
    return shapes.map((s, index) => {
        const { n, U, V } = FACE_FRAMES[s.face];
        const hu = s.w / 2;
        const hv = (s.kind === "box" ? s.d ?? s.w : s.w) / 2;
        const hh = s.h / 2;
        const ox = n.x * H + U.x * s.u + V.x * s.v;
        const oy = n.y * H + U.y * s.u + V.y * s.v;
        const oz = n.z * H + U.z * s.u + V.z * s.v;
        // AABB of the box [−hu,hu]×[0,h]×[−hv,hv] in face frame.
        const cx = ox + n.x * hh;
        const cy = oy + n.y * hh;
        const cz = oz + n.z * hh;
        const ex = Math.abs(U.x) * hu + Math.abs(n.x) * hh + Math.abs(V.x) * hv;
        const ey = Math.abs(U.y) * hu + Math.abs(n.y) * hh + Math.abs(V.y) * hv;
        const ez = Math.abs(U.z) * hu + Math.abs(n.z) * hh + Math.abs(V.z) * hv;
        return {
            index,
            face: s.face,
            kind: s.kind,
            mat: s.kind === "pyramid" ? "pyramid" : "box",
            hu,
            hh,
            hv,
            ox,
            oy,
            oz,
            U: { ...U },
            N: { ...n },
            V: { ...V },
            min: { x: cx - ex, y: cy - ey, z: cz - ez },
            max: { x: cx + ex, y: cy + ey, z: cz + ez },
        };
    });
}

/** Distance from (x,y,z) to one collider. */
export function sdCollider(c: ShapeCollider, x: number, y: number, z: number): number {
    const rx = x - c.ox;
    const ry = y - c.oy;
    const rz = z - c.oz;
    const lu = rx * c.U.x + ry * c.U.y + rz * c.U.z;
    const ln = rx * c.N.x + ry * c.N.y + rz * c.N.z;
    const lv = rx * c.V.x + ry * c.V.y + rz * c.V.z;
    if (c.kind === "box") return sdBox(lu, ln - c.hh, lv, c.hu, c.hh, c.hv);
    return sdPyramid(lu, ln, lv, c.hu * 2, c.hh * 2);
}

export const sdBigCube = (x: number, y: number, z: number): number => sdBox(x, y, z, H, H, H);

const inAabb = (c: ShapeCollider, x: number, y: number, z: number, m: number): boolean =>
    x >= c.min.x - m && x <= c.max.x + m && y >= c.min.y - m && y <= c.max.y + m && z >= c.min.z - m && z <= c.max.z + m;

/**
 * Scene distance only. Broadphase: colliders whose AABB (expanded by `margin`) contains p.
 * Distances to skipped colliders are >= margin, so results below `margin` are exact.
 */
export function sdSceneDist(cols: readonly ShapeCollider[], x: number, y: number, z: number, margin = 1): number {
    let d = sdBigCube(x, y, z);
    for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!inAabb(c, x, y, z, margin)) continue;
        const dc = sdCollider(c, x, y, z);
        if (dc < d) d = dc;
    }
    return d;
}

const EPS = 1e-4;
/** Big-cube contacts whose normal is less axis-aligned than this count as "edge" material. */
const EDGE_AXIS_DOT = 0.995;

function gradient(f: (x: number, y: number, z: number) => number, x: number, y: number, z: number, out: Vec3): void {
    const gx = f(x + EPS, y, z) - f(x - EPS, y, z);
    const gy = f(x, y + EPS, z) - f(x, y - EPS, z);
    const gz = f(x, y, z + EPS) - f(x, y, z - EPS);
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz);
    if (l > 1e-12) {
        out.x = gx / l;
        out.y = gy / l;
        out.z = gz / l;
    }
}

/** Full scene query: distance, outward normal, material and shape id of the closest collider. */
export function sdScene(
    cols: readonly ShapeCollider[],
    x: number,
    y: number,
    z: number,
    out: SdfHit = makeHit(),
    margin = 1,
): SdfHit {
    let d = sdBigCube(x, y, z);
    let best = -1;
    for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!inAabb(c, x, y, z, margin)) continue;
        const dc = sdCollider(c, x, y, z);
        if (dc < d) {
            d = dc;
            best = i;
        }
    }
    out.d = d;
    out.shapeId = best;
    if (best < 0) {
        gradient(sdBigCube, x, y, z, out.n);
        const m = Math.max(Math.abs(out.n.x), Math.abs(out.n.y), Math.abs(out.n.z));
        out.mat = m < EDGE_AXIS_DOT ? "edge" : "face";
    } else {
        const c = cols[best];
        out.mat = c.mat;
        gradient((a, b, e) => sdCollider(c, a, b, e), x, y, z, out.n);
    }
    return out;
}

export function sdSceneVec(cols: readonly ShapeCollider[], p: Vec3, out?: SdfHit): SdfHit {
    return sdScene(cols, p.x, p.y, p.z, out);
}

// ---------------------------------------------------------------------------------------------
// Feature segments (convex edges of the colliders). Particles are 0.3 apart, so a sharp edge
// (big cube edge, box edge, pyramid ridge/apex) could slip between them; the soft body also
// tests these segments against its own oriented box.

export interface FeatureSegment {
    ax: number;
    ay: number;
    az: number;
    bx: number;
    by: number;
    bz: number;
    /** AABB for broadphase. */
    min: Vec3;
    max: Vec3;
    /** -1 = big cube, otherwise collider index. */
    shapeId: number;
}

function seg(a: Vec3, b: Vec3, shapeId: number): FeatureSegment {
    return {
        ax: a.x,
        ay: a.y,
        az: a.z,
        bx: b.x,
        by: b.y,
        bz: b.z,
        min: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), z: Math.min(a.z, b.z) },
        max: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), z: Math.max(a.z, b.z) },
        shapeId,
    };
}

/** 12 edges of an oriented box given its 8 corners indexed by bits (u,n,v). */
function boxEdges(corner: (i: number) => Vec3, shapeId: number, skipBase: boolean): FeatureSegment[] {
    const out: FeatureSegment[] = [];
    for (let i = 0; i < 8; i++)
        for (const bit of [1, 2, 4]) {
            if (i & bit) continue;
            const j = i | bit;
            // base edges (n-bit = 2 clear on both) lie on the big cube face: not needed
            if (skipBase && !(i & 2) && !(j & 2)) continue;
            out.push(seg(corner(i), corner(j), shapeId));
        }
    return out;
}

export function buildFeatureSegments(cols: readonly ShapeCollider[]): FeatureSegment[] {
    const out: FeatureSegment[] = boxEdges(
        (i) => ({ x: i & 1 ? H : -H, y: i & 2 ? H : -H, z: i & 4 ? H : -H }),
        -1,
        false,
    );
    for (const c of cols) {
        const P = (u: number, n: number, v: number): Vec3 => ({
            x: c.ox + c.U.x * u + c.N.x * n + c.V.x * v,
            y: c.oy + c.U.y * u + c.N.y * n + c.V.y * v,
            z: c.oz + c.U.z * u + c.N.z * n + c.V.z * v,
        });
        if (c.kind === "box") {
            out.push(
                ...boxEdges((i) => P(i & 1 ? c.hu : -c.hu, i & 2 ? 2 * c.hh : 0, i & 4 ? c.hv : -c.hv), c.index, true),
            );
        } else {
            const apex = P(0, 2 * c.hh, 0);
            for (const [su, sv] of [
                [1, 1],
                [1, -1],
                [-1, 1],
                [-1, -1],
            ])
                out.push(seg(P(su * c.hu, 0, sv * c.hv), apex, c.index));
        }
    }
    return out;
}
