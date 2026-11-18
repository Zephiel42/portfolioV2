import { describe, expect, it } from "vitest";
import { faceToLocal, FACE_IDS, localToFace } from "../../layout/faceFrames";
import { DT, HALF_S, H } from "../constants";
import { findFreeSpot } from "../launch";
import { PhysicsWorld } from "../PhysicsWorld";
import { sdBigCube } from "../sdf";
import { EMPTY, PYR_H, PYR_W, rng, run, testLayout } from "./helpers";

const allFinite = (a: ArrayLike<number>) => {
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false;
    return true;
};

describe("soft body", () => {
    it("rests still on a flat face and goes to sleep", () => {
        for (const face of FACE_IDS) {
            const w = new PhysicsWorld(EMPTY, { start: { face, u: 1, v: -1.5 } });
            const c0 = w.body.centroid();
            run(w, 3);
            const c1 = w.body.centroid();
            expect(Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z)).toBeLessThan(0.01);
            expect(w.grounded).toBe(true);
            expect(w.body.sleeping).toBe(true);
            expect(w.face).toBe(face);
        }
    });

    it("rests on a box top", () => {
        const layout = { shapes: [{ face: "front" as const, u: 0.5, v: 0.5, kind: "box" as const, w: 1.4, h: 0.8 }], pads: [] };
        const w = new PhysicsWorld(layout, { start: { face: "front", u: 0.5, v: 0.5 } });
        w.reset("front", 0.5, 0.5, 0.8 + HALF_S + 0.002);
        run(w, 3);
        const l = localToFace("front", w.body.centroid());
        expect(l.h).toBeGreaterThan(0.8 + HALF_S - 0.02);
        expect(l.h).toBeLessThan(0.8 + HALF_S + 0.02);
        expect(Math.hypot(l.u - 0.5, l.v - 0.5)).toBeLessThan(0.01);
        expect(w.body.sleeping).toBe(true);
    });

    it("glides slowly (0.3-1.2 u/s) down a 38° pyramid", () => {
        const layout = { shapes: [{ face: "top" as const, u: 0, v: 0, kind: "pyramid" as const, w: PYR_W, h: PYR_H }], pads: [] };
        const w = new PhysicsWorld(layout);
        // Drop the cube onto the upper part of the +U slope, aligned with it.
        const a = (38 * Math.PI) / 180;
        const sx = 0.35;
        const sy = PYR_H * (1 - sx / (PYR_W / 2));
        const c = { x: sx + Math.sin(a) * (HALF_S + 0.01), y: H + sy + Math.cos(a) * (HALF_S + 0.01), z: 0 };
        w.body.reset(c, [0, 0, -Math.sin(a / 2), Math.cos(a / 2)]);
        run(w, 0.3);
        const p0 = w.body.centroid();
        run(w, 0.4);
        const p1 = w.body.centroid();
        const speed = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z) / 0.4;
        expect(speed).toBeGreaterThan(0.3);
        expect(speed).toBeLessThan(1.2);
        expect(p1.x).toBeGreaterThan(p0.x); // downhill
        expect(w.grounded).toBe(true); // a slope counts as ground (can jump from it)
        expect(w.body.sleeping).toBe(false);
        // Eventually comes to rest on the flat face at the foot of the pyramid.
        run(w, 4);
        const l = localToFace("top", w.body.centroid());
        expect(l.h).toBeLessThan(HALF_S + 0.05);
        expect(l.u).toBeGreaterThan(PYR_W / 2 - 0.1);
    });

    it("tips off an edge onto the adjacent face when mostly past it", () => {
        const w = new PhysicsWorld(EMPTY);
        w.reset("top", H + 0.45, 0.3); // centroid 0.45 past the +x edge
        const events = run(w, 3);
        expect(w.face).toBe("right");
        expect(w.grounded).toBe(true);
        expect(events.some((e) => e.type === "faceChange" && e.from === "top" && e.to === "right")).toBe(true);
        const l = localToFace("right", w.body.centroid());
        expect(Math.abs(l.h - HALF_S)).toBeLessThan(0.05);
    });

    it("a cube balanced on an edge tips over to one side", () => {
        for (const [lean, expected] of [
            [0.03, "right"],
            [-0.03, "top"],
        ] as const) {
            const w = new PhysicsWorld(EMPTY);
            // Rotated 45° about z, resting on its edge exactly on the big cube's top/right edge.
            const s = Math.sin(Math.PI / 8), c = Math.cos(Math.PI / 8);
            const k = HALF_S + 0.003; // centroid = edge + half-diagonal along the bisector
            w.body.reset({ x: H + k + lean, y: H + k - lean, z: 0 }, [0, 0, -s, c]);
            run(w, 3);
            expect(w.face).toBe(expected);
            const l = localToFace(expected, w.body.centroid());
            expect(Math.abs(l.h - HALF_S)).toBeLessThan(0.05); // ends flat on that face
        }
    });

    it("never stays perched tilted on an edge", () => {
        for (const over of [0.05, 0.15, 0.25, 0.35]) {
            const w = new PhysicsWorld(EMPTY);
            w.reset("top", H + over, -0.5);
            run(w, 4);
            const l = localToFace(w.face, w.body.centroid());
            expect(Math.abs(l.h - HALF_S)).toBeLessThan(0.03); // flat on a face, not resting on the edge
            expect(w.grounded).toBe(true);
        }
    });

    it("stays on when barely over the edge", () => {
        const w = new PhysicsWorld(EMPTY);
        w.reset("top", H - 0.5, 0); // fully on the face, near the edge
        run(w, 3);
        expect(w.face).toBe("top");
    });

    it("is visibly floppy (deforms on impact, then recovers)", () => {
        const w = new PhysicsWorld(EMPTY);
        w.reset("top", 0, 0, HALF_S + 2.5);
        let peak = 0;
        run(w, 1.5, () => {
            peak = Math.max(peak, w.body.deformation());
        });
        expect(peak).toBeGreaterThan(0.03); // > 5% of the edge
        expect(w.body.deformation()).toBeLessThan(0.01);
        expect(w.grounded).toBe(true);
    });

    it("no NaN after 60 s of random jumps", () => {
        const layout = testLayout();
        const w = new PhysicsWorld(layout, { start: { face: "top", u: 0, v: 0 } });
        const r = rng(1234);
        let launches = 0;
        let lands = 0;
        let next = 0.5;
        const steps = Math.round(60 / DT);
        for (let i = 0; i < steps; i++) {
            const t = i * DT;
            if (t >= next) {
                next = t + 0.4 + r() * 0.8;
                const face = FACE_IDS[Math.floor(r() * 6)];
                const spot = findFreeSpot(w.colliders, face, (r() * 2 - 1) * 4, (r() * 2 - 1) * 4) ?? { u: 0, v: 0 };
                // Mix valid targets with some on slopes/box tops and occasional junk.
                const roll = r();
                const target =
                    roll < 0.05
                        ? { x: NaN, y: 0, z: 0 }
                        : roll < 0.15
                          ? { x: (r() - 0.5) * 30, y: (r() - 0.5) * 30, z: (r() - 0.5) * 30 }
                          : faceToLocal(face, spot.u, spot.v, HALF_S);
                w.jumpTo(target);
            }
            w.stepFixed();
            for (const e of w.drainEvents()) {
                if (e.type === "launch") launches++;
                if (e.type === "land") lands++;
            }
            expect(allFinite(w.particlePositions())).toBe(true);
            const c = w.body.centroid();
            expect(sdBigCube(c.x, c.y, c.z)).toBeGreaterThan(0.05);
        }
        expect(launches).toBeGreaterThan(20);
        expect(lands).toBeGreaterThan(20);
    });
});
