import { describe, expect, it } from "vitest";
import { ADJACENT, FACE_IDS, OPPOSITE, faceToLocal, localToFace, type FaceId } from "../../layout/faceFrames";
import { H, HALF_S } from "../constants";
import { findFreeSpot, planJump } from "../launch";
import { PhysicsWorld, type PhysicsEvent } from "../PhysicsWorld";
import { rollout } from "../trajectory";
import { EMPTY, PYR_H, PYR_W, planar, rng, run, settle, testLayout } from "./helpers";

/** Jump, wait for the land event, settle, and return the final centroid & face. */
function jumpAndSettle(w: PhysicsWorld, target: { x: number; y: number; z: number }) {
    const req = w.jumpTo(target);
    const events: PhysicsEvent[] = [];
    let landed = 0;
    for (let i = 0; i < 1200 && (landed === 0 || w.launching || !w.grounded); i++) {
        w.stepFixed();
        for (const e of w.drainEvents()) {
            events.push(e);
            if (e.type === "land") landed++;
        }
    }
    settle(w);
    return { req, events, c: w.body.centroid(), face: w.face };
}

describe("trajectory", () => {
    it("closed-form same-face plan matches the integrator rollout exactly", () => {
        const start = faceToLocal("top", -1, 1, HALF_S);
        const target = faceToLocal("top", 2, -1.5, HALF_S);
        const plan = planJump(start, target, { colliders: [] });
        expect(plan.kind).toBe("jump");
        if (plan.kind !== "jump") return;
        expect(plan.method).toBe("closed");
        const r = rollout(start, plan.v0, plan.steps);
        expect(Math.hypot(r.pos.x - target.x, r.pos.y - target.y, r.pos.z - target.z)).toBeLessThan(1e-9);
    });
});

describe("trajectory vs body", () => {
    it("the body's centroid follows the predicted path in flight (same face and cross face)", () => {
        for (const [face, target] of [
            ["top", faceToLocal("top", 2.5, -1, HALF_S)],
            ["right", faceToLocal("right", -1, 2, HALF_S)],
        ] as const) {
            const w = new PhysicsWorld(EMPTY, { start: { face: "top", u: -1, v: 1 } });
            run(w, 0.3);
            w.jumpTo(target);
            let plan: import("../launch").JumpPlan | null = null;
            let k = 0;
            let maxDev = 0;
            for (let i = 0; i < 400; i++) {
                w.stepFixed();
                for (const e of w.drainEvents()) if (e.type === "launch") plan = e.plan;
                if (!plan) continue;
                k++;
                if (k >= plan.steps - 2) break; // stop just before touchdown
                const c = w.body.centroid();
                const p = plan.path;
                maxDev = Math.max(maxDev, Math.hypot(c.x - p[k * 3], c.y - p[k * 3 + 1], c.z - p[k * 3 + 2]));
            }
            expect(plan).not.toBeNull();
            expect(plan!.landFace).toBe(face);
            expect(maxDev).toBeLessThan(1e-3);
        }
    });
});

describe("launch", () => {
    it("same-face jumps land within 0.15", () => {
        const layout = testLayout();
        const r = rng(7);
        for (const face of FACE_IDS) {
            const w = new PhysicsWorld(layout, { start: { face, u: 0, v: 0 } });
            for (let k = 0; k < 4; k++) {
                const spot = findFreeSpot(w.colliders, face, (r() * 2 - 1) * 3.5, (r() * 2 - 1) * 3.5)!;
                const target = faceToLocal(face, spot.u, spot.v, HALF_S);
                const res = jumpAndSettle(w, target);
                expect(res.req.status).toBe("scheduled");
                expect(res.face).toBe(face);
                expect(planar(face, res.c, target)).toBeLessThan(0.15);
            }
        }
    });

    it("same-face jump onto a box top", () => {
        const layout = { shapes: [{ face: "top" as const, u: 1.5, v: 0, kind: "box" as const, w: 1.4, h: 0.8 }], pads: [] };
        const w = new PhysicsWorld(layout, { start: { face: "top", u: -1.5, v: 0.5 } });
        const target = faceToLocal("top", 1.5, 0.1, 0.8 + HALF_S);
        const res = jumpAndSettle(w, target);
        expect(Math.hypot(res.c.x - target.x, res.c.y - target.y, res.c.z - target.z)).toBeLessThan(0.15);
    });

    it("adjacent-face jumps land on the right face within 0.2 (all 24 ordered pairs)", () => {
        const misses: string[] = [];
        for (const seed of [42, 1337]) {
        const r = rng(seed);
        for (const from of FACE_IDS) {
            for (const to of ADJACENT[from]) {
                const su = (r() * 2 - 1) * 3.5, sv = (r() * 2 - 1) * 3.5;
                const tu = (r() * 2 - 1) * 3.5, tv = (r() * 2 - 1) * 3.5;
                const w = new PhysicsWorld(EMPTY, { start: { face: from, u: su, v: sv } });
                run(w, 0.8); // settle / sleep
                const target = faceToLocal(to, tu, tv, HALF_S);
                const res = jumpAndSettle(w, target);
                const miss = planar(to, res.c, target);
                if (res.face !== to || miss >= 0.2) misses.push(`${from}->${to} face=${res.face} miss=${miss.toFixed(3)}`);
                expect(res.req.status).toBe("scheduled");
            }
        }
        }
        expect(misses).toEqual([]);
    });

    it("adjacent-face jumps with terrain present", () => {
        const layout = testLayout();
        const r = rng(99);
        const misses: string[] = [];
        for (const from of FACE_IDS) {
            for (const to of ADJACENT[from]) {
                const w = new PhysicsWorld(layout, { start: { face: from, u: 0, v: 0 } });
                run(w, 0.8);
                const spot = findFreeSpot(w.colliders, to, (r() * 2 - 1) * 3.5, (r() * 2 - 1) * 3.5)!;
                const target = faceToLocal(to, spot.u, spot.v, HALF_S);
                const res = jumpAndSettle(w, target);
                const miss = planar(to, res.c, target);
                if (res.req.status !== "scheduled" || res.face !== to || miss >= 0.2)
                    misses.push(`${from}->${to} ${res.req.status} face=${res.face} miss=${miss.toFixed(3)}`);
            }
        }
        expect(misses).toEqual([]);
    });

    it("opposite-face jumps take two hops via an adjacent face", () => {
        const r = rng(5);
        for (const from of FACE_IDS) {
            const to: FaceId = OPPOSITE[from];
            const w = new PhysicsWorld(EMPTY, { start: { face: from, u: (r() * 2 - 1) * 3, v: (r() * 2 - 1) * 3 } });
            run(w, 0.5);
            const target = faceToLocal(to, (r() * 2 - 1) * 3, (r() * 2 - 1) * 3, HALF_S);
            const plan = w.previewJump(target);
            expect(plan.kind).toBe("split");
            if (plan.kind !== "split") continue;
            expect(ADJACENT[from]).toContain(plan.via);
            expect(ADJACENT[to]).toContain(plan.via);
            const faces: FaceId[] = [];
            w.jumpTo(target);
            let launches = 0;
            for (let i = 0; i < 1200 && !(launches >= 2 && w.grounded && !w.launching); i++) {
                w.stepFixed();
                for (const e of w.drainEvents()) {
                    if (e.type === "launch") launches++;
                    if (e.type === "land") faces.push(e.face);
                }
            }
            settle(w);
            expect(launches).toBe(2);
            expect(faces[0]).toBe(plan.via);
            expect(w.face).toBe(to);
            expect(planar(to, w.body.centroid(), target)).toBeLessThan(0.2);
        }
    });

    it("can jump from a slope while gliding", () => {
        const layout = { shapes: [{ face: "top" as const, u: 0, v: 0, kind: "pyramid" as const, w: PYR_W, h: PYR_H }], pads: [] };
        const w = new PhysicsWorld(layout);
        const a = (38 * Math.PI) / 180;
        const sx = 0.4;
        const sy = PYR_H * (1 - sx / (PYR_W / 2));
        w.body.reset({ x: sx + Math.sin(a) * (HALF_S + 0.01), y: H + sy + Math.cos(a) * (HALF_S + 0.01), z: 0 }, [
            0,
            0,
            -Math.sin(a / 2),
            Math.cos(a / 2),
        ]);
        run(w, 0.3);
        expect(w.grounded).toBe(true);
        const target = faceToLocal("top", -3, 2, HALF_S);
        const res = jumpAndSettle(w, target);
        expect(res.req.status).toBe("scheduled");
        expect(planar("top", res.c, target)).toBeLessThan(0.15);
        expect(localToFace("top", res.c).h).toBeLessThan(HALF_S + 0.05);
    });

    it("buffers a click while airborne (no double jump)", () => {
        const w = new PhysicsWorld(EMPTY);
        const t1 = faceToLocal("top", 2, 0, HALF_S);
        const t2 = faceToLocal("top", 2, 2, HALF_S);
        expect(w.jumpTo(t1).status).toBe("scheduled");
        run(w, 0.15);
        expect(w.jumpTo(t2).status).toBe("buffered");
        let launches = 0;
        run(w, 4, () => undefined).forEach((e) => {
            if (e.type === "launch") launches++;
        });
        expect(launches).toBe(1); // the second one (first launched inside the first 0.15 s)
        expect(planar("top", w.body.centroid(), t2)).toBeLessThan(0.15);
    });

    it("never keeps a stale buffered target around", () => {
        // A buffered target left over without a "land" event (short airborne spell, failed re-plan).
        const w = new PhysicsWorld(EMPTY);
        settle(w);
        const stale = faceToLocal("top", -2, -2, HALF_S);
        const peek = w as unknown as { buffered: { x: number; y: number; z: number } | null };
        // (a) A direct jump replaces it: only one launch, ending at the new target.
        peek.buffered = { ...stale };
        const t1 = faceToLocal("top", 2, 0, HALF_S);
        expect(w.jumpTo(t1).status).toBe("scheduled");
        expect(peek.buffered).toBeNull();
        let launches = 0;
        run(w, 3).forEach((e) => {
            if (e.type === "launch") launches++;
        });
        expect(launches).toBe(1);
        expect(planar("top", w.body.centroid(), t1)).toBeLessThan(0.15);
        // (b) Once grounded again it is consumed right away, not on some later landing.
        peek.buffered = { ...stale };
        w.stepFixed();
        expect(peek.buffered).toBeNull();
        expect(w.launching).toBe(true);
    });

    it("rejects invalid targets", () => {
        const w = new PhysicsWorld(EMPTY);
        expect(w.jumpTo({ x: NaN, y: 0, z: 0 }).status).toBe("failed");
        expect(w.jumpTo({ x: 0, y: 4, z: 0 }).status).toBe("failed"); // inside the big cube
    });
});
