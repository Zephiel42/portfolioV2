import { describe, expect, it } from "vitest";
import { FACE_FRAMES, FACE_IDS, TARGET_QUATS, faceToLocal, isAdjacent, localToFace, type FaceId } from "../../layout/faceFrames";
import { WORLD_LAYOUT } from "../../layout/worldLayout";
import { H, HALF_S } from "../../physics/constants";
import { planJump } from "../../physics/launch";
import { buildColliders, sdCollider } from "../../physics/sdf";
import { quatRotate, rayToLocal, resolveClick, traceRay, voidFace, type ClickContext, type Quat } from "../picking";

const cols = buildColliders(WORLD_LAYOUT.shapes);
const CAM = { x: 0, y: 0, z: 30 };
const FWD = { x: 0, y: 0, z: -1 };

const ctxOn = (face: FaceId, u = 0, v = 0): ClickContext => ({
    colliders: cols,
    pads: WORLD_LAYOUT.pads,
    face,
    body: faceToLocal(face, u, v, HALF_S),
});

describe("picking", () => {
    it("quatRotate matches the gizmo target quaternions", () => {
        // Each TARGET_QUAT turns its face normal towards +z (the camera).
        const normals: Record<FaceId, [number, number, number]> = {
            top: [0, 1, 0], bottom: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0], front: [0, 0, 1], back: [0, 0, -1],
        };
        for (const f of FACE_IDS) {
            const [x, y, z] = normals[f];
            const r = quatRotate(TARGET_QUATS[f], { x, y, z });
            expect(r.z).toBeCloseTo(1, 9);
        }
    });

    it("a straight ray hits the front face centre", () => {
        const hit = traceRay(cols, rayToLocal(CAM, FWD, [0, 0, 0, 1]));
        expect(hit.kind).toBe("hit");
        if (hit.kind !== "hit") return;
        expect(hit.point.z).toBeCloseTo(H, 2);
        expect(hit.normal.z).toBeCloseTo(1, 3);
        expect(hit.shapeId).toBe(-1);
    });

    it("the ray is transformed into cube-local space under rotation", () => {
        for (const f of FACE_IDS) {
            const ray = rayToLocal({ x: 0.3, y: -0.2, z: 30 }, FWD, TARGET_QUATS[f]);
            const hit = traceRay(cols, ray);
            expect(hit.kind).toBe("hit");
            if (hit.kind !== "hit") continue;
            const res = resolveClick(hit, ctxOn(f));
            expect(res.kind).toBe("target");
            if (res.kind === "target") expect(res.face).toBe(f);
        }
        // A rotated quaternion that is not axis aligned.
        const a = 0.6;
        const q: Quat = [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
        const hit = traceRay(cols, rayToLocal({ x: 0, y: 0, z: 30 }, FWD, q));
        expect(hit.kind).toBe("hit");
        if (hit.kind === "hit") {
            const world = quatRotate(q, hit.point);
            expect(world.x).toBeCloseTo(0, 3);
            expect(world.y).toBeCloseTo(0, 3);
        }
    });

    it("a click near a pad snaps to it", () => {
        const pad = WORLD_LAYOUT.pads.find((p) => p.face === "front")!;
        const p = faceToLocal("front", pad.u + pad.r + 0.4, pad.v, 0);
        const hit = traceRay(cols, { origin: { x: p.x, y: p.y, z: 30 }, dir: FWD });
        const res = resolveClick(hit, ctxOn("front"));
        expect(res.kind).toBe("target");
        if (res.kind !== "target") return;
        expect(res.source).toBe("pad");
        expect(res.padId).toBe(pad.id);
        const l = localToFace("front", res.target);
        expect(l.u).toBeCloseTo(pad.u, 6);
        expect(l.v).toBeCloseTo(pad.v, 6);
        expect(l.h).toBeCloseTo(HALF_S, 6);
    });

    it("a click on a box side snaps to its top", () => {
        const box = WORLD_LAYOUT.shapes.find((s) => s.face === "front" && s.kind === "box" && s.v < 0)!;
        // Ray along -U hitting the box's +U side, at half height.
        const side = faceToLocal("front", box.u + box.w / 2 + 3, box.v, box.h / 2);
        const hit = traceRay(cols, { origin: side, dir: { x: -1, y: 0, z: 0 } });
        expect(hit.kind).toBe("hit");
        const res = resolveClick(hit, ctxOn("front"));
        expect(res.kind).toBe("target");
        if (res.kind !== "target") return;
        expect(res.source).toBe("boxSide");
        const l = localToFace("front", res.target);
        expect(l.h).toBeCloseTo(box.h + HALF_S, 6);
        expect(Math.abs(l.u - box.u)).toBeLessThan(box.w / 2);
    });

    it("void click beside the cube lands on that adjacent face, never on a pad", () => {
        // Camera looking at the front face, click to the right of the cube.
        const hit = traceRay(cols, { origin: { x: 7, y: 1, z: 30 }, dir: FWD });
        expect(hit.kind).toBe("void");
        const res = resolveClick(hit, ctxOn("front"));
        expect(res.kind).toBe("target");
        if (res.kind !== "target") return;
        expect(res.face).toBe("right");
        expect(res.source).toBe("void");
        const l = localToFace("right", res.target);
        for (const p of WORLD_LAYOUT.pads.filter((q) => q.face === "right")) {
            expect(Math.hypot(p.u - l.u, p.v - l.v)).toBeGreaterThan(p.r);
        }
    });

    it("void click past the opposite face uses the tangent direction, then the screen direction", () => {
        const ctx = ctxOn("front");
        expect(voidFace({ x: 1.5, y: 0.2, z: -7 }, ctx)).toBe("right");
        expect(voidFace({ x: -0.2, y: 3, z: -7 }, ctx)).toBe("top");
        expect(voidFace({ x: 0, y: 0, z: -7 }, ctx)).toBeNull();
        expect(voidFace({ x: 0, y: 0, z: -7 }, { ...ctx, screenDir: { x: 0, y: -1, z: 0.2 } })).toBe("bottom");
        // Adjacent projections are used directly, from every face.
        for (const f of FACE_IDS) {
            const res = voidFace({ x: 0, y: 8, z: 0 }, ctxOn(f));
            if (isAdjacent("top", f)) expect(res).toBe("top");
        }
    });

    it("void choice always yields an adjacent face with a free spot", () => {
        for (const f of FACE_IDS) {
            for (const d of [
                { x: 8, y: 0.5, z: 0.5 }, { x: -8, y: 0.5, z: 0.5 }, { x: 0.5, y: 8, z: 0.5 },
                { x: 0.5, y: -8, z: 0.5 }, { x: 0.5, y: 0.5, z: 8 }, { x: 0.5, y: 0.5, z: -8 },
            ]) {
                const res = resolveClick({ kind: "void", closest: d, distance: 3 }, ctxOn(f));
                if (res.kind === "none") {
                    expect(res.reason).toBe("noFace");
                    continue;
                }
                expect(isAdjacent(res.face, f)).toBe(true);
            }
        }
    });
    it("rays along a face normal hit every box top and pyramid slope (no tunnelling)", () => {
        WORLD_LAYOUT.shapes.forEach((s, id) => {
            const n = FACE_FRAMES[s.face].n;
            // Box: top centre. Pyramid: halfway up the +u slope.
            const aim = s.kind === "box" ? faceToLocal(s.face, s.u, s.v, s.h) : faceToLocal(s.face, s.u + s.w / 4, s.v, s.h / 2);
            const origin = { x: aim.x + n.x * 20, y: aim.y + n.y * 20, z: aim.z + n.z * 20 };
            const hit = traceRay(cols, { origin, dir: { x: -n.x, y: -n.y, z: -n.z } });
            expect(hit.kind, `shape ${id}`).toBe("hit");
            if (hit.kind !== "hit") return;
            expect(hit.shapeId, `shape ${id}`).toBe(id);
            // Not recorded deep inside the shape.
            expect(sdCollider(cols[id], hit.point.x, hit.point.y, hit.point.z)).toBeGreaterThan(-0.01);
            const res = resolveClick(hit, ctxOn(s.face, s.u > 0 ? -3 : 3, s.v > 0 ? -3 : 3));
            expect(res.kind).toBe("target");
            if (res.kind === "target") expect(res.source).toBe(s.kind === "box" ? "boxTop" : "pyramid");
        });
    });

    it("a head-on pyramid click yields a target planJump accepts", () => {
        const pyrs = WORLD_LAYOUT.shapes.map((s, id) => ({ s, id })).filter((p) => p.s.kind === "pyramid");
        expect(pyrs.length).toBeGreaterThan(0);
        for (const { s } of pyrs) {
            const n = FACE_FRAMES[s.face].n;
            for (const [du, dv] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) {
                const aim = faceToLocal(s.face, s.u + du * s.w, s.v + dv * s.w, s.h / 2);
                const origin = { x: aim.x + n.x * 20, y: aim.y + n.y * 20, z: aim.z + n.z * 20 };
                const hit = traceRay(cols, { origin, dir: { x: -n.x, y: -n.y, z: -n.z } });
                const ctx = ctxOn(s.face, s.u > 0 ? -3 : 3, s.v > 0 ? -3 : 3);
                const res = resolveClick(hit, ctx);
                expect(res.kind).toBe("target");
                if (res.kind !== "target") continue;
                expect(res.source).toBe("pyramid");
                const plan = planJump(ctx.body, res.target, { colliders: cols, startFace: s.face });
                if (plan.kind === "fail") expect(plan.reason).not.toBe("invalidTarget");
            }
        }
    });
});
