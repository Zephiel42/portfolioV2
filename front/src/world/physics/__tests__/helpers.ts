import { faceToLocal, FACE_FRAMES, type FaceId } from "../../layout/faceFrames";
import { DT, HALF_S } from "../constants";
import { PhysicsWorld, type PhysicsEvent, type WorldLayoutDesc } from "../PhysicsWorld";
import { pyramidHeightForSlope, type ShapeDesc } from "../sdf";
import type { Vec3 } from "../vec3";

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const EMPTY: WorldLayoutDesc = { shapes: [], pads: [] };

export const PYR_W = 3;
export const PYR_H = pyramidHeightForSlope(PYR_W, 38);

/** A representative layout: a box and a 38° pyramid on every face. */
export function testLayout(): WorldLayoutDesc {
    const faces: FaceId[] = ["top", "bottom", "left", "right", "front", "back"];
    const shapes: ShapeDesc[] = [];
    for (const face of faces) {
        shapes.push({ face, u: -2.5, v: 2.5, kind: "box", w: 1.4, h: 0.8 });
        shapes.push({ face, u: 2.2, v: -2.2, kind: "pyramid", w: PYR_W, h: PYR_H });
    }
    return {
        shapes,
        pads: faces.map((face, i) => ({ face, u: 2.5, v: 2.5, r: 0.55, id: `pad-${i}` })),
    };
}

/** Run fixed steps for `seconds`, collecting events. */
export function run(world: PhysicsWorld, seconds: number, onStep?: (t: number) => void): PhysicsEvent[] {
    const out: PhysicsEvent[] = [];
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) {
        world.stepFixed();
        out.push(...world.drainEvents());
        onStep?.(i * DT);
    }
    return out;
}

/** Run until grounded & slow (or sleeping) after a jump; returns time taken. */
export function settle(world: PhysicsWorld, maxSeconds = 4): number {
    let t = 0;
    let calm = 0;
    while (t < maxSeconds) {
        world.stepFixed();
        world.drainEvents();
        t += DT;
        const v = world.body.velocity();
        if (world.grounded && !world.launching && Math.hypot(v.x, v.y, v.z) < 0.05) calm += DT;
        else calm = 0;
        if (world.body.sleeping || calm > 0.25) break;
    }
    return t;
}

export const landingPoint = (face: FaceId, u: number, v: number): Vec3 => faceToLocal(face, u, v, HALF_S);

export const planar = (face: FaceId, a: Vec3, b: Vec3): number => {
    const n = FACE_FRAMES[face].n;
    const d = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
    const dn = d.x * n.x + d.y * n.y + d.z * n.z;
    return Math.hypot(d.x - dn * n.x, d.y - dn * n.y, d.z - dn * n.z);
};
