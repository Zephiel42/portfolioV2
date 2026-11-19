// Themed props: every box / pyramid collider of the layout is dressed as a low-poly object
// (a school, office towers, a construction site, a server rack, a house...).
// Visuals stay inside the collider volume (flat tops stay flat, pyramids keep their exact slope),
// apart from a few thin "ghost" details placed high (antennas, a flag, the crane jib).
//
// All primitives of a face are merged into two meshes: "solid" (lit, vertex colours) and
// "glow" (unlit, vertex colours, per-vertex flicker phase). The crane jib is a separate group (it swings).
// Prop-local frame: origin at the base centre, x = U, y = n (up), z = -V (towards the viewer).

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FACE_FRAMES, FACE_IDS, FACE_META, type FaceId } from "../layout/faceFrames";
import type { PropKind, ShapeLayout } from "../layout/worldLayout";
import { H } from "../physics/constants";
import type { ResourceTracker } from "./ResourceTracker";

type V3 = readonly [number, number, number];

interface PartOpts {
    glow?: boolean;
    /** Flicker phase in [0, 1); negative = steady glow. */
    phase?: number;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Unit square pyramid (base side 1 on y = 0, apex at y = 1), non-indexed with flat normals. */
function unitPyramid(): THREE.BufferGeometry {
    const a = [0, 1, 0];
    const c = [
        [-0.5, 0, 0.5],
        [0.5, 0, 0.5],
        [0.5, 0, -0.5],
        [-0.5, 0, -0.5],
    ];
    const pos: number[] = [];
    for (let i = 0; i < 4; i++) pos.push(...c[i], ...c[(i + 1) % 4], ...a);
    pos.push(...c[0], ...c[2], ...c[1], ...c[0], ...c[3], ...c[2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
    g.computeVertexNormals();
    return g;
}

/** Collects primitives for one face (already transformed to cube-local space). */
class PartBuilder {
    readonly solid: THREE.BufferGeometry[] = [];
    readonly glow: THREE.BufferGeometry[] = [];
    /** Prop-local -> cube-local. */
    frame = new THREE.Matrix4();

    private push(geo: THREE.BufferGeometry, local: THREE.Matrix4, color: string, o: PartOpts = {}): void {
        const g = geo.index ? geo.toNonIndexed() : geo;
        if (g !== geo) geo.dispose();
        g.applyMatrix4(tmpM.multiplyMatrices(this.frame, local));
        const n = g.getAttribute("position").count;
        const c = new THREE.Color(color);
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
        if (o.glow) {
            g.setAttribute("phase", new THREE.BufferAttribute(new Float32Array(n).fill(o.phase ?? -1), 1));
            this.glow.push(g);
        } else {
            this.solid.push(g);
        }
    }

    /** Axis-aligned box by centre and size. */
    box(c: V3, s: V3, color: string, o?: PartOpts): void {
        this.push(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4().compose(tmpP.set(...c), tmpQ.identity(), tmpS.set(...s)), color, o);
    }

    /** Box spanning y0..y1 with footprint (sx, sz) centred at (x, z). */
    slab(x: number, z: number, y0: number, y1: number, sx: number, sz: number, color: string, o?: PartOpts): void {
        this.box([x, (y0 + y1) / 2, z], [sx, y1 - y0, sz], color, o);
    }

    /** Vertical cylinder (or cone frustum) from y0 to y1. */
    cyl(x: number, z: number, y0: number, y1: number, r: number, color: string, o?: PartOpts & { rTop?: number; seg?: number }): void {
        const g = new THREE.CylinderGeometry(o?.rTop ?? r, r, 1, o?.seg ?? 14);
        this.push(g, new THREE.Matrix4().compose(tmpP.set(x, (y0 + y1) / 2, z), tmpQ.identity(), tmpS.set(1, y1 - y0, 1)), color, o);
    }

    sphere(c: V3, r: number, color: string, o?: PartOpts): void {
        this.push(new THREE.SphereGeometry(r, 12, 8), new THREE.Matrix4().makeTranslation(c[0], c[1], c[2]), color, o);
    }

    /** Square pyramid: base side w at y0, height h. `s` scales around the apex axis (overlays). */
    pyramid(x: number, z: number, y0: number, w: number, h: number, color: string, o?: PartOpts): void {
        this.push(unitPyramid(), new THREE.Matrix4().compose(tmpP.set(x, y0, z), tmpQ.identity(), tmpS.set(w, h, w)), color, o);
    }

    /** Any geometry with an explicit prop-local matrix. */
    custom(geo: THREE.BufferGeometry, local: THREE.Matrix4, color: string, o?: PartOpts): void {
        this.push(geo, local, color, o);
    }

    /** Thin square beam from a to b. */
    beam(a: V3, b: V3, t: number, color: string, o?: PartOpts): void {
        const va = new THREE.Vector3(...a);
        const vb = new THREE.Vector3(...b);
        const dir = vb.clone().sub(va);
        const len = dir.length();
        if (len < 1e-6) return;
        const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
        const m = new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(t, len, t));
        this.push(new THREE.BoxGeometry(1, 1, 1), m, color, o);
    }
}

/** Build matrix: prop-local (x = U, y = n, z = -V) -> cube-local, base centre on the face plane. */
export function propFrame(s: { face: FaceId; u: number; v: number }, out: THREE.Matrix4): THREE.Matrix4 {
    const { n, U, V } = FACE_FRAMES[s.face];
    return out.set(
        U.x, n.x, -V.x, n.x * H + U.x * s.u + V.x * s.v,
        U.y, n.y, -V.y, n.y * H + U.y * s.u + V.y * s.v,
        U.z, n.z, -V.z, n.z * H + U.z * s.u + V.z * s.v,
        0, 0, 0, 1,
    );
}

/** Pseudo random from an integer seed (deterministic decoration). */
const hash = (i: number) => {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};

interface Dims {
    w: number;
    h: number;
    d: number;
}

type PropBuilderFn = (b: PartBuilder, s: Dims, accent: string, seed: number) => void;

// ---------------------------------------------------------------------------------------------
// Prop catalogue

const PROPS: Record<PropKind, PropBuilderFn> = {
    plain: () => {
        /* handled by buildPlain */
    },

    // ── Education ────────────────────────────────────────────────────────────────────────
    school(b, { w, h, d }) {
        const stone = "#cfc7b4";
        const dark = "#8e8676";
        b.slab(0, 0, 0, 0.14, w, d, dark); // plinth
        b.slab(0, 0.04, 0.14, h * 0.86, w * 0.94, d * 0.9, stone); // hall
        b.slab(0, 0, 0.14, 0.24, w, d, "#b9b19e"); // steps
        // Columns along the front.
        const cols = 6;
        for (let i = 0; i < cols; i++) {
            const x = -w * 0.42 + (i * w * 0.84) / (cols - 1);
            b.cyl(x, d * 0.47, 0.24, h * 0.86, 0.075, "#efe9db");
        }
        // Entablature + flat roof (the collider top).
        b.slab(0, 0, h * 0.86, h * 0.95, w, d, "#ddd6c6");
        b.slab(0, 0, h * 0.95, h, w * 0.96, d * 0.96, "#a9a08c");
        // Frieze line and a warm glowing door / windows.
        b.slab(0, d * 0.5, h * 0.88, h * 0.91, w * 0.98, 0.02, "#ffd700", { glow: true, phase: -1 });
        b.slab(0, d * 0.455, 0.24, 0.72, 0.36, 0.02, "#ffcf7a", { glow: true, phase: -1 });
        for (const x of [-w * 0.3, -w * 0.15, w * 0.15, w * 0.3]) {
            b.slab(x, d * 0.455, 0.5, 0.82, 0.16, 0.02, "#ffd98a", { glow: true, phase: hash(x * 10) });
        }
    },

    mountain(b, { w, h }) {
        b.pyramid(0, 0, 0, w, h, "#5b6687");
        // Snow cap: the top 38% of the same pyramid, slightly proud of the surface.
        const k = 0.38;
        b.pyramid(0, 0, h * (1 - k) - 0.004, w * k + 0.012, h * k + 0.012, "#eef3ff");
        // Flag on the summit (ghost, small).
        b.beam([0, h, 0], [0, h + 0.55, 0], 0.025, "#d8dce8");
        b.box([0.14, h + 0.46, 0], [0.26, 0.16, 0.012], "#ffd700", { glow: true, phase: -1 });
    },

    books(b, { w, h, d }, _a, seed) {
        bookPile(b, w, h, d, seed);
    },

    // ── Experience ───────────────────────────────────────────────────────────────────────
    tower(b, { w, h, d }) {
        b.slab(0, 0, 0, h, w * 0.96, d * 0.96, "#25345c");
        b.slab(0, 0, h - 0.06, h, w, d, "#3c4f80"); // roof rim
        b.slab(0, 0, 0, 0.12, w, d, "#1b2440"); // base
        // Window grid on the 4 sides.
        const rows = Math.floor((h - 0.35) / 0.24);
        for (let r = 0; r < rows; r++) {
            const y = 0.3 + r * 0.24;
            for (let c = -1; c <= 1; c++) {
                const lit = hash(r * 7 + c * 3) > 0.3;
                const col = lit ? "#9fd3ff" : "#3a5a8c";
                const o = lit ? { glow: true, phase: hash(r + c * 11) > 0.85 ? hash(r * c) : -1 } : undefined;
                b.box([c * w * 0.28, y, d * 0.485], [w * 0.18, 0.13, 0.012], col, o);
                b.box([c * w * 0.28, y, -d * 0.485], [w * 0.18, 0.13, 0.012], col, o);
                b.box([w * 0.485, y, c * d * 0.28], [0.012, 0.13, d * 0.18], col, o);
                b.box([-w * 0.485, y, c * d * 0.28], [0.012, 0.13, d * 0.18], col, o);
            }
        }
        // Antenna with a blinking light (ghost).
        b.beam([w * 0.2, h, -d * 0.2], [w * 0.2, h + 0.5, -d * 0.2], 0.03, "#c8d2e8");
        b.sphere([w * 0.2, h + 0.52, -d * 0.2], 0.045, "#ff3b3b", { glow: true, phase: 0.1 });
    },

    glassPyramid(b, { w, h }) {
        b.pyramid(0, 0, 0, w, h, "#3f7fae");
        // Mullions: the 4 edges and horizontal rings, glowing.
        const c: V3[] = [
            [-w / 2, 0, w / 2],
            [w / 2, 0, w / 2],
            [w / 2, 0, -w / 2],
            [-w / 2, 0, -w / 2],
        ];
        for (const p of c) b.beam(p, [0, h, 0], 0.03, "#bfe9ff", { glow: true, phase: -1 });
        for (const f of [0.33, 0.66]) {
            const s = (w / 2) * (1 - f) + 0.01;
            const y = h * f;
            const ring: V3[] = [
                [-s, y, s],
                [s, y, s],
                [s, y, -s],
                [-s, y, -s],
            ];
            for (let i = 0; i < 4; i++) b.beam(ring[i], ring[(i + 1) % 4], 0.022, "#9fd8f5", { glow: true, phase: -1 });
        }
        b.slab(0, 0, 0, 0.04, w + 0.06, w + 0.06, "#2b3550");
    },

    waterTower(b, { w, h, d }) {
        const legTop = h * 0.55;
        const s = w * 0.4;
        for (const [x, z] of [[-s, -s], [s, -s], [s, s], [-s, s]]) b.beam([x, 0, z], [x * 0.85, legTop, z * 0.85], 0.05, "#9aa7b8");
        // Cross bracing.
        b.beam([-s, 0.05, s], [s * 0.85, legTop * 0.9, s * 0.85], 0.025, "#7b8798");
        b.beam([s, 0.05, s], [-s * 0.85, legTop * 0.9, s * 0.85], 0.025, "#7b8798");
        b.beam([-s, 0.05, -s], [-s * 0.85, legTop * 0.9, s * 0.85], 0.025, "#7b8798");
        b.beam([s, 0.05, -s], [s * 0.85, legTop * 0.9, s * 0.85], 0.025, "#7b8798");
        // Tank, glowing water band and a flat lid (the collider top).
        b.cyl(0, 0, legTop, h - 0.06, Math.min(w, d) * 0.48, "#2ec4b6");
        b.cyl(0, 0, legTop + (h - legTop) * 0.45, legTop + (h - legTop) * 0.55, Math.min(w, d) * 0.485, "#a6fff6", { glow: true, phase: -1 });
        b.cyl(0, 0, h - 0.06, h, Math.min(w, d) * 0.5, "#e8f6ff");
    },

    // ── Projects: construction site ──────────────────────────────────────────────────────
    construction(b, { w, h, d }) {
        const concrete = "#9a9da6";
        const floors = 3;
        const fh = h / floors;
        for (let i = 0; i <= floors; i++) {
            const y = i === floors ? h - 0.08 : i * fh;
            const done = i < floors; // the roof slab is only half poured
            b.slab(done ? 0 : -w * 0.25, 0, y, y + 0.08, done ? w : w * 0.5, d, concrete);
        }
        // Columns.
        for (const x of [-w / 2 + 0.06, 0, w / 2 - 0.06]) for (const z of [-d / 2 + 0.06, d / 2 - 0.06]) b.slab(x, z, 0, h - 0.08, 0.1, 0.1, "#b4b7bf");
        // Brick wall on the back half of the ground floor.
        b.slab(0, -d * 0.44, 0.08, fh, w * 0.96, 0.08, "#b5654a");
        // Scaffolding on the front.
        const sc = "#e9b949";
        const z = d / 2 - 0.02;
        for (const x of [-w / 2 + 0.03, -w / 6, w / 6, w / 2 - 0.03]) b.beam([x, 0, z], [x, h - 0.02, z], 0.03, sc);
        for (let i = 1; i <= floors; i++) b.beam([-w / 2 + 0.03, i * fh - 0.04, z], [w / 2 - 0.03, i * fh - 0.04, z], 0.03, sc);
        for (let i = 0; i < floors; i++) b.beam([-w / 2 + 0.03, i * fh + 0.05, z], [w / 2 - 0.03, (i + 1) * fh - 0.08, z], 0.022, sc);
        // Warning light on the roof.
        b.sphere([w * 0.4, h - 0.02, d * 0.35], 0.05, "#ff9f1c", { glow: true, phase: 0.5 });
    },

    crane(b, { w, h }) {
        const y = "#f2b705";
        const s = w / 2 - 0.03;
        b.slab(0, 0, 0, 0.18, w, w, "#6d717c"); // concrete base
        for (const [x, z] of [[-s, -s], [s, -s], [s, s], [-s, s]]) b.beam([x, 0.18, z], [x, h, z], 0.035, y);
        for (let k = 0.18; k < h - 0.1; k += 0.28) {
            b.beam([-s, k, s], [s, k, s], 0.022, y);
            b.beam([-s, k, -s], [s, k, -s], 0.022, y);
            b.beam([s, k, -s], [s, k, s], 0.022, y);
            b.beam([-s, k, -s], [-s, k, s], 0.022, y);
            b.beam([-s, k, s], [s, k + 0.28, s], 0.016, y);
            b.beam([s, k, -s], [s, k + 0.28, s], 0.016, y);
        }
        b.slab(0, 0, h - 0.06, h, w, w, "#d99a00");
    },

    crates(b, { w, h, d }) {
        const wood = "#a8743f";
        const plank = "#7a4f26";
        b.slab(0, 0, 0, h, w, d, wood);
        // Edge planks.
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.slab((x * w) / 2 - x * 0.03, (z * d) / 2 - z * 0.03, 0, h, 0.065, 0.065, plank);
        b.beam([-w / 2 + 0.04, 0.05, d / 2 + 0.002], [w / 2 - 0.04, h - 0.05, d / 2 + 0.002], 0.05, plank);
        b.slab(0, d / 2 + 0.004, h * 0.45, h * 0.55, w * 0.5, 0.01, "#1b1b1b");
    },

    cone(b, { w, h }) {
        b.slab(0, 0, 0, 0.03, w, w, "#1d1d22");
        b.pyramid(0, 0, 0.03, w * 0.94, h - 0.03, "#ff7a1a");
        // White reflective band: a slice of the same pyramid, slightly proud.
        const f0 = 0.38;
        const hh = h - 0.03;
        b.pyramid(0, 0, 0.03 + hh * f0 - 0.002, w * 0.94 * (1 - f0) + 0.01, hh * (1 - f0) * 0.32, "#f4f4f4", { glow: true, phase: -1 });
    },

    gravel(b, { w, h }, _a, seed) {
        b.pyramid(0, 0, 0, w, h, "#c2a272");
        for (let i = 0; i < 9; i++) {
            const a = hash(seed + i) * Math.PI * 2;
            const r = (0.2 + hash(seed * 3 + i) * 0.25) * w;
            const x = Math.cos(a) * r * 0.9;
            const z = Math.sin(a) * r * 0.9;
            const yy = h * (1 - Math.max(Math.abs(x), Math.abs(z)) / (w / 2)) - 0.02;
            if (yy > 0) b.box([x, yy, z], [0.08, 0.06, 0.08], "#8d7a5c");
        }
        // A shovel planted in the pile (ghost).
        b.beam([w * 0.08, h * 0.55, 0], [w * 0.12, h + 0.45, 0.05], 0.025, "#8a5a2b");
        b.box([w * 0.08, h * 0.55, 0], [0.12, 0.16, 0.02], "#9aa4b5");
    },

    // ── Skills ───────────────────────────────────────────────────────────────────────────
    serverRack(b, { w, h, d }, _a, seed) {
        b.slab(0, 0, 0, h, w, d, "#15161d");
        b.slab(0, 0, h - 0.05, h, w * 1.0, d * 1.0, "#2b2e3a");
        const units = Math.floor((h - 0.2) / 0.16);
        for (let i = 0; i < units; i++) {
            const y = 0.12 + i * 0.16;
            b.box([0, y + 0.06, d / 2 + 0.002], [w * 0.86, 0.12, 0.012], "#262a36");
            for (let k = 0; k < 4; k++) {
                const c = hash(seed + i * 5 + k) > 0.5 ? "#39ff88" : "#4cc9f0";
                b.box([-w * 0.34 + k * 0.07, y + 0.06, d / 2 + 0.01], [0.035, 0.035, 0.012], c, { glow: true, phase: hash(seed + i * 13 + k) });
            }
            b.box([w * 0.22, y + 0.06, d / 2 + 0.01], [w * 0.28, 0.02, 0.012], "#3a4256");
        }
    },

    toolbox(b, { w, h, d }) {
        b.slab(0, 0, 0, h * 0.72, w, d, "#c1121f");
        b.slab(0, 0, h * 0.72, h, w * 0.98, d * 0.98, "#a50e19"); // lid
        b.slab(0, d / 2 + 0.003, h * 0.66, h * 0.76, w * 0.98, 0.012, "#3b0a0e");
        for (const x of [-w * 0.3, w * 0.3]) b.box([x, h * 0.66, d / 2 + 0.01], [0.09, 0.1, 0.02], "#d9dde6", { glow: true, phase: -1 });
        // Handle, flush with the top.
        b.slab(0, 0, h - 0.025, h, w * 0.5, 0.06, "#2a2a2a");
    },

    skillPyramid(b, { w, h }, accent) {
        // Stepped pyramid inscribed under the collider's slope.
        const steps = 4;
        const palette = ["#4a7a7a", "#3f8f8f", "#3aa6a6", "#52c7c7"];
        for (let i = 0; i < steps; i++) {
            const y0 = (i * h) / steps;
            const y1 = ((i + 1) * h) / steps;
            const side = w * (1 - y1 / h) + (i === steps - 1 ? 0.18 : 0);
            b.slab(0, 0, y0, y1, side, side, palette[i]);
            b.slab(0, side / 2 + 0.002, y1 - 0.025, y1 - 0.01, side * 0.96, 0.01, accent, { glow: true, phase: -1 });
        }
        b.sphere([0, h - 0.02, 0], 0.09, "#a6fff6", { glow: true, phase: 0.3 });
    },

    // ── Profile + interests ──────────────────────────────────────────────────────────────
    house(b, { w, h, d }) {
        b.slab(0, 0, 0, h - 0.1, w * 0.94, d * 0.94, "#f2e6d0"); // walls
        b.slab(0, 0, h - 0.1, h, w, d, "#c8553d"); // flat roof slab
        b.slab(0, 0, h - 0.13, h - 0.1, w * 0.97, d * 0.97, "#8f3b2a");
        // Door and windows (warm glow) on the side facing the viewer and towards the pads (+x).
        b.slab(0, d * 0.475, 0, 0.5, 0.26, 0.015, "#7a4b2a");
        b.box([0.08, 0.26, d * 0.49], [0.03, 0.03, 0.01], "#ffd166", { glow: true, phase: -1 });
        for (const z of [-d * 0.22, d * 0.22]) b.box([w * 0.475, 0.62, z], [0.015, 0.22, 0.24], "#ffcf7a", { glow: true, phase: hash(z * 9) });
        b.box([0, 0.72, d * 0.475], [0.5, 0.2, 0.015], "#ffcf7a", { glow: true, phase: -1 });
        // Chimney (ghost, small).
        b.slab(-w * 0.28, -d * 0.25, h, h + 0.22, 0.14, 0.14, "#9b4a37");
    },

    robot(b, { w, h, d }) {
        const metal = "#9fb0c8";
        b.slab(0, 0, 0, 0.12, w * 0.7, d * 0.7, "#5d6b82"); // neck plate
        b.slab(0, 0, 0.12, h, w * 0.84, d * 0.84, metal); // head (flat top)
        b.slab(0, 0, h - 0.04, h, w * 0.86, d * 0.86, "#c4d1e3");
        // Ears.
        for (const x of [-1, 1]) b.cyl((x * w) / 2 - x * 0.06, 0, 0.42, 0.7, 0.07, "#6f7f98", { seg: 10 });
        // Eyes + mouth grille (glow), facing the viewer and the AI pad (-x side is the face's centre).
        for (const x of [-w * 0.18, w * 0.18]) b.box([x, h * 0.62, d * 0.425], [0.16, 0.12, 0.015], "#4cf0ff", { glow: true, phase: 0.05 });
        for (let i = 0; i < 4; i++) b.box([-w * 0.15 + i * w * 0.1, h * 0.32, d * 0.425], [0.05, 0.06, 0.015], "#a855f7", { glow: true, phase: i * 0.2 });
        // Antenna (ghost).
        b.beam([0, h, 0], [0, h + 0.3, 0], 0.025, "#c4d1e3");
        b.sphere([0, h + 0.33, 0], 0.05, "#ff4d6d", { glow: true, phase: 0.6 });
    },

    arcade(b, { w, h, d }) {
        b.slab(0, 0, 0, h, w, d, "#24133d");
        b.slab(0, 0, h - 0.025, h, w * 0.92, d * 0.86, "#0a0a14");
        // Screen on top: pixel pattern.
        for (let i = 0; i < 5; i++) {
            for (let j = 0; j < 3; j++) {
                if ((i + j) % 2 === 0) b.box([-w * 0.32 + i * w * 0.16, h + 0.001, -d * 0.2 + j * d * 0.2], [w * 0.1, 0.004, d * 0.12], j === 1 ? "#ffd166" : "#f77f00", { glow: true, phase: (i * 3 + j) * 0.09 });
            }
        }
        // Neon trim and buttons on the front.
        b.slab(0, d / 2 + 0.002, h * 0.78, h * 0.84, w, 0.01, "#ff2bd6", { glow: true, phase: -1 });
        for (const x of [-0.15, 0, 0.15]) b.cyl(x * w * 2, d / 2 - 0.02, h * 0.45, h * 0.5, 0.035, x === 0 ? "#3a86ff" : "#ff4d6d", { glow: true, phase: -1 });
        // Joystick (ghost, small).
        b.beam([-w * 0.32, h, d * 0.3], [-w * 0.32, h + 0.14, d * 0.3], 0.02, "#c8c8d0");
        b.sphere([-w * 0.32, h + 0.16, d * 0.3], 0.04, "#ff3b3b");
    },

    podium(b, { w, h, d }) {
        b.slab(0, 0, 0, h, w, d, "#e9edf5");
        b.slab(0, 0, h - 0.04, h, w, d, "#ffd166");
        b.slab(0, d / 2 + 0.002, h * 0.3, h * 0.7, 0.18, 0.012, "#3a86ff", { glow: true, phase: -1 });
        // Trophy at the back (ghost, small).
        const z = -d * 0.25;
        b.cyl(w * 0.3, z, h, h + 0.05, 0.07, "#c99a2e");
        b.cyl(w * 0.3, z, h + 0.05, h + 0.12, 0.02, "#e0b84a");
        b.cyl(w * 0.3, z, h + 0.12, h + 0.24, 0.05, "#ffd166", { rTop: 0.09, glow: true, phase: -1 });
    },

    bookStack(b, { w, h, d }, _a, seed) {
        bookPile(b, w, h, d, seed + 17);
    },

    mailbox(b, { w, h, d }) {
        const postTop = h * 0.5;
        b.slab(0, 0, 0, 0.03, w * 0.7, d * 0.7, "#3a3f4b"); // foot
        b.slab(0, 0, 0.03, postTop, 0.08, 0.08, "#6b4a2b"); // post
        // Body with a rounded lid (half cylinder lying along z), flat top = collider top.
        b.slab(0, 0, postTop, h - w * 0.3, w, d, "#3a86ff");
        const lid = new THREE.CylinderGeometry(w / 2, w / 2, d, 16, 1, false, 0, Math.PI);
        b.custom(lid, new THREE.Matrix4().compose(
            new THREE.Vector3(0, h - w * 0.3, 0),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2).premultiply(
                new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
            ),
            // Geometry x ends up as the lid's height: squash the half-cylinder to 0.3 w.
            new THREE.Vector3((w * 0.3) / (w / 2), 1, 1),
        ), "#2f6fe0");
        // Door with a glowing envelope slot, facing the viewer.
        b.slab(0, d / 2 + 0.003, postTop + 0.06, h - w * 0.3, w * 0.8, 0.01, "#2a5cc0");
        b.box([0, h * 0.72, d / 2 + 0.012], [w * 0.5, 0.025, 0.01], "#ffd166", { glow: true, phase: 0.2 });
        // Red flag on the side (ghost, small).
        b.beam([w / 2 + 0.02, h * 0.62, 0], [w / 2 + 0.02, h + 0.1, 0], 0.02, "#d6d9e0");
        b.box([w / 2 + 0.02, h + 0.04, -0.07], [0.012, 0.09, 0.14], "#ef233c");
    },

    // ── Game ─────────────────────────────────────────────────────────────────────────────
    // Only the static launch deck under the ship: the ship itself (hull, hatch, engines) moves,
    // so it lives in render/ShipView.ts.
    spaceship(b, { w, d }, accent) {
        // Glowing deck lights at the four corners (the launch circle is painted by FaceArtView).
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            b.box([x * w * 0.43, 0.04, z * d * 0.43], [0.09, 0.02, 0.09], accent, { glow: true, phase: (x + 1) * 0.25 + (z + 1) * 0.1 });
        }
    },
};

function bookPile(b: PartBuilder, w: number, h: number, d: number, seed: number): void {
    const colors = ["#4361ee", "#e76f51", "#2a9d8f", "#ffd166", "#7209b7", "#ef476f"];
    const n = Math.max(3, Math.round(h / 0.12));
    const bh = h / n;
    for (let i = 0; i < n; i++) {
        const sx = w * (0.82 + hash(seed + i) * 0.16);
        const sz = d * (0.8 + hash(seed * 2 + i) * 0.18);
        const ox = (hash(seed * 3 + i) - 0.5) * (w - sx);
        const y0 = i * bh;
        b.slab(ox, 0, y0, y0 + bh, sx, sz, colors[(seed + i) % colors.length]);
        // Pages on the viewer side.
        b.slab(ox + 0.02, sz / 2 + 0.001, y0 + bh * 0.18, y0 + bh * 0.82, sx * 0.9, 0.01, "#f3efe2");
    }
}

function buildPlain(b: PartBuilder, s: ShapeLayout, dims: Dims): void {
    const tint = new THREE.Color(s.kind === "box" ? "#2b3156" : "#3a2f5c").lerp(new THREE.Color(FACE_META[s.face].bg), 0.28);
    const c = `#${tint.getHexString()}`;
    if (s.kind === "box") b.slab(0, 0, 0, dims.h, dims.w, dims.d, c);
    else b.pyramid(0, 0, 0, dims.w, dims.h, c);
}

// ---------------------------------------------------------------------------------------------
// Crane jib (separate: it swings slowly)

function buildJib(b: PartBuilder, mastTop: number): void {
    const y = "#f2b705";
    const L = 2.7;
    const back = 0.9;
    const t = 0.16;
    // Cab.
    b.slab(0.12, 0.18, 0, 0.24, 0.26, 0.2, "#e0e4ec");
    b.box([0.25, 0.12, 0.2], [0.012, 0.12, 0.14], "#9fd3ff", { glow: true, phase: -1 });
    // Jib lattice towards -x (over the building), counter-jib towards +x.
    for (const z of [-t / 2, t / 2]) {
        b.beam([-L, 0.26, z], [back, 0.26, z], 0.03, y);
        b.beam([-L, 0.26, z], [0, 0.5, 0], 0.016, y);
    }
    for (let x = -L; x < back; x += 0.3) b.beam([x, 0.26, -t / 2], [x + 0.3, 0.26, t / 2], 0.014, y);
    b.beam([0, 0.26, 0], [0, 0.62, 0], 0.03, y); // apex
    b.beam([0, 0.62, 0], [back, 0.28, 0], 0.012, "#c9ced8");
    b.slab(back - 0.2, 0, 0.12, 0.34, 0.32, 0.22, "#6d717c"); // counterweight
    // Cable + hook.
    b.beam([-L * 0.72, 0.26, 0], [-L * 0.72, -0.7, 0], 0.008, "#d6dae3");
    b.box([-L * 0.72, -0.76, 0], [0.08, 0.1, 0.08], "#ffb703");
    b.box([-L * 0.72, -0.86, 0], [0.22, 0.03, 0.22], "#b5654a");
    void mastTop;
}

// ---------------------------------------------------------------------------------------------

const GLOW_VERT_PARS = /* glsl */ `
attribute float phase;
varying float vPhase;
`;
const GLOW_FRAG_PARS = /* glsl */ `
uniform float uTime;
varying float vPhase;
`;

export class PropsView {
    readonly group = new THREE.Group();
    private readonly uniforms = { uTime: { value: 0 } };
    private readonly jibs: { pivot: THREE.Object3D; base: number; phase: number }[] = [];

    constructor(shapes: readonly ShapeLayout[], tracker: ResourceTracker, opts: { shadows?: boolean } = {}) {
        const solidMat = tracker.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 }));
        const glowMat = tracker.track(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
        glowMat.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = this.uniforms.uTime;
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", `#include <common>\n${GLOW_VERT_PARS}`)
                .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPhase = phase;");
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", `#include <common>\n${GLOW_FRAG_PARS}`)
                .replace(
                    "#include <color_fragment>",
                    `#include <color_fragment>
                    if (vPhase >= 0.0) {
                        float f = 0.5 + 0.5 * sin(uTime * 2.3 + vPhase * 6.2831);
                        diffuseColor.rgb *= mix(0.35, 1.25, f * f);
                    }`,
                );
        };
        glowMat.customProgramCacheKey = () => "props-glow";

        for (const face of FACE_IDS) {
            const list = shapes.filter((s) => s.face === face);
            if (!list.length) continue;
            const b = new PartBuilder();
            list.forEach((s, i) => {
                const dims: Dims = { w: s.w, h: s.h, d: s.kind === "box" ? s.d ?? s.w : s.w };
                propFrame(s, b.frame);
                if (s.prop === "plain") buildPlain(b, s, dims);
                else PROPS[s.prop](b, dims, FACE_META[face].bg, i * 31 + face.length * 7);

                if (s.prop === "crane") this.addJib(s, dims, solidMat, glowMat, tracker, opts.shadows);
            });
            this.addMerged(b.solid, solidMat, tracker, `props-${face}`, opts.shadows);
            this.addMerged(b.glow, glowMat, tracker, `props-glow-${face}`, false);
        }
    }

    private addMerged(
        parts: THREE.BufferGeometry[],
        mat: THREE.Material,
        tracker: ResourceTracker,
        name: string,
        shadows?: boolean,
    ): void {
        if (!parts.length) return;
        const geo = mergeGeometries(parts, false);
        for (const p of parts) p.dispose();
        if (!geo) return;
        tracker.track(geo);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = name;
        mesh.receiveShadow = !!shadows;
        this.group.add(mesh);
    }

    private addJib(
        s: ShapeLayout,
        dims: Dims,
        solidMat: THREE.Material,
        glowMat: THREE.Material,
        tracker: ResourceTracker,
        shadows?: boolean,
    ): void {
        const pivot = new THREE.Group();
        const frame = propFrame(s, new THREE.Matrix4());
        frame.decompose(pivot.position, pivot.quaternion, pivot.scale);
        pivot.position.add(new THREE.Vector3(0, dims.h, 0).applyQuaternion(pivot.quaternion));
        const holder = new THREE.Group();
        pivot.add(holder);
        const b = new PartBuilder();
        buildJib(b, dims.h);
        const add = (parts: THREE.BufferGeometry[], mat: THREE.Material) => {
            if (!parts.length) return;
            const geo = mergeGeometries(parts, false);
            for (const p of parts) p.dispose();
            if (!geo) return;
            tracker.track(geo);
            const m = new THREE.Mesh(geo, mat);
            m.receiveShadow = !!shadows;
            holder.add(m);
        };
        add(b.solid, solidMat);
        add(b.glow, glowMat);
        this.group.add(pivot);
        this.jibs.push({ pivot: holder, base: 0, phase: this.jibs.length * 1.7 });
    }

    /** Flicker + crane swing. */
    update(t: number, animate: boolean): void {
        this.uniforms.uTime.value = animate ? t : 0;
        for (const j of this.jibs) j.pivot.rotation.y = j.base + (animate ? 0.32 * Math.sin(t * 0.25 + j.phase) : 0);
    }
}
