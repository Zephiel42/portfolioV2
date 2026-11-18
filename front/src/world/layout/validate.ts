// Layout validation: bounds, overlaps, pads on flat ground. Pure module.

import { H } from "../physics/constants";
import { FACE_IDS, type FaceId } from "./faceFrames";
import type { PadDesc } from "../physics/pads";
import type { ShapeLayout, WorldLayout } from "./worldLayout";

/** Shapes must keep their footprint within this extent (|u|,|v| + half width). */
export const SHAPE_EXTENT = H - 0.6;
/** Pads must keep their disc within this extent (gravity tilts within 0.4 of the edges). */
export const PAD_EXTENT = 4.2;
/** Minimum planar gap between two shape footprints. */
export const SHAPE_GAP = 0.6;
/** Minimum planar gap between a pad's rim and any shape footprint (pad = flat ground). */
export const PAD_SHAPE_GAP = 0.35;
/** Minimum distance between pad centres (so the 1.3 r re-arm zones do not overlap). */
export const PAD_PAD_MIN = 2.0;
/** Maximum number of props (colliders) on one face. */
export const MAX_SHAPES_PER_FACE = 8;
/** Upper edge (in v) of the painted title band at the near edge of every face. */
export const TITLE_BAND_TOP = -3.4;

export interface LayoutIssue {
    face: FaceId;
    kind: "bounds" | "overlap" | "padGround" | "padSpacing" | "duplicate" | "shapeCount" | "titleBand" | "game" | "invalid";
    message: string;
}

interface Rect {
    u0: number;
    u1: number;
    v0: number;
    v1: number;
}

export function footprint(s: ShapeLayout): Rect {
    const hu = s.w / 2;
    const hv = (s.kind === "box" ? s.d ?? s.w : s.w) / 2;
    return { u0: s.u - hu, u1: s.u + hu, v0: s.v - hv, v1: s.v + hv };
}

/** Planar distance from a point to a rect (0 inside). */
export function pointRectDistance(u: number, v: number, r: Rect): number {
    const du = Math.max(r.u0 - u, 0, u - r.u1);
    const dv = Math.max(r.v0 - v, 0, v - r.v1);
    return Math.hypot(du, dv);
}

/** Planar gap between two rects (0 when overlapping or touching). */
export function rectGap(a: Rect, b: Rect): number {
    const du = Math.max(a.u0 - b.u1, 0, b.u0 - a.u1);
    const dv = Math.max(a.v0 - b.v1, 0, b.v0 - a.v1);
    return Math.hypot(du, dv);
}

const finite = (...xs: number[]) => xs.every(Number.isFinite);

/**
 * `gameFaces`: game faces. A game face holds at most one shape, which must be the "spaceship" prop,
 * no content pads, and only "board" action pads (which need the spaceship on the same face).
 * Action pads get the same geometric checks as content pads (bounds, flat ground, spacing, title band).
 */
export function validateLayout(layout: WorldLayout, gameFaces: readonly FaceId[] = []): LayoutIssue[] {
    const issues: LayoutIssue[] = [];
    const ids = new Set<string>();
    const paths = new Set<string>();
    const actions = layout.actions ?? [];

    for (const p of [...layout.pads, ...actions]) {
        if (ids.has(p.id)) issues.push({ face: p.face, kind: "duplicate", message: `duplicate pad id ${p.id}` });
        ids.add(p.id);
    }
    // Only content pads open routes.
    for (const p of layout.pads) {
        if (paths.has(p.path)) issues.push({ face: p.face, kind: "duplicate", message: `duplicate pad path ${p.path}` });
        paths.add(p.path);
    }

    for (const face of FACE_IDS) {
        const shapes = layout.shapes.filter((s) => s.face === face);
        const contentPads = layout.pads.filter((p) => p.face === face);
        const faceActions = actions.filter((p) => p.face === face);
        // Geometry checks treat content and action pads alike.
        const pads: PadDesc[] = [...contentPads, ...faceActions];

        if (shapes.length > MAX_SHAPES_PER_FACE) {
            issues.push({ face, kind: "shapeCount", message: `${shapes.length} shapes (max ${MAX_SHAPES_PER_FACE})` });
        }

        shapes.forEach((s, i) => {
            if (!finite(s.u, s.v, s.w, s.h, s.d ?? 1) || s.w <= 0 || s.h <= 0 || (s.d !== undefined && s.d <= 0)) {
                issues.push({ face, kind: "invalid", message: `shape ${i} has invalid dimensions` });
                return;
            }
            const r = footprint(s);
            if (Math.max(Math.abs(r.u0), Math.abs(r.u1), Math.abs(r.v0), Math.abs(r.v1)) > SHAPE_EXTENT + 1e-9) {
                issues.push({ face, kind: "bounds", message: `shape ${i} exceeds +-${SHAPE_EXTENT}` });
            }
            for (let j = i + 1; j < shapes.length; j++) {
                if (rectGap(r, footprint(shapes[j])) < SHAPE_GAP) {
                    issues.push({ face, kind: "overlap", message: `shapes ${i} and ${j} closer than ${SHAPE_GAP}` });
                }
            }
        });

        pads.forEach((p, i) => {
            if (!finite(p.u, p.v, p.r) || p.r <= 0) {
                issues.push({ face, kind: "invalid", message: `pad ${p.id} invalid` });
                return;
            }
            if (Math.max(Math.abs(p.u), Math.abs(p.v)) + p.r > PAD_EXTENT + 1e-9) {
                issues.push({ face, kind: "bounds", message: `pad ${p.id} exceeds +-${PAD_EXTENT}` });
            }
            for (const s of shapes) {
                if (pointRectDistance(p.u, p.v, footprint(s)) - p.r < PAD_SHAPE_GAP) {
                    issues.push({ face, kind: "padGround", message: `pad ${p.id} is not on flat ground` });
                }
            }
            for (let j = i + 1; j < pads.length; j++) {
                if (Math.hypot(p.u - pads[j].u, p.v - pads[j].v) < PAD_PAD_MIN) {
                    issues.push({ face, kind: "padSpacing", message: `pads ${p.id} and ${pads[j].id} too close` });
                }
            }
        });

        if (gameFaces.includes(face)) {
            if (shapes.length > 1 || shapes.some((s) => s.prop !== "spaceship")) {
                issues.push({ face, kind: "game", message: "the game face may only hold the spaceship" });
            }
            if (contentPads.length > 0) {
                issues.push({ face, kind: "game", message: "the game face has no content pads" });
            }
            if (faceActions.some((a) => a.action !== "board")) {
                issues.push({ face, kind: "game", message: "the game face only takes boarding pads" });
            }
        }
        if (faceActions.some((a) => a.action === "board") && !shapes.some((s) => s.prop === "spaceship")) {
            issues.push({ face, kind: "game", message: "a boarding pad needs a spaceship on its face" });
        }

        // Pads sit in the pad area, clear of the painted title band.
        for (const p of pads) {
            if (p.v - p.r < TITLE_BAND_TOP) {
                issues.push({ face, kind: "titleBand", message: `pad ${p.id} overlaps the title band` });
            }
        }
        for (const [i, s] of shapes.entries()) {
            if (footprint(s).v0 < TITLE_BAND_TOP) {
                issues.push({ face, kind: "titleBand", message: `shape ${i} overlaps the title band` });
            }
        }
    }
    return issues;
}
