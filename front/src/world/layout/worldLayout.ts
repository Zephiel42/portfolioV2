// Static world layout: themed props (box / pyramid colliders) and content pads on each face.
// Replaces GET /api/objects (back/seed.py is legacy). Pure data, no three.js.
//
// Coordinates are face-local (u, v) in the FACE_FRAMES tangent basis, |u|,|v| <= H = 5.
// In the canonical face view (TARGET_QUATS) u points right and v points up / away from the viewer.
// Every face keeps the same bands so faces read alike:
//   v > 3.6 ............ back row (tall props live here, they do not hide pads)
//   -3.4 < v < 3.6 ..... pads and low props
//   v < -3.6 ........... title band (painted section title, see render/FaceArtView.ts)
// Pad `label` / `subtitle` are lookup keys into t.labels / t.subtitles (falling back to the raw string).
//
// Physics only sees boxes and pyramids: every prop is exactly one collider (the shape itself);
// its visuals (render/PropsView.ts) stay inside that volume, apart from small "ghost" details
// placed high above the jump arcs (crane jib, flag tips).

import { pyramidHeightForSlope, type ShapeDesc } from "../physics/sdf";
import type { PadDesc } from "../physics/pads";
import { FACE_IDS, type FaceId } from "./faceFrames";

/** Visual dressing of a collider (see render/PropsView.ts). */
export type PropKind =
    // generic
    | "plain"
    // Education
    | "school"
    | "mountain"
    | "books"
    // Experience
    | "tower"
    | "glassPyramid"
    | "waterTower"
    // Projects (construction site)
    | "construction"
    | "crane"
    | "crates"
    | "cone"
    | "gravel"
    // Skills
    | "serverRack"
    | "toolbox"
    | "skillPyramid"
    // Profile + interests
    | "house"
    | "robot"
    | "arcade"
    | "podium"
    | "bookStack"
    | "mailbox"
    // Game
    | "spaceship";

export interface ShapeLayout extends ShapeDesc {
    /** How the collider is dressed. */
    prop: PropKind;
    /** Optional tint (defaults chosen by the renderer per prop / face). */
    color?: string;
}

export interface PadLayout extends PadDesc {
    /** Route opened in the EmbeddedPanel (also the pad id). */
    path: string;
    /** Label key (t.labels[label] ?? label). */
    label: string;
    /** Optional subtitle key (t.subtitles[subtitle] ?? subtitle). */
    subtitle?: string;
    color: string;
}

/** What an action pad does when the little cube settles on it. */
export type PadAction = "board";

/**
 * Action pad: same dwell trigger as a content pad (PhysicsWorld sees it as a plain PadDesc),
 * but it runs an engine action instead of opening a route. Kept OUT of `pads` on purpose, so
 * every entry of `pads` stays a real page (route / PAGE_META / FaceList links / HUD chips).
 */
export interface ActionPadLayout extends PadDesc {
    action: PadAction;
    /** Label key (t.labels[label] ?? label). */
    label: string;
    /** Optional subtitle key (t.subtitles[subtitle] ?? subtitle). */
    subtitle?: string;
    color: string;
}

export interface FaceLayout {
    face: FaceId;
    /** The game face: holds only the spaceship collider and its boarding action pad (validate.ts). */
    game?: boolean;
    shapes: readonly ShapeLayout[];
    pads: readonly PadLayout[];
    /** Action pads (e.g. the spaceship hatch). */
    actions?: readonly ActionPadLayout[];
}

/** Id of the spaceship's boarding action pad. */
export const SHIP_BOARD_ID = "ship:board";
/** Spaceship collider on the game face (one box; footprint u +-1.4, v 0.1..2.5). Visuals: render/ShipView.ts. */
export const SHIP = { u: 0, v: 1.3, w: 2.8, h: 0.9, d: 2.4 } as const;

/** Standard pad radius. */
export const PAD_R = 0.55;
/** Pyramid slope used for all pyramids (the glide material is tuned for it). */
export const PYRAMID_SLOPE_DEG = 38;

const pyr = (face: FaceId, prop: PropKind, u: number, v: number, w: number): ShapeLayout => ({
    face,
    prop,
    u,
    v,
    kind: "pyramid",
    w,
    h: pyramidHeightForSlope(w, PYRAMID_SLOPE_DEG),
});
const box = (face: FaceId, prop: PropKind, u: number, v: number, w: number, h: number, d?: number): ShapeLayout => ({
    face,
    prop,
    u,
    v,
    kind: "box",
    w,
    h,
    ...(d !== undefined ? { d } : {}),
});
const pad = (
    face: FaceId,
    u: number,
    v: number,
    path: string,
    label: string,
    color: string,
    subtitle?: string,
): PadLayout => ({ face, u, v, r: PAD_R, id: path, path, label, color, ...(subtitle ? { subtitle } : {}) });

export const FACE_LAYOUT: Readonly<Record<FaceId, FaceLayout>> = {
    // +y Education: a school with columns and a "mountain of knowledge".
    top: {
        face: "top",
        shapes: [
            box("top", "school", 0.9, 2.5, 3.0, 1.3, 1.6),
            pyr("top", "mountain", -2.9, 2.4, 1.7),
        ],
        pads: [
            pad("top", -1.9, -1.0, "/education/polytech", "Polytech", "#4361ee", "2021 – 2026"),
            pad("top", 1.9, -1.0, "/education/toeic", "TOEIC", "#06d6a0", "980 / 990"),
        ],
    },
    // -y Skills: a server rack and a stepped "pyramid of skills".
    bottom: {
        face: "bottom",
        shapes: [
            box("bottom", "serverRack", -1.9, 2.5, 0.9, 1.6, 0.7),
            pyr("bottom", "skillPyramid", 1.9, 2.5, 1.8),
        ],
        pads: [
            pad("bottom", -1.9, -0.8, "/skills", "Skills", "#6a4c93"),
            pad("bottom", 1.9, -0.8, "/soft-skills", "Soft Skills", "#e76f51"),
        ],
    },
    // +z Profile + interests (start face): a house (about), a mailbox (contact), an arcade cabinet
    // (hobbies & sports), a stack of books (reading) and a robot (AI).
    front: {
        face: "front",
        shapes: [
            box("front", "bookStack", 0, -2.9, 0.8, 0.5, 0.5),
            box("front", "arcade", -2.4, -2.9, 0.8, 0.6, 0.5),
            box("front", "house", -3.9, 0.8, 1.0, 1.1, 1.2),
            box("front", "robot", 3.9, 0.8, 1.0, 1.0, 1.0),
            box("front", "mailbox", 2.9, 3.0, 0.4, 0.75, 0.4),
        ],
        pads: [
            pad("front", -1.4, 3.0, "/about", "About", "#ff9f1c", "about me"),
            pad("front", 1.4, 3.0, "/contact", "Contact", "#7209b7", "links"),
            pad("front", -2.4, -1.4, "/hobbies", "Hobbies & Sports", "#f77f00", "games · tennis"),
            pad("front", 0, -1.4, "/reading", "Lectures", "#ffd166", "books"),
            pad("front", 2.4, -1.4, "/ai-views", "IA", "#a855f7", "views"),
        ],
    },
    // -z Game: a little spaceship parked on a launch pad. The little cube boards it through the hatch
    // (rear ramp, facing the viewer) by settling on the "ship:board" action pad; the nose points to +v.
    // The pad sits at v = -1.2 so a jump from the opposite face (front / START) routes via BOTTOM and
    // enters over the empty title band instead of crossing the ship (launch.ts viaCandidates).
    back: {
        face: "back",
        game: true,
        shapes: [box("back", "spaceship", SHIP.u, SHIP.v, SHIP.w, SHIP.h, SHIP.d)],
        pads: [],
        actions: [
            {
                face: "back",
                u: 0,
                v: -1.2,
                r: PAD_R,
                id: SHIP_BOARD_ID,
                action: "board",
                label: "Board",
                subtitle: "play",
                color: "#ba55d3",
            },
        ],
    },
    // -x Experience: a skyline (VISC tower, Pyralis glass pyramid, SUEZ water tower).
    left: {
        face: "left",
        shapes: [
            box("left", "tower", -2.6, 2.5, 1.1, 2.2, 1.1),
            pyr("left", "glassPyramid", 0, 2.5, 1.8),
            box("left", "waterTower", 2.6, 2.5, 0.9, 1.8, 0.9),
        ],
        pads: [
            pad("left", -2.6, -0.9, "/experience/visc", "VISC", "#3a86ff", "Mai – sept. 2025"),
            pad("left", 0, -0.9, "/experience/pyralis", "Pyralis", "#ff6b35", "2023"),
            pad("left", 2.6, -0.9, "/experience/suez", "SUEZ", "#2ec4b6", "Mai – nov. 2026"),
        ],
    },
    // +x Projects: a building under construction, a crane and crates.
    right: {
        face: "right",
        shapes: [
            box("right", "construction", -2.5, 3.4, 1.6, 1.6, 1.0),
            box("right", "crane", 0.9, 3.5, 0.45, 2.8, 0.45),
            box("right", "crates", 3.4, 3.4, 0.8, 0.6, 0.7),
        ],
        pads: [
            pad("right", -2.6, 1.3, "/projects/eco-app", "Éco App", "#2a9d8f", "2026"),
            pad("right", 0, 1.3, "/projects/game-3d", "Jeu 3D", "#e76f51", "2025"),
            pad("right", 2.6, 1.3, "/projects/dominion", "Dominion C++", "#6a4c93", "2024"),
            pad("right", -2.6, -1.1, "/projects/cybersec", "Audit Cyber", "#c1121f", "2025"),
            pad("right", 0, -1.1, "/projects/nlu", "NLU", "#7b2ff7", "2025"),
            pad("right", 2.6, -1.1, "/projects/portfolio", "Portfolio", "#4488ff", "2026"),
        ],
    },
};

/** Where the little cube starts (front = Profile, between the two pad rows). */
export const START: { readonly face: FaceId; readonly u: number; readonly v: number } = { face: "front", u: 0, v: 0.8 };

export interface WorldLayout {
    shapes: readonly ShapeLayout[];
    /** Content pads (each opens a route). */
    pads: readonly PadLayout[];
    /** Action pads (optional so ad-hoc test layouts stay `{ shapes, pads }`). */
    actions?: readonly ActionPadLayout[];
}

/** Flattened layout (shape order = collider index order in PhysicsWorld). */
export const WORLD_LAYOUT: WorldLayout = {
    shapes: FACE_IDS.flatMap((f) => FACE_LAYOUT[f].shapes),
    pads: FACE_IDS.flatMap((f) => FACE_LAYOUT[f].pads),
    actions: FACE_IDS.flatMap((f) => FACE_LAYOUT[f].actions ?? []),
};

/** Every dwell trigger of a layout (content pads, then action pads): what PhysicsWorld, picking and PadsView see. */
export const triggerPads = (layout: WorldLayout): readonly (PadLayout | ActionPadLayout)[] => [
    ...layout.pads,
    ...(layout.actions ?? []),
];

const PAD_INDEX = new Map(WORLD_LAYOUT.pads.map((p) => [p.id, p]));
const ACTION_INDEX = new Map((WORLD_LAYOUT.actions ?? []).map((p) => [p.id, p]));

export const padById = (id: string): PadLayout | undefined => PAD_INDEX.get(id);
export const actionById = (id: string): ActionPadLayout | undefined => ACTION_INDEX.get(id);
