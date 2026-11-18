import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PAGE_META } from "../../../seo";
import { DT, HALF_S } from "../../physics/constants";
import { buildColliders, sdSceneDist } from "../../physics/sdf";
import { planJump } from "../../physics/launch";
import { PhysicsWorld } from "../../physics/PhysicsWorld";
import { FACE_IDS, faceToLocal } from "../faceFrames";
import { MAX_SHAPES_PER_FACE, validateLayout } from "../validate";
import { FACE_LAYOUT, SHIP_BOARD_ID, START, WORLD_LAYOUT, actionById, padById, triggerPads, type ShapeLayout } from "../worldLayout";

const GAME_FACES = FACE_IDS.filter((f) => FACE_LAYOUT[f].game);

const here = dirname(fileURLToPath(import.meta.url));

describe("world layout", () => {
    it("passes validation", () => {
        expect(validateLayout(WORLD_LAYOUT, GAME_FACES)).toEqual([]);
    });

    it("validation catches broken layouts", () => {
        const bad = {
            shapes: [...WORLD_LAYOUT.shapes, { face: "top" as const, prop: "plain" as const, u: 4.6, v: 0, kind: "box" as const, w: 1, h: 1 }],
            pads: [...WORLD_LAYOUT.pads, { ...WORLD_LAYOUT.pads[0], u: WORLD_LAYOUT.shapes[0].u, v: WORLD_LAYOUT.shapes[0].v }],
        };
        const kinds = new Set(validateLayout(bad).map((i) => i.kind));
        expect(kinds.has("bounds")).toBe(true);
        expect(kinds.has("duplicate")).toBe(true);
        expect(kinds.has("padGround")).toBe(true);
    });

    it("validation keeps the game face to the spaceship only and the title band free", () => {
        const extra: ShapeLayout = { face: "back", prop: "plain", u: 3.2, v: -2.0, kind: "box", w: 0.6, h: 0.6 };
        const bad = {
            ...WORLD_LAYOUT,
            shapes: [...WORLD_LAYOUT.shapes, extra],
            pads: [...WORLD_LAYOUT.pads, { ...WORLD_LAYOUT.pads[0], id: "x", path: "/x", face: "top" as const, u: 0, v: -4.0 }],
        };
        const issues = validateLayout(bad, GAME_FACES);
        expect(issues.filter((i) => i.kind === "game").map((i) => i.face)).toEqual(["back"]);
        expect(issues.some((i) => i.kind === "titleBand")).toBe(true);
    });

    it("validation: the game face takes no content pads and no other prop, a boarding pad needs the ship", () => {
        const withPad = { ...WORLD_LAYOUT, pads: [...WORLD_LAYOUT.pads, { ...WORLD_LAYOUT.pads[0], id: "g", path: "/g", face: "back" as const, u: 3, v: -1.5 }] };
        expect(validateLayout(withPad, GAME_FACES).some((i) => i.kind === "game" && i.face === "back")).toBe(true);

        const swapped = { ...WORLD_LAYOUT, shapes: WORLD_LAYOUT.shapes.map((s) => (s.prop === "spaceship" ? { ...s, prop: "crates" as const } : s)) };
        const msgs = validateLayout(swapped, GAME_FACES).filter((i) => i.kind === "game").map((i) => i.message);
        expect(msgs.some((m) => m.includes("only hold the spaceship"))).toBe(true);
        expect(msgs.some((m) => m.includes("needs a spaceship"))).toBe(true);

        // Action pads get the geometric checks too (here: on the ship's footprint).
        const ship = FACE_LAYOUT.back.shapes[0];
        const onShip = { ...WORLD_LAYOUT, actions: [{ ...actionById(SHIP_BOARD_ID)!, u: ship.u, v: ship.v }] };
        expect(validateLayout(onShip, GAME_FACES).some((i) => i.kind === "padGround")).toBe(true);
        // Duplicate ids across content and action pads.
        const dup = { ...WORLD_LAYOUT, actions: [{ ...actionById(SHIP_BOARD_ID)!, id: WORLD_LAYOUT.pads[0].id }] };
        expect(validateLayout(dup, GAME_FACES).some((i) => i.kind === "duplicate")).toBe(true);
    });

    it("has 18 pads with unique paths; quick resume and /info live in the top bar, not on the cube", () => {
        const paths = WORLD_LAYOUT.pads.map((p) => p.path);
        expect(paths).toHaveLength(18);
        expect(new Set(paths).size).toBe(18);
        for (const offCube of ["/quick-resume", "/info", "/sports"]) expect(paths).not.toContain(offCube);
        expect(FACE_LAYOUT.top.pads).toHaveLength(2);
        expect(FACE_LAYOUT.bottom.pads).toHaveLength(2);
        expect(FACE_LAYOUT.front.pads).toHaveLength(5);
        expect(FACE_LAYOUT.back.pads).toHaveLength(0);
        expect(FACE_LAYOUT.left.pads).toHaveLength(3);
        expect(FACE_LAYOUT.right.pads).toHaveLength(6);
        for (const p of WORLD_LAYOUT.pads) expect(padById(p.id)).toBe(p);
    });

    it("every pad path has PAGE_META and an App route", () => {
        const app = readFileSync(resolve(here, "../../../App.tsx"), "utf8");
        const routes = new Set([...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]));
        for (const p of WORLD_LAYOUT.pads) {
            expect(PAGE_META[p.path], p.path).toBeDefined();
            expect(routes.has(p.path), p.path).toBe(true);
        }
    });

    it("only uses pyramids and boxes; every content face is dressed, the game face only holds the spaceship", () => {
        expect(GAME_FACES).toEqual(["back"]);
        for (const f of FACE_IDS) {
            const s = FACE_LAYOUT[f].shapes;
            if (FACE_LAYOUT[f].game) {
                expect(s).toHaveLength(1);
                expect(s[0].prop).toBe("spaceship");
                expect(s[0].kind).toBe("box");
                expect(s[0].h).toBeLessThanOrEqual(1); // low enough for arcs from the adjacent faces
                continue;
            }
            expect(s.length).toBeGreaterThanOrEqual(2);
            expect(s.length).toBeLessThanOrEqual(MAX_SHAPES_PER_FACE);
            for (const shape of s) {
                expect(["box", "pyramid"]).toContain(shape.kind);
                expect(shape.prop).not.toBe("plain");
            }
        }
    });

    it("the game face has one boarding action pad, kept out of the content pads", () => {
        const actions = WORLD_LAYOUT.actions ?? [];
        expect(actions.map((a) => a.id)).toEqual([SHIP_BOARD_ID]);
        const board = actionById(SHIP_BOARD_ID)!;
        expect(board.face).toBe("back");
        expect(board.action).toBe("board");
        expect(padById(SHIP_BOARD_ID)).toBeUndefined();
        expect(WORLD_LAYOUT.pads.some((p) => p.id === SHIP_BOARD_ID)).toBe(false);
        // In front of the hatch (the ship's -v side), below the hull.
        const ship = FACE_LAYOUT.back.shapes[0];
        const hatchV = ship.v - (ship.d ?? ship.w) / 2;
        expect(board.u).toBeCloseTo(ship.u);
        expect(board.v).toBeLessThan(hatchV);
        expect(hatchV - (board.v + board.r)).toBeLessThan(1.2);
    });

    it("the little cube can land on the free floor of the game face", () => {
        const world = new PhysicsWorld({ shapes: WORLD_LAYOUT.shapes, pads: triggerPads(WORLD_LAYOUT) }, { start: START });
        const req = world.jumpTo(faceToLocal("back", 2.8, -1.5, HALF_S));
        expect(req.status).toBe("scheduled");
    });

    it("start spot is free and every pad is reachable from it", () => {
        const cols = buildColliders(WORLD_LAYOUT.shapes);
        const start = faceToLocal(START.face, START.u, START.v, HALF_S);
        expect(sdSceneDist(cols, start.x, start.y, start.z)).toBeGreaterThan(HALF_S - 0.01);
        for (const p of WORLD_LAYOUT.pads) {
            const target = faceToLocal(p.face, p.u, p.v, HALF_S);
            const res = planJump(start, target, { colliders: cols, startFace: START.face });
            expect(res.kind, p.path).not.toBe("fail");
        }
    });

    it("jumping from the start onto every pad opens it (real layout, full physics)", () => {
        const world = new PhysicsWorld({ shapes: WORLD_LAYOUT.shapes, pads: triggerPads(WORLD_LAYOUT) }, { start: START });
        const failed: string[] = [];
        for (const p of WORLD_LAYOUT.pads) {
            world.reset(START.face, START.u, START.v);
            const req = world.jumpTo(faceToLocal(p.face, p.u, p.v, HALF_S));
            let entered = false;
            for (let i = 0; i < Math.round(8 / DT) && !entered; i++) {
                world.stepFixed();
                for (const e of world.drainEvents()) if (e.type === "padEnter" && e.id === p.id) entered = true;
            }
            if (req.status !== "scheduled" || !entered) failed.push(`${p.path} (${req.status})`);
        }
        expect(failed).toEqual([]);
    });

    // Same harness as the pad test above, with the boarding pad among the triggers (as WorldEngine does).
    const reaches = (world: PhysicsWorld, id: string, target: ReturnType<typeof faceToLocal>): string | null => {
        const req = world.jumpTo(target);
        let entered = false;
        for (let i = 0; i < Math.round(8 / DT) && !entered; i++) {
            world.stepFixed();
            for (const e of world.drainEvents()) {
                if (e.type === "padEnter" && e.id === id) entered = true;
                else if (e.type === "padEnter") return `entered ${e.id} on the way`;
            }
        }
        return req.status === "scheduled" && entered ? null : `${req.status}${entered ? "" : ", never settled"}`;
    };

    it("jumping from the start onto the spaceship's boarding pad triggers it (full physics)", () => {
        const board = actionById(SHIP_BOARD_ID)!;
        const world = new PhysicsWorld({ shapes: WORLD_LAYOUT.shapes, pads: triggerPads(WORLD_LAYOUT) }, { start: START });
        expect(reaches(world, board.id, faceToLocal(board.face, board.u, board.v, HALF_S))).toBeNull();
    });

    it("the boarding pad is reachable from every content pad and every face centre (full physics)", () => {
        const board = actionById(SHIP_BOARD_ID)!;
        const target = faceToLocal(board.face, board.u, board.v, HALF_S);
        const world = new PhysicsWorld({ shapes: WORLD_LAYOUT.shapes, pads: triggerPads(WORLD_LAYOUT) }, { start: START });
        const starts = [
            ...WORLD_LAYOUT.pads.map((p) => ({ face: p.face, u: p.u, v: p.v, name: p.path })),
            ...FACE_IDS.filter((f) => f !== "back").map((f) => ({ face: f, u: 0, v: 0, name: `${f} centre` })),
        ];
        const failed: string[] = [];
        for (const s of starts) {
            world.reset(s.face, s.u, s.v);
            world.resetPads(); // standing on a content pad must not open it
            const why = reaches(world, board.id, target);
            if (why) failed.push(`${s.name}: ${why}`);
        }
        expect(failed).toEqual([]);
    });

    it("after leaving the ship on the boarding pad, the pad does not re-fire until the cube walks off", () => {
        const board = actionById(SHIP_BOARD_ID)!;
        const world = new PhysicsWorld({ shapes: WORLD_LAYOUT.shapes, pads: triggerPads(WORLD_LAYOUT) }, { start: START });
        // What WorldEngine does when the cube leaves the ship.
        world.reset(board.face, board.u, board.v);
        world.resetPads();
        let fired = false;
        for (let i = 0; i < Math.round(1.5 / DT); i++) {
            world.stepFixed();
            for (const e of world.drainEvents()) if (e.type === "padEnter") fired = true;
        }
        for (const v of world.particlePositions()) expect(Number.isFinite(v)).toBe(true);
        expect(fired).toBe(false);
        // Hop off onto the free floor, then back: it fires again.
        expect(reaches(world, "-", faceToLocal("back", 2.6, -1.6, HALF_S))).toMatch(/never settled/);
        expect(reaches(world, board.id, faceToLocal(board.face, board.u, board.v, HALF_S))).toBeNull();
    });
});
