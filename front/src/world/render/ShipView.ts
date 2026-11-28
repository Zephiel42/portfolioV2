// The spaceship on the game face, shared with the space voyage (createModel): a friendly but
// fantastic explorer lying on its launch deck, nose to +v (away from the viewer), rear hatch and
// engines facing the viewer. Animated, so it is NOT part of the merged PropsView meshes (the deck
// under it is: PropsView "spaceship").
//
// Look: an iridescent pearl fuselage lofted from superellipse sections (round at the nose, softly
// squared at the tail so the rear hatch fits) under a jewel-cut glass canopy framed in gold; crescent
// "manta" wings (their root extensions run along the nose) with a gull dihedral that sweep up into
// canted feather fins carrying the nav lights; a dorsal blade with the strobe; twin slim engine pods
// sunk in the wings, with gold intake rings and glowing blue-cyan ion rings around the nozzles;
// landing legs, and the rear hatch that folds down into a ramp onto a cabin lit in the accent colour.
// The livery is PAINTED, not modelled (render/shipTextures.ts): a deep shade of the face's accent as
// nose mask, flank swooshes, spine band, wing leading edges and hatch door, gold pinstripes, hull
// numbers and a roundel, panel lines with rivets, grime and soot, and an emissive map of light strips
// and portholes that pulse with the engines. Roughness / metalness / bump come from a packed data map. On the cube
// face the lit materials reflect a small procedural studio; in the voyage they reflect the game's sky.
//
// Prop-local frame (same as PropsView): x = U, y = n (up), z = -V (towards the viewer). The hull stays
// inside its box collider (w 2.8 x h 0.9 x d 2.4), apart from small ghost details (the light halos),
// the open ramp lying on the deck and the engine flames.
//
// Draw calls: static parts are merged per material (painted hull, deep accent, gold trim, chrome,
// dark, lights); the rest are the few pieces that animate (hatch, legs, nozzles, flames, lights) or
// need their own blending (glass, glints, halos).
//
// Hand-off for the space voyage (take-off / landing): `root` is a cube-local Object3D whose local +y
// is the face normal. Lifting `root.position` along that axis (see `normal`) flies the whole ship
// (hull, hatch, engines, pilot) off the cube; `setLegs(0..1)` folds the landing legs into the hull.
//
// ONE LIVERY for the ship on the cube and in the voyage (it is the same ship): the painted pearl is
// remapped to a deep midnight indigo under royal violet swooshes, gold trims and teal light lines (a
// shader remap of the same painted textures, no extra texture: LIVERY + LIGHT_LINES). On the cube it
// keeps its studio reflections and clearcoat. The voyage's copy (createModel), seen from behind by
// the chase camera, is matte with faint sky reflections and sun glare, a fill light, a thin teal
// fresnel and a rim in the colour of the sector's sun (so it never washes out to a pale shape in the
// bright nebulae and its outline reads against dark skies); and the rear hatch is covered by a main
// engine (a flared bell with a gold lip and nozzle rings around a hot cyan-to-violet core), the
// pods' nozzles getting the same hot cores.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FACE_FRAMES, FACE_META } from "../layout/faceFrames";
import type { ShapeLayout } from "../layout/worldLayout";
import type { ShipVisuals } from "../engine/shipState";
import { propFrame } from "./PropsView";
import type { ResourceTracker } from "./ResourceTracker";
import { createShipTextures, studioEnvironment, uvDoor, uvFin, uvFuselage, uvPod, uvRear, uvWing, type ShipPaintLayout } from "./shipTextures";

// ── Dimensions (prop-local units) ────────────────────────────────────────────────────────────
/** Fuselage: nose tip, rear bulkhead (the hatch wall) and the centre line height. */
const NOSE_Z = -1.17;
const NOSE_LEN = 1.0;
const REAR_Z = 1.1;
const BODY_Y = 0.47;
const FUS_LEN = REAR_Z - NOSE_Z;
/** Hatch pivot (prop-local): bottom edge of the rear door, just behind the bulkhead. */
const HINGE = new THREE.Vector3(0, 0.19, REAR_Z + 0.01);
const DOOR_W = 0.42;
const DOOR_H = 0.4;
const DOOR_T = 0.03;
/** Door angle when fully open (rad): past vertical, so the ramp's lip rests on the deck. */
const DOOR_OPEN = Math.PI / 2 + Math.asin((HINGE.y - 0.035) / DOOR_H);
/** Where the little cube disappears (prop-local, just inside the hatch). */
const HATCH_POINT = new THREE.Vector3(0, 0.3, 0.95);
/** Engine pods: centre line and the nozzle exit plane (game/view/ShipRig.ts mirrors these). */
const ENGINE_X = 0.62;
const ENGINE_Y = 0.38;
const POD_R = 0.12;
const POD_FRONT = -0.06;
const POD_REAR = 1.0;
const ENGINE_Z = 1.14;
/** Wings: root top height, root line (x) and the gull dihedral (rad). */
const WING_Y = 0.33;
const ROOT_X = 0.22;
const DIHEDRAL = 0.2;
/** Wing-tip fins: where they stand on the wing (flat-plate x) and their outward cant (rad). */
const TIP_X = 1.27;
const TIP_CANT = 0.32;
/** Landing legs hang from this height (their mesh scales towards it when folding). */
const LEG_TOP = 0.26;
/** Canopy bubble (ellipsoid centre and radii). */
const CANOPY_C = new THREE.Vector3(0, 0.62, -0.48);
const CANOPY_R = new THREE.Vector3(0.25, 0.27, 0.46);

const TAU = Math.PI * 2;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a: number, b: number, x: number) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};
const spow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);

// ── Outlines: path commands (x, z) for the right side; mirrored for the left ────────────────
type Cmd = readonly ["m", number, number] | readonly ["l", number, number] | readonly ["q", number, number, number, number];
/**
 * Crescent "manta" wing: a leading-edge root extension running forward along the nose, the swept
 * leading edge rounding into a raked tip, and a concave trailing edge.
 */
const WING_CMDS: readonly Cmd[] = [
    ["m", 0.2, -0.88],
    ["q", 0.3, -0.5, 0.5, -0.22],
    ["q", 0.95, 0.12, 1.22, 0.5],
    ["q", 1.33, 0.66, 1.34, 0.86],
    ["l", 1.3, 1.12],
    ["q", 1.08, 0.78, 0.8, 0.92],
    ["l", 0.55, 1.04],
    ["l", 0.2, 1.04],
];
/** The leading edge and the tip (the livery band and the light strip follow it). */
const WING_EDGE_CMDS: readonly Cmd[] = WING_CMDS.slice(0, 5);
/** The crescent trailing edge, tip to root (a light strip runs along it: the chase camera sees it). */
const WING_TRAIL_CMDS: readonly Cmd[] = [
    ["m", 1.3, 1.12],
    ["q", 1.08, 0.78, 0.8, 0.92],
    ["l", 0.55, 1.04],
];
/** Wing-tip fin, (z, y) from its foot on the wing; and its swept leading edge. */
const TIP_FIN_CMDS: readonly Cmd[] = [
    ["m", 0.58, 0],
    ["l", 0.98, 0],
    ["q", 1.04, 0.16, 1.1, 0.32],
    ["q", 0.88, 0.22, 0.58, 0],
];
const TIP_FIN_EDGE: readonly Cmd[] = [
    ["m", 0.58, 0],
    ["q", 0.88, 0.22, 1.1, 0.32],
];
/** Dorsal blade (z, y), its foot buried in the spine; and its leading edge. */
const DORSAL_CMDS: readonly Cmd[] = [
    ["m", 0.5, 0.66],
    ["l", 1.05, 0.66],
    ["l", 1.05, 0.8],
    ["q", 1.0, 0.85, 0.94, 0.85],
    ["q", 0.74, 0.76, 0.5, 0.66],
];
const DORSAL_EDGE: readonly Cmd[] = [
    ["m", 0.5, 0.66],
    ["q", 0.74, 0.76, 0.94, 0.85],
    ["l", 1.0, 0.85],
];

/** Run outline commands into a Shape / Path, x mirrored by sx. */
function trace<T extends THREE.Path>(cmds: readonly Cmd[], sx: number, target: T): T {
    for (const c of cmds) {
        if (c[0] === "m") target.moveTo(sx * c[1], c[2]);
        else if (c[0] === "l") target.lineTo(sx * c[1], c[2]);
        else target.quadraticCurveTo(sx * c[1], c[2], sx * c[3], c[4]);
    }
    return target;
}

/** Outline points (for the painter), right side. */
const pointsOf = (cmds: readonly Cmd[], closed: boolean): [number, number][] => {
    const pts = (closed ? trace(cmds, 1, new THREE.Shape()) : trace(cmds, 1, new THREE.Path())).getPoints(10);
    return pts.map((p) => [p.x, p.y]);
};

const M = (p: [number, number, number], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));

/** Wing placement: up to the root height, tilted up about the root line by the dihedral. */
const wingMatrix = (sx: number) =>
    new THREE.Matrix4()
        .makeTranslation(sx * ROOT_X, WING_Y, 0)
        .multiply(new THREE.Matrix4().makeRotationZ(sx * DIHEDRAL))
        .multiply(new THREE.Matrix4().makeTranslation(-sx * ROOT_X, 0, 0));

/** Wing-tip fin placement: standing on the tilted wing near its tip, canted outwards. */
const tipFinMatrix = (sx: number) =>
    wingMatrix(sx)
        .multiply(new THREE.Matrix4().makeTranslation(sx * TIP_X, -0.004, 0))
        .multiply(new THREE.Matrix4().makeRotationZ(-sx * TIP_CANT));

// ── Geometry helpers ─────────────────────────────────────────────────────────────────────────

type MatKey = "hull" | "accent" | "trim" | "metal" | "dark" | "light";
const MAT_KEYS: readonly MatKey[] = ["hull", "accent", "trim", "metal", "dark", "light"];

/** Static parts collected per material, merged into one mesh each. Only "hull" keeps its uvs. */
class Parts {
    readonly geos: Record<MatKey, THREE.BufferGeometry[]> = { hull: [], accent: [], trim: [], metal: [], dark: [], light: [] };

    add(key: MatKey, geo: THREE.BufferGeometry, m?: THREE.Matrix4): void {
        if (key === "hull" && !geo.getAttribute("uv")) throw new Error("ShipView: painted part without uvs");
        this.geos[key].push(bake(geo, m, key === "hull"));
    }

    merge(key: MatKey): THREE.BufferGeometry | null {
        const list = this.geos[key];
        if (!list.length) return null;
        return mergeBaked(list);
    }
}

/** Non-indexed copy with position + normal (+ uv when `keepUV`), transformed by `m`; disposes the input. */
function bake(geo: THREE.BufferGeometry, m?: THREE.Matrix4, keepUV = false): THREE.BufferGeometry {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (!keepUV && g.getAttribute("uv")) g.deleteAttribute("uv");
    if (g.getAttribute("uv1")) g.deleteAttribute("uv1");
    g.clearGroups();
    if (m) g.applyMatrix4(m);
    return g;
}

function mergeBaked(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const g = mergeGeometries(list, false);
    for (const p of list) p.dispose();
    if (!g) throw new Error("ShipView: geometry merge failed");
    return g;
}

/** Overwrite a geometry's uvs from its (untransformed) positions. */
function mapUV(geo: THREE.BufferGeometry, fn: (x: number, y: number, z: number, out: THREE.Vector2) => void): THREE.BufferGeometry {
    const pos = geo.getAttribute("position");
    const uv = new Float32Array(pos.count * 2);
    const v = new THREE.Vector2();
    for (let i = 0; i < pos.count; i++) {
        fn(pos.getX(i), pos.getY(i), pos.getZ(i), v);
        uv[i * 2] = v.x;
        uv[i * 2 + 1] = v.y;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return geo;
}

// ── Lofted bodies ────────────────────────────────────────────────────────────────────────────

/** Superellipse cross-section at one z: |x/rx|^n + |y/ry|^n = 1 around (cx, cy). */
interface Section {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    n: number;
}
type SectionFn = (z: number, out: Section) => void;

/**
 * Fuselage section: a rounded nose, the full body under the canopy, then a tail that narrows and
 * dips (the top line slopes down behind the canopy, which keeps the canopy visible from behind) and
 * squares off softly so the rear hatch fits.
 */
const fuselage: SectionFn = (z, o) => {
    const k = clamp01((z - NOSE_Z) / NOSE_LEN);
    const nose = Math.pow(1 - (1 - k) * (1 - k), 0.68);
    const tail = sstep(-0.1, REAR_Z, z);
    o.cx = 0;
    o.cy = BODY_Y - 0.07 * (1 - nose) - 0.03 * tail;
    o.rx = 0.4 * nose * (1 - 0.17 * tail);
    o.ry = 0.3 * nose * (1 - 0.12 * tail);
    o.n = 2.2 + 1.0 * sstep(-0.7, 1.0, z);
};

/** Engine pod section (centred on x = sx * ENGINE_X): rounded intake lip, a slight bulge, rear taper. */
const pod =
    (sx: number): SectionFn =>
    (z, o) => {
        const k = clamp01((z - POD_FRONT) / 0.14);
        const lip = 0.72 + 0.28 * Math.sqrt(1 - (1 - k) * (1 - k));
        const along = clamp01((z - POD_FRONT) / (POD_REAR - POD_FRONT));
        o.cx = sx * ENGINE_X;
        o.cy = ENGINE_Y;
        o.rx = o.ry = POD_R * lip * (1 + 0.08 * Math.sin(Math.PI * along) - 0.1 * sstep(0.75, POD_REAR, z));
        o.n = 2;
    };

/** Flared nozzle bell behind a pod. */
const nozzle =
    (sx: number): SectionFn =>
    (z, o) => {
        const k = clamp01((z - POD_REAR) / (ENGINE_Z - POD_REAR));
        o.cx = sx * ENGINE_X;
        o.cy = ENGINE_Y;
        o.rx = o.ry = POD_R * (0.88 - 0.12 * Math.sin(k * Math.PI)) + 0.012 * k;
        o.n = 2;
    };

const tmpSection: Section = { cx: 0, cy: 0, rx: 0, ry: 0, n: 2 };

/** Point of a section at angle th (0 = +x side, PI/2 = top), pushed out by `grow`. */
function sectionPoint(s: Section, th: number, grow: number, out: THREE.Vector3, z: number): THREE.Vector3 {
    const e = 2 / s.n;
    return out.set(s.cx + (s.rx + grow) * spow(Math.cos(th), e), s.cy + (s.ry + grow) * spow(Math.sin(th), e), z);
}

interface LoftOpts {
    th0?: number;
    th1?: number;
    /** Push the surface outwards (rings sit on the hull without z-fighting). */
    grow?: number;
    /** uv per vertex from (angle, z). */
    uv?: (th: number, z: number, out: THREE.Vector2) => void;
}

/**
 * Surface swept along z through the sections of `fn` (z0 -> z1), over the angles th0..th1. A full
 * turn gets a duplicated seam column (for the uvs) whose normals are welded, so it shades without a
 * seam. Smooth normals, facing outwards.
 */
function loft(fn: SectionFn, z0: number, z1: number, rings: number, segs: number, o: LoftOpts = {}): THREE.BufferGeometry {
    const th0 = o.th0 ?? -Math.PI / 2;
    const th1 = o.th1 ?? th0 + TAU;
    const full = th1 - th0 >= TAU - 1e-6;
    const cols = segs + 1;
    const pos = new Float32Array((rings + 1) * cols * 3);
    const uv = o.uv ? new Float32Array((rings + 1) * cols * 2) : null;
    const v = new THREE.Vector3();
    const t = new THREE.Vector2();
    for (let i = 0; i <= rings; i++) {
        const z = z0 + ((z1 - z0) * i) / rings;
        fn(z, tmpSection);
        for (let j = 0; j < cols; j++) {
            const th = th0 + ((th1 - th0) * j) / segs;
            sectionPoint(tmpSection, th, o.grow ?? 0, v, z);
            v.toArray(pos, (i * cols + j) * 3);
            if (uv && o.uv) {
                o.uv(th, z, t);
                uv[(i * cols + j) * 2] = t.x;
                uv[(i * cols + j) * 2 + 1] = t.y;
            }
        }
    }
    const index: number[] = [];
    for (let i = 0; i < rings; i++) {
        for (let j = 0; j < segs; j++) {
            const a = i * cols + j;
            const b = a + 1;
            const c = a + cols;
            const d = c + 1;
            index.push(a, b, c, b, d, c);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    if (uv) g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    if (full) {
        const n = g.getAttribute("normal") as THREE.BufferAttribute;
        for (let i = 0; i <= rings; i++) {
            const a = i * cols;
            const b = a + segs;
            v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
            n.setXYZ(a, v.x, v.y, v.z);
            n.setXYZ(b, v.x, v.y, v.z);
        }
    }
    return g;
}

/** Flat cap closing a section at z, facing +z (inset by `inset`). */
function cap(fn: SectionFn, z: number, segs: number, inset = 0): THREE.BufferGeometry {
    fn(z, tmpSection);
    const pts: THREE.Vector2[] = [];
    const v = new THREE.Vector3();
    for (let j = 0; j < segs; j++) {
        sectionPoint(tmpSection, (TAU * j) / segs, -inset, v, z);
        pts.push(new THREE.Vector2(v.x, v.y));
    }
    return new THREE.ShapeGeometry(new THREE.Shape(pts), 1).translate(0, 0, z);
}

/** Girth (perimeter) of the fuselage at fuselage-map v (0 nose .. 1 rear). */
function girth(v: number): number {
    const z = NOSE_Z + v * FUS_LEN;
    fuselage(z, tmpSection);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    let len = 0;
    sectionPoint(tmpSection, 0, 0, a, z);
    for (let j = 1; j <= 48; j++) {
        sectionPoint(tmpSection, (TAU * j) / 48, 0, b, z);
        len += a.distanceTo(b);
        a.copy(b);
    }
    return len;
}

// ── Plates ───────────────────────────────────────────────────────────────────────────────────

/** Horizontal plate from an (x, z) shape with soft bevelled edges; its top face at y = 0. */
function plate(shape: THREE.Shape, t: number, bevel = 0.012): THREE.BufferGeometry {
    const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
    // Shape (x, y) -> (x, z); the extrusion goes down (-y); shifted so the bevel tops out at y = 0.
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    return g.translate(0, -bevel, 0);
}

/** Vertical fin from a (z, y) shape, centred on x = 0, with soft edges. */
function fin(shape: THREE.Shape, t: number, bevel = 0.008): THREE.BufferGeometry {
    const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
    // Shape (x, y) -> (z, y); the extrusion runs along x, centred.
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(t / 2, 0, 0)));
    return g;
}

/** Rounded rectangle outline (x, y), bottom edge on y = 0, different bottom / top corner radii. */
function roundedRect(w: number, h: number, rb: number, rt: number): THREE.Shape {
    const x = w / 2;
    const s = new THREE.Shape();
    s.moveTo(-x + rb, 0);
    s.lineTo(x - rb, 0);
    s.quadraticCurveTo(x, 0, x, rb);
    s.lineTo(x, h - rt);
    s.quadraticCurveTo(x, h, x - rt, h);
    s.lineTo(-x + rt, h);
    s.quadraticCurveTo(-x, h, -x, h - rt);
    s.lineTo(-x, rb);
    s.quadraticCurveTo(-x, 0, -x + rb, 0);
    return s;
}

/** Soft radial falloff (white, alpha-only) for additive light halos. */
function haloTexture(): THREE.DataTexture {
    const n = 64;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const dx = (x + 0.5) / n - 0.5;
            const dy = (y + 0.5) / n - 0.5;
            const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
            const a = Math.pow(1 - d, 1.6);
            const i = (y * n + x) * 4;
            data[i] = data[i + 1] = data[i + 2] = 255;
            data[i + 3] = Math.round(255 * a);
        }
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
}

/** What the livery painter needs to know about the shapes above. */
function paintLayout(): ShipPaintLayout {
    const vOf = (z: number) => (z - NOSE_Z) / FUS_LEN;
    return {
        wing: pointsOf(WING_CMDS, true),
        leadingEdge: pointsOf(WING_EDGE_CMDS, false),
        trailingEdge: pointsOf(WING_TRAIL_CMDS, false),
        tipFin: pointsOf(TIP_FIN_CMDS, true),
        tipFinEdge: pointsOf(TIP_FIN_EDGE, false),
        dorsal: pointsOf(DORSAL_CMDS, true),
        dorsalEdge: pointsOf(DORSAL_EDGE, false),
        // Where the bubble meets the hull (it sinks in by about 0.4 of its length at each end).
        canopy: { v0: vOf(CANOPY_C.z - CANOPY_R.z * 0.88), v1: vOf(CANOPY_C.z + CANOPY_R.z * 0.86), du: 0.1 },
        door: { hw: DOOR_W / 2 + 0.03, y0: HINGE.y - 0.012, y1: HINGE.y + DOOR_H + 0.03 },
        hatch: { w: DOOR_W, h: DOOR_H },
        girth,
        length: FUS_LEN,
    };
}

const noRaycast = () => {};

export class ShipView {
    /** Cube-local root (moves on take-off). Local +y = face normal. */
    readonly root = new THREE.Group();
    /** Cube-local point where the little cube enters the ship. */
    readonly hatch = new THREE.Vector3();
    /** Face normal (cube-local unit vector): the take-off direction. */
    readonly normal: THREE.Vector3;
    private readonly tracker: ResourceTracker;
    private readonly hull = new THREE.Group();
    private readonly door = new THREE.Group();
    private readonly legs: THREE.Mesh;
    private readonly pilot: THREE.Mesh;
    private readonly flames: THREE.Mesh;
    /** Painted hull materials (the cube's and the voyage's variant): their light strips pulse... */
    private readonly hullMats: THREE.MeshStandardMaterial[] = [];
    /** ...at these gains (the voyage's is brighter: the chase camera mostly sees the ship backlit). */
    private readonly hullGains: number[] = [];
    /** Lit materials -> their voyage variants (no studio: they reflect the game's sky). */
    private voyageMats: Map<THREE.Material, THREE.Material> | null = null;
    /** Voyage-only engine parts (main engine, hot cores; made on the first launch, shared by copies). */
    private voyageEngine: THREE.Group | null = null;
    private readonly engineMat: THREE.MeshBasicMaterial;
    private readonly engineHaloMat: THREE.SpriteMaterial;
    private readonly flameMat: THREE.MeshBasicMaterial;
    private readonly navRed: THREE.MeshBasicMaterial;
    private readonly navGreen: THREE.MeshBasicMaterial;
    private readonly strobe: THREE.MeshBasicMaterial;
    private readonly haloRed: THREE.SpriteMaterial;
    private readonly haloGreen: THREE.SpriteMaterial;
    private readonly haloStrobe: THREE.SpriteMaterial;
    private readonly hatchLightMat: THREE.MeshBasicMaterial;
    private readonly engineCold = new THREE.Color("#2b2a4a");
    private readonly engineHot = new THREE.Color("#6ff3ff");
    private readonly red = new THREE.Color("#ff2a3d");
    private readonly green = new THREE.Color("#2bff7a");
    private readonly white = new THREE.Color("#ffffff");
    private readonly accent: THREE.Color;
    /** Parked pose of `root` (cube-local), for take-off / landing. */
    private readonly basePos = new THREE.Vector3();
    /** Extra engine thrust 0..1 (take-off / voyage): longer, brighter flames. */
    thrust = 0;

    /**
     * `shadows` doubles as the quality switch: on "high" the hull is iridescent pearl with a
     * clearcoat, the canopy a cut jewel, and the textures are 1024^2 (512^2 otherwise).
     */
    constructor(shape: ShapeLayout, tracker: ResourceTracker, opts: { shadows?: boolean } = {}) {
        const high = !!opts.shadows;
        this.tracker = tracker;
        const accentHex = shape.color ?? FACE_META[shape.face].bg;
        this.accent = new THREE.Color(accentHex);
        const n = FACE_FRAMES[shape.face].n;
        this.normal = new THREE.Vector3(n.x, n.y, n.z);

        const frame = propFrame(shape, new THREE.Matrix4());
        frame.decompose(this.root.position, this.root.quaternion, this.root.scale);
        this.basePos.copy(this.root.position);
        this.hatch.copy(HATCH_POINT).applyMatrix4(frame);
        this.root.name = "spaceship";

        // ── Textures ───────────────────────────────────────────────────────────────────────
        const tex = createShipTextures(paintLayout(), this.accent, high ? 1024 : 512);
        tracker.track(tex.albedo);
        tracker.track(tex.data);
        tracker.track(tex.glow);
        const studio = tracker.track(studioEnvironment());

        // ── Materials ──────────────────────────────────────────────────────────────────────
        const painted = {
            map: tex.albedo,
            roughnessMap: tex.data,
            metalnessMap: tex.data,
            bumpMap: tex.data,
            bumpScale: 1.2,
            roughness: 1,
            metalness: 1,
            emissive: new THREE.Color("#ffffff"),
            emissiveMap: tex.glow,
            emissiveIntensity: 1,
            envMap: studio,
            envMapIntensity: 0.9,
        };
        const hullMat = tracker.track(
            high
                ? new THREE.MeshPhysicalMaterial({
                      ...painted,
                      iridescence: 0.6,
                      iridescenceIOR: 1.45,
                      iridescenceThicknessRange: [220, 560],
                      clearcoat: 0.55,
                      clearcoatRoughness: 0.18,
                  })
                : new THREE.MeshStandardMaterial(painted),
        );
        this.hullMats.push(hullMat);
        this.hullGains.push(1);
        // The same livery as in the voyage (indigo, royal violet, gold, teal lights).
        hullMat.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <map_fragment>", `#include <map_fragment>\n${LIVERY}`)
                .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${LIGHT_LINES}`);
        };
        hullMat.customProgramCacheKey = () => (high ? "ship-cube-hull-hi" : "ship-cube-hull");
        // The intake lips: the livery's royal violet, glowing faintly teal.
        const accentMat = tracker.track(
            new THREE.MeshStandardMaterial({ color: ROYAL.clone(), roughness: 0.3, metalness: 0.55, emissive: TEAL.clone(), emissiveIntensity: 0.06, envMap: studio, envMapIntensity: 1 }),
        );
        const trimMat = tracker.track(new THREE.MeshStandardMaterial({ color: "#f0c47a", roughness: 0.24, metalness: 1, envMap: studio, envMapIntensity: 1.1 }));
        const metalMat = tracker.track(new THREE.MeshStandardMaterial({ color: "#c8c5d8", roughness: 0.3, metalness: 0.95, envMap: studio, envMapIntensity: 1 }));
        const darkMat = tracker.track(new THREE.MeshStandardMaterial({ color: "#1b1830", roughness: 0.42, metalness: 0.55, envMap: studio, envMapIntensity: 0.8 }));
        const lightMat = tracker.track(new THREE.MeshBasicMaterial({ color: "#c9f6ff", toneMapped: false }));
        const glassOpts = {
            color: "#3f93cc",
            roughness: 0.04,
            metalness: 0.2,
            emissive: "#0c3d63",
            emissiveIntensity: 0.9,
            transparent: true,
            opacity: 0.84,
            depthWrite: false,
            flatShading: true,
            envMap: studio,
            envMapIntensity: 1.6,
        };
        const glassMat = tracker.track(
            high
                ? new THREE.MeshPhysicalMaterial({ ...glassOpts, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [260, 620], clearcoat: 1, clearcoatRoughness: 0.05 })
                : new THREE.MeshStandardMaterial(glassOpts),
        );
        const glintMat = tracker.track(
            new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
        );
        this.engineMat = tracker.track(new THREE.MeshBasicMaterial({ color: this.engineCold.clone(), toneMapped: false }));
        this.flameMat = tracker.track(
            new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
        );
        this.navRed = tracker.track(new THREE.MeshBasicMaterial({ color: this.red.clone(), toneMapped: false }));
        this.navGreen = tracker.track(new THREE.MeshBasicMaterial({ color: this.green.clone(), toneMapped: false }));
        this.strobe = tracker.track(new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }));
        this.hatchLightMat = tracker.track(new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false }));
        const halo = tracker.track(haloTexture());
        const haloMat = (color: THREE.ColorRepresentation) =>
            tracker.track(new THREE.SpriteMaterial({ map: halo, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        this.haloRed = haloMat(this.red);
        this.haloGreen = haloMat(this.green);
        this.haloStrobe = haloMat("#ffffff");
        this.engineHaloMat = haloMat("#59e6ff");

        // ── Static hull (merged per material) ────────────────────────────────────────────
        const p = new Parts();
        const SEGS = 48;
        // Fuselage (painted all over) and the flat rear bulkhead (the hatch wall).
        p.add(
            "hull",
            loft(fuselage, NOSE_Z, REAR_Z, 56, SEGS, { uv: (th, z, out) => uvFuselage((th + Math.PI / 2) / TAU, (z - NOSE_Z) / FUS_LEN, out) }),
        );
        p.add("hull", mapUV(cap(fuselage, REAR_Z, SEGS), (x, y, _z, out) => uvRear(x, y, out)));
        // Gold collar at the tail.
        p.add("trim", loft(fuselage, 0.985, 1.02, 1, SEGS, { grow: 0.005 }));

        // Manta wings with a gull dihedral and feather fins at the tips.
        for (const sx of [-1, 1]) {
            const wing = mapUV(plate(trace(WING_CMDS, sx, new THREE.Shape()), 0.035), (x, _y, z, out) => uvWing(sx, x, z, out));
            p.add("hull", wing, wingMatrix(sx));
            const tip = mapUV(fin(trace(TIP_FIN_CMDS, 1, new THREE.Shape()), 0.026), (_x, y, z, out) => uvFin(z, y, out));
            p.add("hull", tip, tipFinMatrix(sx));

            // Engine pod: deep accent intake lip, painted body, gold rings, chrome nozzle bell.
            const f = pod(sx);
            p.add("accent", loft(f, POD_FRONT, POD_FRONT + 0.06, 5, 28));
            p.add(
                "hull",
                loft(f, POD_FRONT + 0.06, POD_REAR, 26, 28, { uv: (th, z, out) => uvPod((th + Math.PI / 2) / TAU, (z - POD_FRONT) / (POD_REAR - POD_FRONT), out) }),
            );
            p.add("trim", new THREE.TorusGeometry(POD_R * 0.8, 0.016, 8, 32), M([sx * ENGINE_X, ENGINE_Y, POD_FRONT + 0.005]));
            p.add("trim", loft(f, 0.9, 0.935, 1, 28, { grow: 0.004 }));
            p.add("metal", loft(nozzle(sx), POD_REAR, ENGINE_Z, 5, 28));
            // Intake: dark disc with a chrome spinner.
            p.add("dark", new THREE.CircleGeometry(POD_R * 0.74, 28), M([sx * ENGINE_X, ENGINE_Y, POD_FRONT + 0.004], [0, Math.PI, 0]));
            p.add("metal", new THREE.ConeGeometry(0.045, 0.1, 16, 1), M([sx * ENGINE_X, ENGINE_Y, POD_FRONT - 0.03], [-Math.PI / 2, 0, 0]));
        }

        // Dorsal blade (carries the strobe) and a short antenna ahead of the canopy.
        p.add("hull", mapUV(fin(trace(DORSAL_CMDS, 1, new THREE.Shape()), 0.03), (_x, y, z, out) => uvFin(z, y, out)));
        p.add("metal", new THREE.CylinderGeometry(0.007, 0.011, 0.14, 6, 1), M([0.12, 0.66, -0.98], [-0.35, 0, 0]));
        p.add("trim", new THREE.SphereGeometry(0.014, 8, 6), M([0.12 , 0.725, -1.005]));

        // Canopy frame: a gold arch across the bubble (a half torus squashed onto its section).
        {
            const ARCH_Z = -0.3;
            const zr = (ARCH_Z - CANOPY_C.z) / CANOPY_R.z;
            const ringR = Math.sqrt(1 - zr * zr) * 1.02;
            p.add("trim", new THREE.TorusGeometry(1, 0.035, 8, 32, Math.PI), M([0, CANOPY_C.y, ARCH_Z], [0, 0, 0], [CANOPY_R.x * ringR, CANOPY_R.y * ringR, 0.6]));
        }

        const mats: Record<MatKey, THREE.Material> = { hull: hullMat, accent: accentMat, trim: trimMat, metal: metalMat, dark: darkMat, light: lightMat };
        for (const key of MAT_KEYS) {
            const g = p.merge(key);
            if (!g) continue;
            tracker.track(g);
            const mesh = new THREE.Mesh(g, mats[key]);
            mesh.castShadow = high && key !== "light";
            mesh.receiveShadow = high && key !== "light";
            mesh.name = `ship-${key}`;
            this.hull.add(mesh);
        }

        // Rear bulkhead: the doorway, a dark cabin lit from the floor in the accent colour (a
        // vertical gradient in vertex colours: reads as depth without any interior geometry).
        const doorway = bake(new THREE.ShapeGeometry(roundedRect(DOOR_W + 0.06, DOOR_H + 0.04, 0.06, 0.12), 4), M([0, HINGE.y - 0.012, REAR_Z + 0.003]));
        {
            const pos = doorway.getAttribute("position");
            const col = new Float32Array(pos.count * 3);
            const c = new THREE.Color();
            const deepCabin = new THREE.Color("#0c0916");
            const floor = this.accent.clone().multiplyScalar(0.75);
            for (let i = 0; i < pos.count; i++) {
                const k = clamp01((pos.getY(i) - HINGE.y) / DOOR_H);
                c.copy(floor).lerp(deepCabin, Math.pow(k, 0.45)).toArray(col, i * 3);
            }
            doorway.setAttribute("color", new THREE.BufferAttribute(col, 3));
        }
        const cabin = new THREE.Mesh(tracker.track(doorway), tracker.track(new THREE.MeshBasicMaterial({ vertexColors: true })));
        cabin.name = "ship-cabin";
        this.hull.add(cabin);

        // ── Canopy: a jewel-cut glass bubble, glints; the pilot inside ─────────────────────
        // A full ellipsoid: its lower half is buried in the (opaque, depth-writing) hull. Few
        // segments + flat shading = facets that each catch the studio differently.
        const canopy = new THREE.Mesh(tracker.track(new THREE.SphereGeometry(1, 14, 9)), glassMat);
        canopy.position.copy(CANOPY_C);
        canopy.scale.copy(CANOPY_R);
        canopy.renderOrder = 3;
        // Glints: two meridian streaks running front to back on the upper-left of the bubble (a sphere
        // segment whose pole is turned onto the z axis), additive so they read as reflections.
        const glintGeo = mergeBaked([
            bake(new THREE.SphereGeometry(1.012, 3, 16, 5.15, 0.17, 0.95, 1.3).rotateX(Math.PI / 2)),
            bake(new THREE.SphereGeometry(1.012, 2, 10, 5.42, 0.06, 1.2, 0.85).rotateX(Math.PI / 2)),
        ]);
        const glint = new THREE.Mesh(tracker.track(glintGeo), glintMat);
        glint.position.copy(canopy.position);
        glint.scale.copy(canopy.scale);
        glint.renderOrder = 4;
        this.pilot = new THREE.Mesh(
            tracker.track(new THREE.BoxGeometry(0.17, 0.17, 0.17)),
            tracker.track(new THREE.MeshStandardMaterial({ color: "#e63946", roughness: 0.38, emissive: "#3a0508", emissiveIntensity: 0.6 })),
        );
        this.pilot.position.set(0, 0.7, -0.45);
        this.pilot.visible = false;
        this.hull.add(canopy, glint, this.pilot);

        // ── Engines: glowing cores, ion rings and rims (one mesh), flames (one mesh), halos ─
        const nozzleParts: THREE.BufferGeometry[] = [];
        const flameParts: THREE.BufferGeometry[] = [];
        for (const sx of [-1, 1]) {
            nozzleParts.push(bake(new THREE.CircleGeometry(POD_R * 0.84, 28), M([sx * ENGINE_X, ENGINE_Y, ENGINE_Z - 0.04])));
            nozzleParts.push(bake(new THREE.TorusGeometry(POD_R * 0.98, 0.01, 6, 32), M([sx * ENGINE_X, ENGINE_Y, ENGINE_Z + 0.002])));
            // Ion ring: a thin glowing hoop floating just behind the bell.
            nozzleParts.push(bake(new THREE.TorusGeometry(POD_R * 1.15, 0.007, 6, 40), M([sx * ENGINE_X, ENGINE_Y, ENGINE_Z + 0.035])));
            // Outer plume and a brighter inner core; tip along +z (towards the viewer), unit length.
            for (const [r, len, hot] of [[0.092, 1, 0.75], [0.048, 0.62, 1.4]] as const) {
                const g = bake(new THREE.ConeGeometry(r, len, 16, 4, true).translate(0, len / 2, 0), M([sx * ENGINE_X, ENGINE_Y, 0], [Math.PI / 2, 0, 0]));
                flameParts.push(flameColors(g, len, hot));
            }
        }
        const nozzles = new THREE.Mesh(tracker.track(mergeBaked(nozzleParts)), this.engineMat);
        nozzles.name = "ship-nozzles";
        this.flames = new THREE.Mesh(tracker.track(mergeBaked(flameParts)), this.flameMat);
        this.flames.name = "ship-flames";
        this.flames.position.z = ENGINE_Z - 0.01;
        this.flames.renderOrder = 4;
        this.flames.visible = false;
        this.hull.add(nozzles, this.flames);
        for (const sx of [-1, 1]) {
            const h = new THREE.Sprite(this.engineHaloMat);
            h.position.set(sx * ENGINE_X, ENGINE_Y, ENGINE_Z + 0.05);
            h.scale.setScalar(0.55);
            h.raycast = noRaycast;
            h.renderOrder = 5;
            this.hull.add(h);
        }

        // ── Nav lights: red (port, -x) and green (starboard, +x) on the feather fins' tips,
        // white strobe on the dorsal blade ──────────────────────────────────────────────────
        const bulb = tracker.track(new THREE.SphereGeometry(0.03, 10, 8));
        const light = (mat: THREE.MeshBasicMaterial, haloMat: THREE.SpriteMaterial, at: THREE.Vector3, size: number) => {
            const b = new THREE.Mesh(bulb, mat);
            b.position.copy(at);
            const h = new THREE.Sprite(haloMat);
            h.position.copy(at);
            h.scale.setScalar(size);
            h.raycast = noRaycast;
            h.renderOrder = 5;
            this.hull.add(b, h);
        };
        const finTip = (sx: number) => new THREE.Vector3(0, 0.31, 1.09).applyMatrix4(tipFinMatrix(sx));
        light(this.navRed, this.haloRed, finTip(-1), 0.5);
        light(this.navGreen, this.haloGreen, finTip(1), 0.5);
        light(this.strobe, this.haloStrobe, new THREE.Vector3(0, 0.865, 0.99), 0.42);

        // ── Landing legs: one mesh hanging from LEG_TOP (it scales up into the hull to fold) ─
        const legParts: THREE.BufferGeometry[] = [];
        for (const [x, z, splay] of [[-ENGINE_X, 0.7, -0.18], [ENGINE_X, 0.7, 0.18], [0, -0.58, 0]] as const) {
            const footX = x + splay * 0.4;
            const strut = new THREE.Vector3(footX - x, -LEG_TOP + 0.04, 0);
            const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), strut.clone().normalize());
            const len = strut.length();
            legParts.push(bake(new THREE.CylinderGeometry(0.026, 0.034, len, 8, 1).translate(0, -len / 2, 0), new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1, 1, 1))));
            legParts.push(bake(new THREE.SphereGeometry(0.04, 8, 6), M([x, -0.02, z])));
            legParts.push(bake(new THREE.CylinderGeometry(0.075, 0.085, 0.025, 14, 1), M([footX, -LEG_TOP + 0.0125, z])));
        }
        this.legs = new THREE.Mesh(tracker.track(mergeBaked(legParts)), metalMat);
        this.legs.name = "ship-legs";
        this.legs.position.y = LEG_TOP;
        this.legs.castShadow = high;
        this.root.add(this.legs);

        // ── Rear hatch: pivots on its bottom edge; open = a ramp down to the boarding pad ───
        this.door.position.copy(HINGE);
        this.door.name = "ship-hatch";
        // Painted like the hull (deep accent, gold border, chevrons, hazard sill; its light strips
        // glow, so it reads as a door even facing away from the sun).
        const panelGeo = new THREE.ExtrudeGeometry(roundedRect(DOOR_W, DOOR_H, 0.05, 0.11), { depth: DOOR_T, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1, curveSegments: 6 });
        const doorPanel = new THREE.Mesh(tracker.track(mapUV(panelGeo, (x, y, _z, out) => uvDoor(x, y, out))), hullMat);
        doorPanel.castShadow = high;
        // Ramp lights on the inner face (it faces up when the door is open), grip lines between them.
        const inner: THREE.BufferGeometry[] = [];
        for (const x of [-0.15, 0.15]) inner.push(bake(new THREE.BoxGeometry(0.035, DOOR_H * 0.78, 0.006), M([x, DOOR_H * 0.45, -0.006])));
        const strips = new THREE.Mesh(tracker.track(mergeBaked(inner)), this.hatchLightMat);
        const grips: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 5; i++) grips.push(bake(new THREE.BoxGeometry(0.2, 0.018, 0.006), M([0, 0.08 + i * 0.07, -0.006])));
        // Outside: a dark window band carrying a light bar.
        grips.push(bake(new THREE.BoxGeometry(DOOR_W * 0.62, 0.07, 0.008), M([0, DOOR_H * 0.74, DOOR_T + 0.008])));
        const darkDoor = new THREE.Mesh(tracker.track(mergeBaked(grips)), darkMat);
        // Lit doorway frame on the bulkhead (jambs + lintel): a glowing outline around the closed
        // hatch, the lit entrance once it opens.
        const frameParts: THREE.BufferGeometry[] = [];
        const jambH = DOOR_H - 0.1;
        for (const sx of [-1, 1]) frameParts.push(bake(new THREE.BoxGeometry(0.014, jambH, 0.006), M([sx * (DOOR_W / 2 + 0.016), HINGE.y + 0.02 + jambH / 2, REAR_Z + 0.006])));
        frameParts.push(bake(new THREE.BoxGeometry(DOOR_W - 0.2, 0.014, 0.006), M([0, HINGE.y + DOOR_H + 0.016, REAR_Z + 0.006])));
        const doorFrame = new THREE.Mesh(tracker.track(mergeBaked(frameParts)), this.hatchLightMat);
        doorFrame.name = "ship-doorframe";
        this.hull.add(doorFrame);
        const outer = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(DOOR_W * 0.5, 0.022, 0.006)), lightMat);
        outer.position.set(0, DOOR_H * 0.74, DOOR_T + 0.013);
        this.door.add(doorPanel, strips, darkDoor, outer);
        this.hull.add(this.door);

        this.root.add(this.hull);
        this.update({ cubeIn: 0, cubeScale: 1, cubeVisible: true, door: 0, glow: 0 }, 0, false);
    }

    /** Apply the boarding visuals (shipState.shipVisuals) and idle animation. */
    update(v: ShipVisuals, t: number, animate: boolean): void {
        this.door.rotation.x = (1 - v.door) * DOOR_OPEN;
        this.pilot.visible = !v.cubeVisible;
        const pulse = animate ? 0.5 + 0.5 * Math.sin(t * 9) : 0.6;

        // Engines: cores and ion rings warm up with the glow, flames grow with glow and thrust.
        this.engineMat.color.copy(this.engineCold).lerp(this.engineHot, Math.max(v.glow, this.thrust) * (0.85 + 0.15 * pulse));
        this.engineHaloMat.opacity = Math.min(1, v.glow * (0.55 + 0.1 * pulse) + 0.35 * this.thrust);
        this.flameMat.opacity = Math.min(1, 0.75 * v.glow + 0.25 * this.thrust);
        const len = Math.max(v.glow, this.thrust) * (0.32 + 0.9 * this.thrust + (animate ? 0.06 * Math.sin(t * 31) + 0.04 * Math.sin(t * 17) : 0.05));
        this.flames.visible = v.glow > 0.02 || this.thrust > 0.02;
        this.flames.scale.set(1, 1, Math.max(0.001, len));

        // Light strips: a slow breath at rest, brighter once the engines are on.
        const breath = animate ? 0.12 * Math.sin(t * 1.7) : 0;
        const strip = 0.85 + breath + 0.55 * Math.max(v.glow, this.thrust);
        for (let i = 0; i < this.hullMats.length; i++) this.hullMats[i].emissiveIntensity = strip * this.hullGains[i];

        // Hatch ramp lights: bright while open, dim once closed.
        this.hatchLightMat.color.copy(this.accent).multiplyScalar(1.6 - v.door);

        // Nav lights: red and green flash in turn (1.6 s cycle), the strobe double-flashes.
        // Reduced motion: all steady.
        let r = 1;
        let g = 1;
        let w = 0.7;
        if (animate) {
            const ph = (t / 1.6) % 1;
            r = ph < 0.12 ? 1 : 0.18;
            g = ph >= 0.5 && ph < 0.62 ? 1 : 0.18;
            w = (ph > 0.25 && ph < 0.29) || (ph > 0.34 && ph < 0.38) ? 1 : 0;
        }
        this.navRed.color.copy(this.red).multiplyScalar(0.5 + 1.5 * r);
        this.navGreen.color.copy(this.green).multiplyScalar(0.5 + 1.5 * g);
        this.strobe.color.copy(this.white).multiplyScalar(0.35 + 1.65 * w);
        this.haloRed.opacity = 0.2 + 0.8 * r;
        this.haloGreen.opacity = 0.2 + 0.8 * g;
        this.haloStrobe.opacity = 0.95 * w;

        // Gentle hover once the engines are on (stays inside the collider).
        this.hull.position.y = animate ? v.glow * 0.025 * (1 + Math.sin(t * 2.2)) : 0;
    }

    /** Take-off / landing: lift the whole ship `lift` u along the face normal (0 = parked). */
    setLift(lift: number): void {
        this.root.position.copy(this.basePos).addScaledVector(this.normal, lift);
        this.setLegs(1 - Math.min(1, Math.max(0, lift / 0.6)));
    }

    /**
     * Copy of the hull for the space voyage (door closed, pilot aboard, no legs), centred on its
     * origin, nose to -z. Shares geometries, textures and the animated materials with this view (the
     * nav lights, light strips and nozzle glow keep animating through them): never dispose them
     * separately. The lit materials are swapped for variants made once per view (tracked here)
     * without the studio environment, so the ship reflects the voyage's own sky (scene.environment).
     */
    createModel(): { group: THREE.Group; setThrust(k: number): void } {
        const hull = this.hull.clone(true);
        hull.position.set(0, -BODY_Y, 0);
        const variants = this.voyageVariants();
        let flames: THREE.Mesh | null = null;
        hull.traverse((o) => {
            o.castShadow = o.receiveShadow = false;
            const sp = o as THREE.Sprite;
            if (sp.isSprite) {
                const sw = variants.get(sp.material);
                if (sw) sp.material = sw as THREE.SpriteMaterial;
                return;
            }
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            if (m.material === this.flameMat) flames = m;
            if (m.geometry === this.pilot.geometry) m.visible = true;
            const swap = variants.get(m.material as THREE.Material);
            if (swap) m.material = swap;
        });
        // The hatch is a child group of the hull: close it on the copy. In flight the rear bulkhead
        // carries the main engine instead (the hatch, its lit frame and the cabin are hidden behind it).
        const door = hull.getObjectByName(this.door.name);
        if (door) {
            door.rotation.x = 0;
            door.visible = false;
        }
        for (const name of ["ship-doorframe", "ship-cabin"]) {
            const o = hull.getObjectByName(name);
            if (o) o.visible = false;
        }
        hull.add(this.voyageEngineParts().clone(true));
        const group = new THREE.Group();
        group.name = "voyage-ship";
        group.add(hull);
        return {
            group,
            setThrust: (k: number) => {
                const f = flames as THREE.Mesh | null;
                if (!f) return;
                // Short plumes: the chase camera looks along them, so every unit of length becomes a
                // long spike on screen that hides the hull.
                const len = 0.14 + 0.2 * Math.max(0, Math.min(1, k));
                f.visible = true;
                f.scale.set(1, 1, len);
            },
        };
    }

    /**
     * Voyage variants of the lit materials and the flames (made on the first launch, reused after).
     * The chase camera sees the ship from behind with the sector sun ahead, so its visible faces are
     * backlit: the painted hull gets a fill term (its own albedo, as emission) so the livery reads in
     * any sky. It wears the same LIVERY as on the cube (the pale pearl remapped to a deep midnight
     * indigo keeping the painted shading, seams and grime; royal violet accents; gold; teal light
     * lines), with no iridescence or clearcoat, a rougher finish, faint sky reflections and sun glare
     * (a white fresnel sheen washed the colours out), a thin teal fresnel and a rim in the sector's
     * key light colour instead, and light strips at a gain that stays coloured under the bloom. The
     * flames are tinted cyan-violet, short and faint: a white-hot plume in the bloom swallowed the hull.
     */
    private voyageVariants(): Map<THREE.Material, THREE.Material> {
        if (this.voyageMats) return this.voyageMats;
        const map = new Map<THREE.Material, THREE.Material>();
        const chrome = (this.hull.getObjectByName("ship-metal") as THREE.Mesh | undefined)?.material;
        this.hull.traverse((o) => {
            const m = (o as THREE.Mesh).material as THREE.Material | undefined;
            if (!m || map.has(m) || !(m instanceof THREE.MeshStandardMaterial) || !m.envMap) return;
            const c = this.tracker.track(m.clone());
            c.envMap = null;
            // The sky is dimmer than the studio: metals lean on it more; the painted pearl keeps
            // its own colour rather than turning into the nebula's.
            const painted = this.hullMats.includes(m);
            c.envMapIntensity = m.envMapIntensity * (painted ? 0.38 : 1.4);
            map.set(m, c);
            if (painted) {
                if (c instanceof THREE.MeshPhysicalMaterial) {
                    c.iridescence = 0;
                    c.clearcoat = 0;
                    c.specularIntensity = 0.5;
                }
                // Light strips: recoloured teal in the shader (FLIGHT_GLOW), so the map is taken as is.
                c.emissive.setRGB(1, 1, 1);
                c.onBeforeCompile = (shader) => {
                    shader.fragmentShader = shader.fragmentShader
                        .replace("#include <map_fragment>", `#include <map_fragment>\n${LIVERY}`)
                        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = max(roughnessFactor, 0.55);")
                        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${LIGHT_LINES}\n${FLIGHT_GLOW}`)
                        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${FLIGHT_SHEEN}`);
                };
                c.customProgramCacheKey = () => "ship-voyage-hull";
                this.hullMats.push(c);
                this.hullGains.push(0.85);
            } else if (m === chrome) {
                // Chrome: a darker gunmetal, so it does not mirror the sky into white highlights.
                c.color.multiplyScalar(0.6);
            }
        });
        // Cyan-violet exhaust (the flames' white-hot core times a tint, at a fixed, soft opacity): a
        // bright plume blooms into white cones that hide the hull from behind.
        const flame = this.tracker.track(this.flameMat.clone());
        flame.color.setRGB(0.22, 0.42, 1);
        flame.opacity = 0.32;
        map.set(this.flameMat, flame);
        // The pods' halo sprites: a faint, fixed violet-blue (the voyage adds its own engine glows;
        // at the cube's take-off strength they stacked into white discs over the nozzles).
        const halo = this.tracker.track(this.engineHaloMat.clone());
        halo.color.set("#6f78ff");
        halo.opacity = 0.2;
        map.set(this.engineHaloMat, halo);
        this.voyageMats = map;
        return map;
    }

    /**
     * The voyage-only engine parts (prop-local, made once; copies share their geometry and materials):
     * a main engine on the rear bulkhead (a dark engine plate over the hatch, a flared metal bell with
     * a gold lip, nozzle rings and fins, a hot core) and hot cores with gold lips in the pods' nozzles.
     * The hot cores glow cyan-white at the centre through cyan to violet at the rim.
     */
    private voyageEngineParts(): THREE.Group {
        if (this.voyageEngine) return this.voyageEngine;
        const T = this.tracker;
        const variants = this.voyageVariants();
        const matOf = (name: string): THREE.Material => {
            const m = (this.hull.getObjectByName(name) as THREE.Mesh).material as THREE.Material;
            return variants.get(m) ?? m;
        };
        const g = new THREE.Group();
        g.name = "ship-voyage-engines";
        // Main engine, centred on the rear section of the fuselage.
        fuselage(REAR_Z, tmpSection);
        const cy = tmpSection.cy - 0.02;
        const R0 = 0.16;
        const R1 = 0.2;
        const LEN = 0.15;
        const bell: SectionFn = (z, o) => {
            const k = clamp01((z - REAR_Z) / LEN);
            o.cx = 0;
            o.cy = cy;
            o.rx = o.ry = R0 + (R1 - R0) * k * k;
            o.n = 2;
        };
        const dark: THREE.BufferGeometry[] = [bake(cap(fuselage, REAR_Z + 0.004, 48, 0.012))];
        const metal: THREE.BufferGeometry[] = [bake(loft(bell, REAR_Z, REAR_Z + LEN, 6, 32))];
        const trim: THREE.BufferGeometry[] = [bake(new THREE.TorusGeometry(R1, 0.02, 8, 40), M([0, cy, REAR_Z + LEN]))];
        // Nozzle rings inside the bell, and dark fins around it (a sculpted engine section).
        for (const [z, r] of [
            [0.05, R0 * 0.97],
            [0.1, R0 * 1.08],
        ] as const)
            dark.push(bake(new THREE.TorusGeometry(r, 0.01, 6, 32), M([0, cy, REAR_Z + z])));
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU + Math.PI / 6;
            dark.push(bake(new THREE.BoxGeometry(0.018, 0.05, LEN * 0.9), M([Math.cos(a) * (R0 + 0.03), cy + Math.sin(a) * (R0 + 0.03), REAR_Z + LEN * 0.45], [0, 0, a + Math.PI / 2])));
        }
        // Pods: a gold lip on each nozzle bell.
        for (const sx of [-1, 1]) trim.push(bake(new THREE.TorusGeometry(POD_R, 0.014, 6, 32), M([sx * ENGINE_X, ENGINE_Y, ENGINE_Z + 0.004])));
        const add = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string) => {
            const mesh = new THREE.Mesh(T.track(mergeBaked(parts)), mat);
            mesh.name = name;
            g.add(mesh);
        };
        add(dark, matOf("ship-dark"), "ship-voyage-dark");
        add(metal, matOf("ship-metal"), "ship-voyage-bell");
        add(trim, matOf("ship-trim"), "ship-voyage-trim");
        // Hot cores (vertex colours, HDR): the main engine's and one inside each pod's bell.
        const cores = [hotCore(R0 * 0.95, M([0, cy, REAR_Z + 0.03]))];
        for (const sx of [-1, 1]) cores.push(hotCore(POD_R * 0.86, M([sx * ENGINE_X, ENGINE_Y, ENGINE_Z - 0.025])));
        const coreMesh = new THREE.Mesh(T.track(mergeBaked(cores)), T.track(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
        coreMesh.name = "ship-voyage-cores";
        g.add(coreMesh);
        this.voyageEngine = g;
        return g;
    }

    /** Landing legs: 1 = down (parked), 0 = folded (flying). */
    setLegs(k: number): void {
        const s = Math.max(0.001, Math.min(1, k));
        this.legs.scale.set(1, s, 1);
        this.legs.visible = k > 0.01;
    }
}

/** The livery's royal violet (accents, intake lips) and teal (light lines), linear. */
const ROYAL = new THREE.Color(0.075, 0.03, 0.46);
const TEAL = new THREE.Color(0.04, 0.72, 0.6);

/**
 * The livery (GLSL, after three's map_fragment; linear colours), on the cube and in the voyage: the
 * pale pearl (bright, unsaturated) becomes a midnight indigo keeping its painted shading; the deep
 * accent (saturated, blue over green) a royal violet; everything else (gold, dark paint) is kept.
 */
const LIVERY = /* glsl */ `
{
    vec3 lc = diffuseColor.rgb;
    float lMax = max(lc.r, max(lc.g, lc.b));
    float lSat = (lMax - min(lc.r, min(lc.g, lc.b))) / max(lMax, 1e-4);
    // Pale: the pearl (and the pale lights' paint) -> midnight indigo, with its shading. Its tinted
    // pearlescent sweep reaches a saturation of about 0.25 in linear terms; the accent paints are
    // above 0.6.
    float lPearl = (1.0 - smoothstep(0.32, 0.45, lSat)) * smoothstep(0.1, 0.35, lMax);
    // Saturated with blue over green: the deep accent swooshes (orchid on the game face) -> a royal
    // violet of a fixed hue (a plain gain on orchid turned it pink, the nebula's own colour).
    float lViolet = smoothstep(0.5, 0.65, lSat) * step(lc.g, lc.b) * (1.0 - lPearl);
    vec3 lInk = vec3(0.022, 0.032, 0.12) * (lMax / 0.88);
    vec3 lRoyal = vec3(0.075, 0.03, 0.46) * clamp(lMax / 0.09, 0.6, 1.5);
    diffuseColor.rgb = mix(mix(lc, lInk, lPearl), lRoyal, lViolet);
}
`;

/**
 * Light lines (GLSL, after emissivemap_fragment), on the cube and in the voyage: every cool or accent
 * light becomes teal (the livery's third colour, nothing like the pink nebulae), warm portholes stay
 * warm.
 */
const LIGHT_LINES = /* glsl */ `
{
    vec3 g = totalEmissiveRadiance;
    float gMax = max(g.r, max(g.g, g.b));
    float warm = smoothstep(1.1, 1.4, g.r / max(g.b, 1e-4));
    totalEmissiveRadiance = mix(vec3(0.04, 0.72, 0.6) * gMax, g, warm);
}
`;

/**
 * Voyage only (GLSL, after LIGHT_LINES): the hull's fill light (its own albedo; the chase camera sees
 * it backlit), a thin teal fresnel (a white sheen blew out under the bloom), and a rim in the colour
 * of the sector's key light on the edges facing it, so the outline reads against any sky.
 */
const FLIGHT_GLOW = /* glsl */ `
{
    float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += diffuseColor.rgb * 0.24;
    totalEmissiveRadiance += vec3(0.02, 0.13, 0.16) * fres;
    #if NUM_DIR_LIGHTS > 0
    totalEmissiveRadiance += directionalLights[0].color * (0.05 * fres * smoothstep(-0.1, 0.6, dot(normal, directionalLights[0].direction)));
    #endif
}
`;

/**
 * Reflections (GLSL, after lights_fragment_end): kept faint. The chase camera sees the hull at a
 * grazing angle with the sun ahead, so it catches both the bright nebula (sky reflection) and the sun's
 * forward glare: at full strength they washed the dark livery out to a pale lilac in bright sectors.
 */
const FLIGHT_SHEEN = /* glsl */ `
reflectedLight.indirectSpecular *= 0.14;
reflectedLight.directSpecular *= 0.4;
`;

/** A flat disc of radius r facing +z, glowing cyan-white at the centre through cyan to violet at the rim. */
function hotCore(r: number, m: THREE.Matrix4): THREE.BufferGeometry {
    const centre = new THREE.Vector3(0, 0, 0).applyMatrix4(m);
    const g = bake(new THREE.RingGeometry(r * 0.02, r, 32, 5), m);
    const pos = g.getAttribute("position");
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    // Under the bloom threshold at the rim, just over it at the centre: coloured, never a white blob.
    const hot = new THREE.Color(0.1, 0.55, 0.95);
    const cyan = new THREE.Color(0.02, 0.42, 0.85);
    const violet = new THREE.Color(0.32, 0.05, 0.75);
    for (let i = 0; i < pos.count; i++) {
        const k = clamp01(Math.hypot(pos.getX(i) - centre.x, pos.getY(i) - centre.y) / r);
        if (k < 0.45) c.copy(hot).lerp(cyan, k / 0.45);
        else c.copy(cyan).lerp(violet, (k - 0.45) / 0.55);
        c.toArray(col, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
}

/** Flame vertex colours: white-hot at the nozzle (z = 0), cyan, fading to nothing at the tip. */
function flameColors(g: THREE.BufferGeometry, len: number, hot: number): THREE.BufferGeometry {
    const pos = g.getAttribute("position");
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const cyan = new THREE.Color("#3fd8ff");
    const core = new THREE.Color("#e8fdff");
    for (let i = 0; i < pos.count; i++) {
        const k = clamp01(pos.getZ(i) / len);
        c.copy(core).lerp(cyan, Math.min(1, k * 2.2)).multiplyScalar(hot * Math.pow(1 - k, 1.6));
        c.toArray(col, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
}
