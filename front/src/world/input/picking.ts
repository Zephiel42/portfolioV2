// Picking: camera ray -> cube-local ray -> sphere trace of sdScene, then click classification
// into a landing target (landing centroid = surface point + HALF_S * normal). Pure (no three).

import { FACE_FRAMES, OPPOSITE, faceFromDirection, faceToLocal, isAdjacent, localToFace, type FaceId } from "../layout/faceFrames";
import { H, HALF_S } from "../physics/constants";
import { findFreeSpot } from "../physics/launch";
import type { PadDesc } from "../physics/pads";
import { makeHit, sdScene, sdSceneDist, type ShapeCollider } from "../physics/sdf";
import type { Vec3 } from "../physics/vec3";

export type Quat = readonly [number, number, number, number];

export interface Ray {
    origin: Vec3;
    /** Unit direction. */
    dir: Vec3;
}

/** Rotate v by unit quaternion q = [x,y,z,w]. */
export function quatRotate(q: Quat, v: Vec3): Vec3 {
    const [qx, qy, qz, qw] = q;
    // t = 2 * cross(q.xyz, v); v' = v + w t + cross(q.xyz, t)
    const tx = 2 * (qy * v.z - qz * v.y);
    const ty = 2 * (qz * v.x - qx * v.z);
    const tz = 2 * (qx * v.y - qy * v.x);
    return {
        x: v.x + qw * tx + (qy * tz - qz * ty),
        y: v.y + qw * ty + (qz * tx - qx * tz),
        z: v.z + qw * tz + (qx * ty - qy * tx),
    };
}

export const quatConjugate = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

/** World ray -> cube-local ray, for a cube at `cubePos` rotated by `cubeQuat`. */
export function rayToLocal(origin: Vec3, dir: Vec3, cubeQuat: Quat, cubePos: Vec3 = { x: 0, y: 0, z: 0 }): Ray {
    const inv = quatConjugate(cubeQuat);
    const o = quatRotate(inv, { x: origin.x - cubePos.x, y: origin.y - cubePos.y, z: origin.z - cubePos.z });
    const d = quatRotate(inv, dir);
    const l = Math.hypot(d.x, d.y, d.z) || 1;
    return { origin: o, dir: { x: d.x / l, y: d.y / l, z: d.z / l } };
}

export type PickHit =
    | { kind: "hit"; point: Vec3; normal: Vec3; shapeId: number; t: number }
    | { kind: "void"; closest: Vec3; distance: number };

/** Bounding radius of everything pickable (big cube corner + tallest shape). */
const BOUND_R = H * Math.sqrt(3) + 2;
const HIT_EPS = 1e-3;
/** Max march step: the broadphase margin of sdSceneDist (shapes farther than that are skipped). */
const STEP_CAP = 1;

/** Sphere-trace the scene along a cube-local ray. Records the point closest to the scene on a miss. */
export function traceRay(cols: readonly ShapeCollider[], ray: Ray, maxSteps = 160): PickHit {
    const { origin: o, dir: d } = ray;
    // Enter the bounding sphere.
    const b = o.x * d.x + o.y * d.y + o.z * d.z;
    const c = o.x * o.x + o.y * o.y + o.z * o.z - BOUND_R * BOUND_R;
    const disc = b * b - c;
    let best = { x: o.x, y: o.y, z: o.z };
    let bestD = Infinity;
    if (disc < 0) {
        // Misses the bounding sphere: closest point of the line to the origin.
        const t = Math.max(0, -b);
        best = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
        return { kind: "void", closest: best, distance: sdSceneDist(cols, best.x, best.y, best.z) };
    }
    const sq = Math.sqrt(disc);
    let t = Math.max(0, -b - sq);
    const tEnd = -b + sq;
    for (let i = 0; i < maxSteps && t <= tEnd; i++) {
        const x = o.x + d.x * t;
        const y = o.y + d.y * t;
        const z = o.z + d.z * t;
        const dist = sdSceneDist(cols, x, y, z);
        if (dist < bestD) {
            bestD = dist;
            best = { x, y, z };
        }
        if (dist < HIT_EPS) {
            const h = sdScene(cols, x, y, z, makeHit());
            return { kind: "hit", point: { x, y, z }, normal: { ...h.n }, shapeId: h.shapeId, t };
        }
        // sdSceneDist skips shapes whose AABB is farther than its broadphase margin (1), so the
        // returned value is only a safe step bound up to that margin: cap the step to stay conservative.
        t += Math.max(Math.min(dist, STEP_CAP), 0.002);
    }
    return { kind: "void", closest: best, distance: bestD };
}

// ---------------------------------------------------------------------------------------------
// Click classification

/** Clicks within this distance of a pad's rim snap to the pad centre. */
export const PAD_SNAP = 0.6;
/** Landing spots are kept inside this extent on a face. */
export const TARGET_EXTENT = 4.2;
/** Void-click spots are searched inside this extent (away from the edges). */
export const VOID_EXTENT = 3.6;
/** Minimum clearance (centroid to shapes) of a face landing spot. */
const FACE_CLEARANCE = 0.45;
/** Tangent offsets shorter than this are ambiguous (use the screen direction instead). */
const MIN_TANGENT = 0.5;

export interface ClickContext {
    colliders: readonly ShapeCollider[];
    pads: readonly PadDesc[];
    /** Face the little cube is on. */
    face: FaceId;
    /** Little cube centroid (cube-local). */
    body: Vec3;
    /** Cube-local direction from the little cube towards the cursor on screen (void fallback). */
    screenDir?: Vec3;
}

export type ClickSource = "face" | "pad" | "boxTop" | "boxSide" | "pyramid" | "void";

export type ClickTarget =
    | { kind: "target"; target: Vec3; normal: Vec3; face: FaceId; source: ClickSource; padId?: string }
    | { kind: "none"; reason: "noFace" | "noSpot" };

const clampE = (x: number, e: number) => Math.max(-e, Math.min(e, x));

const padAvoid =
    (pads: readonly PadDesc[]) =>
    (face: FaceId, u: number, v: number): boolean =>
        pads.some((p) => p.face === face && Math.hypot(p.u - u, p.v - v) < p.r + 0.6);

function faceTarget(face: FaceId, u: number, v: number, source: ClickSource, padId?: string): ClickTarget {
    const n = FACE_FRAMES[face].n;
    return { kind: "target", target: faceToLocal(face, u, v, HALF_S), normal: { ...n }, face, source, ...(padId ? { padId } : {}) };
}

/** Turn a pick into a landing target. */
export function resolveClick(hit: PickHit, ctx: ClickContext): ClickTarget {
    if (hit.kind === "void") return resolveVoid(hit.closest, ctx);

    if (hit.shapeId >= 0) {
        const c = ctx.colliders[hit.shapeId];
        const rx = hit.point.x - c.ox;
        const ry = hit.point.y - c.oy;
        const rz = hit.point.z - c.oz;
        const lu = rx * c.U.x + ry * c.U.y + rz * c.U.z;
        const lv = rx * c.V.x + ry * c.V.y + rz * c.V.z;
        if (c.kind === "box") {
            const top = hit.normal.x * c.N.x + hit.normal.y * c.N.y + hit.normal.z * c.N.z > 0.7;
            // Side clicks snap onto the top; keep the cube's centre well inside the top face.
            const iu = Math.max(0, c.hu - HALF_S * 0.8);
            const iv = Math.max(0, c.hv - HALF_S * 0.8);
            const u = clampE(lu, iu);
            const v = clampE(lv, iv);
            const k = 2 * c.hh + HALF_S;
            return {
                kind: "target",
                target: {
                    x: c.ox + c.U.x * u + c.V.x * v + c.N.x * k,
                    y: c.oy + c.U.y * u + c.V.y * v + c.N.y * k,
                    z: c.oz + c.U.z * u + c.V.z * v + c.N.z * k,
                },
                normal: { ...c.N },
                face: c.face,
                source: top ? "boxTop" : "boxSide",
            };
        }
        // Pyramid: land on the slope, offset along its normal.
        const n = hit.normal;
        const k = HALF_S + 0.01;
        return {
            kind: "target",
            target: { x: hit.point.x + n.x * k, y: hit.point.y + n.y * k, z: hit.point.z + n.z * k },
            normal: { ...n },
            face: c.face,
            source: "pyramid",
        };
    }

    // Big cube surface.
    const face = faceFromDirection(hit.normal);
    const l = localToFace(face, hit.point);
    let u = clampE(l.u, TARGET_EXTENT);
    let v = clampE(l.v, TARGET_EXTENT);
    let bestPad: PadDesc | null = null;
    let bestD = Infinity;
    for (const p of ctx.pads) {
        if (p.face !== face) continue;
        const d = Math.hypot(p.u - u, p.v - v) - p.r;
        if (d <= PAD_SNAP && d < bestD) {
            bestD = d;
            bestPad = p;
        }
    }
    if (bestPad) return faceTarget(face, bestPad.u, bestPad.v, "pad", bestPad.id);
    const p = faceToLocal(face, u, v, HALF_S);
    if (sdSceneDist(ctx.colliders, p.x, p.y, p.z) < FACE_CLEARANCE) {
        const spot = findFreeSpot(ctx.colliders, face, u, v, { clearance: FACE_CLEARANCE, maxExtent: TARGET_EXTENT });
        if (!spot) return { kind: "none", reason: "noSpot" };
        u = spot.u;
        v = spot.v;
    }
    return faceTarget(face, u, v, "face");
}

/** Face chosen for a void click whose closest point is `closest` (see resolveClick). */
export function voidFace(closest: Vec3, ctx: Pick<ClickContext, "face" | "body" | "screenDir">): FaceId | null {
    const proj = faceFromDirection(closest);
    if (isAdjacent(proj, ctx.face)) return proj;
    // Same or opposite face: use the dominant tangent axis of (closest - body), else the screen direction.
    const n = FACE_FRAMES[ctx.face].n;
    const tangent = (d: Vec3): Vec3 => {
        const dn = d.x * n.x + d.y * n.y + d.z * n.z;
        return { x: d.x - dn * n.x, y: d.y - dn * n.y, z: d.z - dn * n.z };
    };
    let t = tangent({ x: closest.x - ctx.body.x, y: closest.y - ctx.body.y, z: closest.z - ctx.body.z });
    if (Math.hypot(t.x, t.y, t.z) < MIN_TANGENT) {
        if (!ctx.screenDir) return null;
        t = tangent(ctx.screenDir);
        if (Math.hypot(t.x, t.y, t.z) < 1e-6) return null;
    }
    const f = faceFromDirection(t);
    return isAdjacent(f, ctx.face) && f !== OPPOSITE[ctx.face] ? f : null;
}

function resolveVoid(closest: Vec3, ctx: ClickContext): ClickTarget {
    const face = voidFace(closest, ctx);
    if (!face) return { kind: "none", reason: "noFace" };
    const l = localToFace(face, closest);
    const spot = findFreeSpot(ctx.colliders, face, clampE(l.u, VOID_EXTENT), clampE(l.v, VOID_EXTENT), {
        clearance: 0.75,
        maxExtent: VOID_EXTENT,
        avoid: padAvoid(ctx.pads),
    });
    if (!spot) return { kind: "none", reason: "noSpot" };
    return faceTarget(face, spot.u, spot.v, "void");
}
