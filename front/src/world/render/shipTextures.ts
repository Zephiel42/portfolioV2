// Procedural textures for the explorer ship (render/ShipView.ts): no image files, everything is
// painted in code once, when the cube world loads.
//
// THE ATLAS. One 2D canvas layout (1024 logical px, painted at 1024^2 on "high", 512^2 on "low") holds
// every painted surface of the hull, each in its own region:
//   fus    the fuselage unwrapped: u = angle around it (0 belly, 0.25 starboard / +x, 0.5 spine,
//          0.75 port), v = nose (0) to the rear bulkhead (1)
//   wingR  the right wing, projected from above: +x right, nose up
//   wingL  the left wing, the same way (painted on its own so decals read the right way round)
//   pod    the engine pods unwrapped like the fuselage
//   fin    the wing-tip fins and the dorsal fin, projected from the side (z right, y up)
//   rear   the rear bulkhead (the hatch wall), seen from behind
//   door   the hatch door (both faces), seen from behind when closed
// ShipView builds its UVs with the same mapping helpers (uvFuselage, uvWing, ...), so geometry and
// paint always agree. Textures use flipY = false: uv (0, 0) is the canvas' top-left corner.
//
// Three textures share that layout, painted by the same livery code in three passes:
//   albedo  pearl-white base with a soft belly shade, the deep accent livery (nose mask, flank
//           swooshes, spine band, wing leading edges, tip feathers, the hatch), gold pinstripes, a
//           gold-ringed canopy gasket, hull numbers and a roundel, panel lines with rivets, grime
//           and soot
//   data    R = bump height (panel grooves), G = roughness, B = metalness (gold pinstripes are metal,
//           the pearl is not; grime makes it rougher): bumpMap, roughnessMap and metalnessMap at once
//   glow    the emissive map: light strips along the swooshes, the spine and the wing leading
//           edges, cabin portholes, pod vents and the hatch lights (the ship pulses its intensity)
//
// The studio environment (studioEnvironment) is a small HDR equirect "cosmic studio" (violet sky,
// two long soft-box strips, a warm key and cyan / magenta rims) that gives the metal and the pearl
// something to reflect on the cube face, where the scene has no environment. In the voyage the ship
// reflects the game's own sky instead.
//
// Without a DOM (unit tests, SSR) the painter returns 1x1 neutral textures.

import * as THREE from "three";

/** Logical atlas size (px): every region and mapping below is in this space. */
export const ATLAS = 1024;

interface Region {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

export const REGION = {
    fus: { x: 0, y: 0, w: 1024, h: 600 },
    wingR: { x: 0, y: 600, w: 300, h: 424 },
    wingL: { x: 300, y: 600, w: 300, h: 424 },
    pod: { x: 600, y: 600, w: 200, h: 230 },
    fin: { x: 800, y: 600, w: 224, h: 230 },
    rear: { x: 600, y: 830, w: 230, h: 194 },
    door: { x: 830, y: 830, w: 194, h: 194 },
} as const satisfies Record<string, Region>;

/** Prop-local bounds projected into the wing, fin and rear regions. */
export const WING_BOUNDS = { x0: 0.12, x1: 1.42, z0: -0.95, z1: 1.12 } as const;
export const FIN_BOUNDS = { z0: 0.3, z1: 1.15, y0: 0, y1: 0.9 } as const;
export const REAR_BOUNDS = { x0: -0.36, x1: 0.36, y0: 0.12, y1: 0.8 } as const;
/** Hatch door, in its own frame (x across, y from the hinge up). */
export const DOOR_BOUNDS = { x0: -0.24, x1: 0.24, y0: -0.03, y1: 0.45 } as const;

/** Atlas point (logical px) -> uv (flipY = false). */
const toUV = (x: number, y: number, out: THREE.Vector2) => out.set(x / ATLAS, y / ATLAS);

// ── Mapping helpers (logical px), shared with ShipView's UVs ─────────────────────────────────
const fusPx = (u: number, v: number, out: THREE.Vector2) => out.set(REGION.fus.x + u * REGION.fus.w, REGION.fus.y + v * REGION.fus.h);
const wingPx = (side: number, x: number, z: number, out: THREE.Vector2) => {
    const r = side > 0 ? REGION.wingR : REGION.wingL;
    const b = WING_BOUNDS;
    const lx = side > 0 ? (x - b.x0) / (b.x1 - b.x0) : (x + b.x1) / (b.x1 - b.x0);
    return out.set(r.x + lx * r.w, r.y + ((z - b.z0) / (b.z1 - b.z0)) * r.h);
};
const finPx = (z: number, y: number, out: THREE.Vector2) => {
    const r = REGION.fin;
    const b = FIN_BOUNDS;
    return out.set(r.x + ((z - b.z0) / (b.z1 - b.z0)) * r.w, r.y + ((b.y1 - y) / (b.y1 - b.y0)) * r.h);
};
const podPx = (u: number, v: number, out: THREE.Vector2) => out.set(REGION.pod.x + u * REGION.pod.w, REGION.pod.y + v * REGION.pod.h);
const rearPx = (x: number, y: number, out: THREE.Vector2) => {
    const r = REGION.rear;
    const b = REAR_BOUNDS;
    return out.set(r.x + ((x - b.x0) / (b.x1 - b.x0)) * r.w, r.y + ((b.y1 - y) / (b.y1 - b.y0)) * r.h);
};
const doorPx = (x: number, y: number, out: THREE.Vector2) => {
    const r = REGION.door;
    const b = DOOR_BOUNDS;
    return out.set(r.x + ((x - b.x0) / (b.x1 - b.x0)) * r.w, r.y + ((b.y1 - y) / (b.y1 - b.y0)) * r.h);
};

const px2uv = (p: THREE.Vector2) => toUV(p.x, p.y, p);

/** Fuselage uv: u = angle around (0 belly, 0.5 spine), v = 0 nose .. 1 rear. */
export const uvFuselage = (u: number, v: number, out: THREE.Vector2) => px2uv(fusPx(u, v, out));
/** Wing / canard uv from the prop-local (x, z) of the flat plate; side = sign of x. */
export const uvWing = (side: number, x: number, z: number, out: THREE.Vector2) => px2uv(wingPx(side, x, z, out));
/** Fin uv from the prop-local (z, y) of the fin outline. */
export const uvFin = (z: number, y: number, out: THREE.Vector2) => px2uv(finPx(z, y, out));
/** Engine pod uv: u = angle around (0 belly), v = 0 intake .. 1 nozzle. */
export const uvPod = (u: number, v: number, out: THREE.Vector2) => px2uv(podPx(u, v, out));
/** Rear bulkhead uv from the prop-local (x, y). */
export const uvRear = (x: number, y: number, out: THREE.Vector2) => px2uv(rearPx(x, y, out));
/** Hatch door uv from its door-frame (x, y). */
export const uvDoor = (x: number, y: number, out: THREE.Vector2) => px2uv(doorPx(x, y, out));

/** The livery's deep shade of the face accent (the painted bands and the deep accent material). */
export function deepAccent(accent: THREE.Color, out = new THREE.Color()): THREE.Color {
    const hsl = { h: 0, s: 0, l: 0 };
    accent.getHSL(hsl);
    return out.setHSL(hsl.h, Math.min(1, hsl.s * 1.1), 0.2);
}

/** What the painter needs to know about the ship's shapes (all in prop-local units). */
export interface ShipPaintLayout {
    /** Right wing outline (x, z), counter-clockwise or not. */
    readonly wing: readonly (readonly [number, number])[];
    /** The wing's leading edge, root to tip (x, z): the livery band and the light strip follow it. */
    readonly leadingEdge: readonly (readonly [number, number])[];
    /** The trailing edge, tip to root (x, z): an accent light strip just inside it. */
    readonly trailingEdge: readonly (readonly [number, number])[];
    /** Wing-tip fin outline (z, y) and its leading edge. */
    readonly tipFin: readonly (readonly [number, number])[];
    readonly tipFinEdge: readonly (readonly [number, number])[];
    /** Dorsal fin outline (z, y) and its leading edge. */
    readonly dorsal: readonly (readonly [number, number])[];
    readonly dorsalEdge: readonly (readonly [number, number])[];
    /** Canopy footprint on the fuselage map: v range and half-width in u. */
    readonly canopy: { readonly v0: number; readonly v1: number; readonly du: number };
    /** Doorway in the rear bulkhead (prop-local x half-width, bottom and top y). */
    readonly door: { readonly hw: number; readonly y0: number; readonly y1: number };
    /** The hatch door panel (width, height; door frame: x centred, y up from the hinge). */
    readonly hatch: { readonly w: number; readonly h: number };
    /** Fuselage girth (u) at a fuselage v: keeps round things round on the unwrapped map. */
    girth(v: number): number;
    /** Fuselage length (u), nose to bulkhead. */
    readonly length: number;
}

export interface ShipTextureSet {
    /** sRGB base colour. */
    readonly albedo: THREE.Texture;
    /** Linear: R bump, G roughness, B metalness. */
    readonly data: THREE.Texture;
    /** sRGB emissive (light strips, portholes). */
    readonly glow: THREE.Texture;
}

// ── Palette per pass ─────────────────────────────────────────────────────────────────────────
type Pass = "albedo" | "data" | "glow";
type Kind = "pearl" | "deep" | "deepHi" | "gold" | "dark" | "seam" | "rivet" | "ledCyan" | "ledAccent" | "porthole" | "white" | "hazard";

/** Data-pass values: bump (255 = flush), roughness, metalness (0..255). */
const DATA: Record<Kind, readonly [number, number, number]> = {
    pearl: [255, 70, 10],
    deep: [255, 82, 150],
    deepHi: [255, 78, 150],
    gold: [255, 58, 255],
    dark: [235, 120, 110],
    seam: [70, 150, 20],
    rivet: [255, 95, 200],
    ledCyan: [255, 40, 0],
    ledAccent: [255, 40, 0],
    porthole: [220, 30, 0],
    white: [255, 64, 10],
    hazard: [255, 90, 40],
};

interface Colors {
    deep: string;
    deepHi: string;
    accentGlow: string;
}

class Painter {
    pass: Pass = "albedo";

    constructor(
        readonly ctx: CanvasRenderingContext2D,
        private readonly c: Colors,
    ) {}

    /** Fill / stroke style for a kind in the current pass ("" = nothing to draw). */
    style(k: Kind): string {
        if (this.pass === "data") {
            const d = DATA[k];
            return `rgb(${d[0]},${d[1]},${d[2]})`;
        }
        if (this.pass === "glow") {
            // Lights glow; everything else is paint that hides whatever glows under it.
            if (k === "ledCyan") return "#6ff3ff";
            if (k === "ledAccent") return this.c.accentGlow;
            if (k === "porthole") return "#ffe6b0";
            return k === "seam" || k === "rivet" ? "" : "#000";
        }
        switch (k) {
            case "pearl":
                return "#f4f1fb";
            case "deep":
                return this.c.deep;
            case "deepHi":
                return this.c.deepHi;
            case "gold":
                return "#e3b866";
            case "dark":
                return "#1b1730";
            case "seam":
                return "rgba(52, 40, 78, 0.5)";
            case "rivet":
                return "rgba(120, 108, 150, 0.55)";
            case "ledCyan":
                return "#c8f8ff";
            case "ledAccent":
                return this.c.accentGlow;
            case "porthole":
                return "#fff1d2";
            case "white":
                return "#fbfaff";
            case "hazard":
                return "#f2c14e";
        }
    }

    fill(k: Kind, path: Path2D): void {
        const s = this.style(k);
        if (!s) return;
        this.ctx.fillStyle = s;
        this.ctx.fill(path);
    }

    stroke(k: Kind, width: number, path: Path2D, dash?: readonly number[]): void {
        const s = this.style(k);
        if (!s) return;
        const ctx = this.ctx;
        ctx.strokeStyle = s;
        ctx.lineWidth = width;
        ctx.setLineDash(dash ?? []);
        ctx.stroke(path);
        ctx.setLineDash([]);
    }
}

/** Polyline / polygon path through mapped points. */
function pathOf(pts: readonly (readonly [number, number])[], map: (a: number, b: number, out: THREE.Vector2) => THREE.Vector2, close: boolean): Path2D {
    const p = new Path2D();
    const v = new THREE.Vector2();
    pts.forEach(([a, b], i) => {
        map(a, b, v);
        if (i === 0) p.moveTo(v.x, v.y);
        else p.lineTo(v.x, v.y);
    });
    if (close) p.closePath();
    return p;
}

/** Path through raw (already mapped) points. */
function rawPath(pts: readonly (readonly [number, number])[], close = true): Path2D {
    const p = new Path2D();
    pts.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
    if (close) p.closePath();
    return p;
}

function rectPath(x: number, y: number, w: number, h: number): Path2D {
    const p = new Path2D();
    p.rect(x, y, w, h);
    return p;
}

function ellipsePath(x: number, y: number, rx: number, ry: number): Path2D {
    const p = new Path2D();
    p.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
    return p;
}

// ── Noise (value-noise fbm, tileable, painted once into a small canvas) ─────────────────────
function hash2(x: number, y: number, seed: number): number {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable fbm value noise, n x n, values 0..1. */
function fbm(n: number, seed: number): Float32Array {
    const out = new Float32Array(n * n);
    let amp = 0.55;
    let total = 0;
    for (let o = 0, cells = 4; o < 5; o++, cells *= 2, amp *= 0.5) {
        total += amp;
        for (let y = 0; y < n; y++) {
            const fy = (y / n) * cells;
            const y0 = Math.floor(fy);
            const ty = fy - y0;
            const sy = ty * ty * (3 - 2 * ty);
            for (let x = 0; x < n; x++) {
                const fx = (x / n) * cells;
                const x0 = Math.floor(fx);
                const tx = fx - x0;
                const sx = tx * tx * (3 - 2 * tx);
                const a = hash2(x0 % cells, y0 % cells, seed + o);
                const b = hash2((x0 + 1) % cells, y0 % cells, seed + o);
                const c = hash2(x0 % cells, (y0 + 1) % cells, seed + o);
                const d = hash2((x0 + 1) % cells, (y0 + 1) % cells, seed + o);
                out[y * n + x] += amp * (a + (b - a) * sx + (c - a + (a - b + d - c) * sx) * sy);
            }
        }
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
}

/** A noise canvas: rgb(r, g, b) * contrast-stretched noise, alpha = noise * a. */
function noiseCanvas(noise: Float32Array, n: number, rgb: readonly [number, number, number], alpha: number, gamma: number): HTMLCanvasElement {
    const cv = document.createElement("canvas");
    cv.width = cv.height = n;
    const ctx = cv.getContext("2d");
    if (!ctx) return cv;
    const img = ctx.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
        const k = Math.pow(Math.min(1, Math.max(0, (noise[i] - 0.3) / 0.45)), gamma);
        img.data[i * 4] = rgb[0];
        img.data[i * 4 + 1] = rgb[1];
        img.data[i * 4 + 2] = rgb[2];
        img.data[i * 4 + 3] = Math.round(255 * alpha * k);
    }
    ctx.putImageData(img, 0, 0);
    return cv;
}

// ── The livery ───────────────────────────────────────────────────────────────────────────────

/**
 * Paint every region for the current pass. The same shapes go through all three passes; only the
 * colours (Painter.style) and the pass-specific overlays (gradients, grime) change.
 */
function paintLivery(P: Painter, L: ShipPaintLayout, overlays: { grime: HTMLCanvasElement | null; rough: HTMLCanvasElement | null }): void {
    const ctx = P.ctx;
    const v2 = new THREE.Vector2();
    const F = REGION.fus;
    const albedo = P.pass === "albedo";
    const data = P.pass === "data";

    // Background (glow: black everywhere; others: pearl so mip bleed between regions stays pearl).
    if (P.pass === "glow") {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, ATLAS, ATLAS);
    } else P.fill("pearl", rectPath(0, 0, ATLAS, ATLAS));

    // ── Fuselage ────────────────────────────────────────────────────────────────────────
    const X = (u: number) => F.x + u * F.w;
    const Y = (v: number) => F.y + v * F.h;
    /** Canvas px per prop unit around the hull (x) and along it (y), at fuselage v. */
    const pxU = (v: number) => F.w / Math.max(0.2, L.girth(v));
    const pxV = F.h / L.length;
    if (albedo) {
        // Belly shade: lavender-grey underneath, bright on the spine.
        const g = ctx.createLinearGradient(F.x, 0, F.x + F.w, 0);
        g.addColorStop(0, "#c9c2da");
        g.addColorStop(0.2, "#e7e2f2");
        g.addColorStop(0.5, "#fdfcff");
        g.addColorStop(0.8, "#e7e2f2");
        g.addColorStop(1, "#c9c2da");
        ctx.fillStyle = g;
        ctx.fillRect(F.x, F.y, F.w, F.h);
        pearlDrift(ctx, F.x, F.y, F.x, F.y + F.h, F);
    }

    // Spine band (deep accent) from behind the canopy to the tail, pointed at the front, with gold
    // pinstripes on both sides and forward chevrons.
    const sv0 = L.canopy.v1 - 0.02;
    const spineHalf = 0.055;
    const spine = (grow: number) =>
        rawPath([
            [X(0.5), Y(sv0 - 0.06 - grow * 0.4)],
            [X(0.5 + spineHalf + grow), Y(sv0 + 0.08)],
            [X(0.5 + spineHalf + grow), Y(1.01)],
            [X(0.5 - spineHalf - grow), Y(1.01)],
            [X(0.5 - spineHalf - grow), Y(sv0 + 0.08)],
        ]);
    P.fill("gold", spine(0.013));
    P.fill("pearl", spine(0.008));
    P.fill("deep", spine(0));
    for (let i = 0; i < 4; i++) {
        const v = sv0 + 0.16 + i * 0.07;
        const c = rawPath(
            [
                [X(0.5 - spineHalf * 0.7), Y(v + 0.035)],
                [X(0.5), Y(v)],
                [X(0.5 + spineHalf * 0.7), Y(v + 0.035)],
            ],
            false,
        );
        P.stroke("deepHi", 7, c);
    }
    // Spine light: a cyan strip down the band's centre with brighter nodes.
    P.stroke("ledCyan", 3.5, rawPath([[X(0.5), Y(sv0 + 0.03)], [X(0.5), Y(0.985)]], false));
    for (let i = 0; i < 5; i++) {
        const v = sv0 + 0.1 + i * 0.09;
        P.fill("ledCyan", ellipsePath(X(0.5), Y(v), 0.014 * pxU(v), 0.014 * pxV));
    }

    // Flank swooshes (both sides): a deep accent blade from the nose mask, sweeping down and back,
    // widening towards the tail, with a light strip and a gold pinstripe along its top edge.
    for (const side of [1, -1]) {
        // u measured from the spine (0.5) towards this side: starboard decreases u, port increases.
        const U = (d: number) => X(0.5 - side * d);
        const top = (v: number) => 0.13 + 0.12 * Math.pow(v, 0.8);
        const width = (v: number) => 0.025 + 0.075 * Math.pow(v, 1.3);
        const N = 18;
        const upper: [number, number][] = [];
        const lower: [number, number][] = [];
        for (let i = 0; i <= N; i++) {
            const v = 0.03 + (0.98 * i) / N;
            upper.push([U(top(v)), Y(v)]);
            lower.push([U(top(v) + width(v)), Y(v)]);
        }
        const blade = rawPath([...upper, ...lower.reverse()]);
        const gold = rawPath(
            upper.map(([x, y]) => [x - side * 9, y] as [number, number]),
            false,
        );
        P.stroke("gold", 4, gold);
        P.fill("deep", blade);
        P.stroke("ledAccent", 4, rawPath(upper, false));
        // A lighter accent slash inside the blade near the tail.
        const slash = rawPath([
            [U(top(0.7) + width(0.7) * 0.35), Y(0.7)],
            [U(top(0.82) + width(0.82) * 0.35), Y(0.82)],
            [U(top(0.82) + width(0.82) * 0.55), Y(0.82)],
            [U(top(0.7) + width(0.7) * 0.55), Y(0.7)],
        ]);
        P.fill("deepHi", slash);

        // Cabin portholes above the blade (round on the hull: ellipses on the map).
        for (const v of [0.56, 0.65, 0.74]) {
            const u = top(v) - 0.035;
            P.fill("dark", ellipsePath(U(u), Y(v), 0.05 * pxU(v), 0.05 * pxV));
            P.fill("porthole", ellipsePath(U(u), Y(v), 0.034 * pxU(v), 0.034 * pxV));
        }

        // Registration on the lower flank, below the blade, reading from outside: the text's x runs
        // to the nose (-v), its up towards the spine (the unwrap mirrors it, hence these matrices).
        if (P.pass !== "glow") {
            const v = 0.6;
            const u = top(v) + width(v) + 0.045;
            const k = pxU(v) / pxV;
            ctx.save();
            if (side > 0) ctx.transform(0, -1, -k, 0, U(u), Y(v));
            else ctx.transform(0, 1, k, 0, U(u), Y(v));
            ctx.font = "800 30px 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = P.style("deep");
            ctx.fillText("CX-07", 0, 0);
            ctx.restore();
        }
    }

    // Nose mask: deep accent cap with a chevron edge pointing back along the spine, gold-lined.
    const nose = (grow: number) => {
        const pts: [number, number][] = [
            [X(0), Y(0)],
            [X(1), Y(0)],
        ];
        const N = 24;
        for (let i = N; i >= 0; i--) {
            const u = i / N;
            const d = Math.abs(u - 0.5) * 2; // 0 spine .. 1 belly
            const v = 0.055 + 0.035 * Math.sin(d * Math.PI * 0.5) + 0.02 * Math.sin(d * Math.PI) + grow;
            pts.push([X(u), Y(v)]);
        }
        return rawPath(pts);
    };
    P.fill("gold", nose(0.012));
    P.fill("deep", nose(0));
    // A cyan "visor" light line across the nose mask.
    P.stroke("ledCyan", 3, rawPath([[X(0.3), Y(0.03)], [X(0.7), Y(0.03)]], false));

    // Canopy gasket: dark seal with a gold ring around the glass bubble's footprint.
    {
        const c = L.canopy;
        const cv = (c.v0 + c.v1) / 2;
        const rv = ((c.v1 - c.v0) / 2) * F.h;
        P.fill("gold", ellipsePath(X(0.5), Y(cv), c.du * F.w + 16, rv + 15));
        P.fill("dark", ellipsePath(X(0.5), Y(cv), c.du * F.w + 10, rv + 9));
    }

    // Panel lines: rings around the hull, longitudinal seams, access hatches, rivets.
    const seams = new Path2D();
    for (const v of [0.11, 0.27, 0.55, 0.79, 0.95]) {
        seams.moveTo(X(0), Y(v));
        seams.lineTo(X(1), Y(v));
    }
    for (const u of [0.1, 0.9]) {
        seams.moveTo(X(u), Y(0.12));
        seams.lineTo(X(u), Y(1));
    }
    for (const u of [0.5 - 0.11, 0.5 + 0.11]) {
        seams.moveTo(X(u), Y(L.canopy.v1 + 0.02));
        seams.lineTo(X(u), Y(1));
    }
    P.stroke("seam", 2.2, seams);
    // Access hatches on the shoulders.
    for (const u of [0.38, 0.62]) {
        for (const v of [0.6, 0.84]) P.stroke("seam", 2, rectPath(X(u) - 18, Y(v), 36, 0.08 * F.h));
    }
    // Rivets along two rings.
    const rivets = new Path2D();
    for (const v of [0.27, 0.79]) {
        for (let x = 6; x < F.w; x += 14) {
            rivets.moveTo(x + 1.6, Y(v) + 5);
            rivets.arc(x, Y(v) + 5, 1.6, 0, Math.PI * 2);
        }
    }
    P.fill("rivet", rivets);

    // ── Wings (and canards) ─────────────────────────────────────────────────────────────
    for (const side of [1, -1]) {
        const R = side > 0 ? REGION.wingR : REGION.wingL;
        const W = (x: number, z: number, out: THREE.Vector2) => wingPx(side, side * x, z, out);
        const outline = pathOf(L.wing, W, true);
        const lead = pathOf(L.leadingEdge, W, false);
        const pxW = R.w / (WING_BOUNDS.x1 - WING_BOUNDS.x0);
        ctx.save();
        ctx.clip(outline);
        if (albedo) {
            const g = ctx.createLinearGradient(R.x + (side > 0 ? 0 : R.w), 0, R.x + (side > 0 ? R.w : 0), 0);
            g.addColorStop(0, "#fbfaff");
            g.addColorStop(1, "#e4def0");
            ctx.fillStyle = g;
            ctx.fillRect(R.x, R.y, R.w, R.h);
            const x0 = R.x + (side > 0 ? 0 : R.w);
            pearlDrift(ctx, x0, R.y, R.x + R.w - (x0 - R.x), R.y, R);
        }
        // Wing panel: a broad swept accent inlay across the upper surface, edged with a cyan light
        // line, so the wings carry strong colour from behind and above (the chase camera's view).
        {
            const pts: [number, number][] = [
                [0.24, 0.42],
                [0.7, 0.2],
                [1.18, 0.02],
                [1.24, 0.34],
                [0.76, 0.56],
                [0.26, 0.76],
            ];
            const panel = pathOf(pts, W, true);
            P.fill("deepHi", panel);
            const edge = pathOf(pts.slice(0, 3), W, false);
            P.stroke("ledCyan", 0.04 * pxW, edge);
            const back = pathOf(pts.slice(3), W, false);
            P.stroke("gold", 0.025 * pxW, back);
        }
        // Leading-edge band: gold pinstripe, pearl gap, deep accent band (layered strokes).
        P.stroke("gold", 0.2 * pxW, lead);
        P.stroke("pearl", 0.17 * pxW, lead);
        P.stroke("deep", 0.14 * pxW, lead);
        // Tip feathers: deep accent tip with pearl chevrons.
        const tip = new Path2D();
        W(1.12, -0.2, v2);
        tip.moveTo(v2.x, v2.y);
        W(1.5, -0.2, v2);
        tip.lineTo(v2.x, v2.y);
        W(1.5, 1.1, v2);
        tip.lineTo(v2.x, v2.y);
        W(1.02, 1.1, v2);
        tip.lineTo(v2.x, v2.y);
        tip.closePath();
        P.fill("deep", tip);
        for (let i = 0; i < 3; i++) {
            const z = 0.62 + i * 0.12;
            const ch = new Path2D();
            W(1.06, z + 0.1, v2);
            ch.moveTo(v2.x, v2.y);
            W(1.22, z, v2);
            ch.lineTo(v2.x, v2.y);
            W(1.4, z + 0.1, v2);
            ch.lineTo(v2.x, v2.y);
            P.stroke("deepHi", 0.03 * pxW, ch);
        }
        // Flap seam and chord-wise panel lines, rivet rows.
        const wl = new Path2D();
        W(0.3, 0.8, v2);
        wl.moveTo(v2.x, v2.y);
        W(0.72, 0.74, v2);
        wl.lineTo(v2.x, v2.y);
        W(1.06, 0.62, v2);
        wl.lineTo(v2.x, v2.y);
        for (const x of [0.5, 0.86]) {
            W(x, -0.2, v2);
            wl.moveTo(v2.x, v2.y);
            W(x, 1.05, v2);
            wl.lineTo(v2.x, v2.y);
        }
        P.stroke("seam", 2, wl);
        // Light strip on the leading edge itself: dashed LEDs (half of the stroke is clipped off).
        P.stroke("ledCyan", 0.075 * pxW, lead, [14, 5]);
        // Trailing edge: deep accent trim with an accent light strip, seen from behind.
        const trail = pathOf(L.trailingEdge, W, false);
        P.stroke("deep", 0.12 * pxW, trail);
        P.stroke("ledAccent", 0.045 * pxW, trail);
        ctx.restore();

        // Insignia: the hull number on the right wing, a cube roundel on the left one.
        W(0.8, 0.36, v2);
        if (side > 0) {
            if (P.pass !== "glow") {
                ctx.save();
                ctx.translate(v2.x, v2.y);
                ctx.font = `800 ${Math.round(0.3 * pxW)}px 'Segoe UI', 'Helvetica Neue', Arial, sans-serif`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.lineWidth = 5;
                ctx.lineJoin = "round";
                ctx.strokeStyle = P.style("gold");
                ctx.strokeText("07", 0, 0);
                ctx.fillStyle = P.style("deep");
                ctx.fillText("07", 0, 0);
                ctx.restore();
            }
        } else {
            const r = 0.15 * pxW;
            P.fill("gold", ellipsePath(v2.x, v2.y, r, r));
            P.fill("deep", ellipsePath(v2.x, v2.y, r * 0.84, r * 0.84));
            // An isometric cube: three faces.
            const s = r * 0.5;
            const cx = v2.x;
            const cy = v2.y;
            const h = s * 0.58;
            P.fill("white", rawPath([[cx, cy - 2 * h], [cx + s, cy - h], [cx, cy], [cx - s, cy - h]]));
            P.fill("pearl", rawPath([[cx - s, cy - h], [cx, cy], [cx, cy + 2 * h], [cx - s, cy + h]]));
            P.fill("deepHi", rawPath([[cx + s, cy - h], [cx + s, cy + h], [cx, cy + 2 * h], [cx, cy]]));
            P.fill("ledAccent", ellipsePath(cx, cy - h, s * 0.12, s * 0.12));
        }
    }

    // ── Fins (wing tips and dorsal): deep accent, pearl feathers, light strip on the leading edge ─
    {
        const pxF = REGION.fin.w / (FIN_BOUNDS.z1 - FIN_BOUNDS.z0);
        for (const [shape, edge] of [
            [L.tipFin, L.tipFinEdge],
            [L.dorsal, L.dorsalEdge],
        ] as const) {
            const outline = pathOf(shape, finPx, true);
            ctx.save();
            ctx.clip(outline);
            P.fill("deep", outline);
            for (let i = 0; i < 3; i++) {
                const p = new Path2D();
                const [z0, y0] = shape[0];
                finPx(z0 + 0.2 + i * 0.12, y0 - 0.1, v2);
                p.moveTo(v2.x, v2.y);
                finPx(z0 + 0.5 + i * 0.12, y0 + 0.5, v2);
                p.lineTo(v2.x, v2.y);
                P.stroke(i === 1 ? "pearl" : "deepHi", 0.035 * pxF, p);
            }
            const e = pathOf(edge, finPx, false);
            P.stroke("gold", 0.07 * pxF, e);
            P.stroke("ledAccent", 0.035 * pxF, e);
            ctx.restore();
        }
    }

    // ── Engine pods ───────────────────────────────────────────────────────────────────────
    {
        const R = REGION.pod;
        const PX = (u: number) => R.x + u * R.w;
        const PY = (v: number) => R.y + v * R.h;
        if (albedo) {
            const g = ctx.createLinearGradient(R.x, 0, R.x + R.w, 0);
            g.addColorStop(0, "#c9c2da");
            g.addColorStop(0.5, "#fdfcff");
            g.addColorStop(1, "#c9c2da");
            ctx.fillStyle = g;
            ctx.fillRect(R.x, R.y, R.w, R.h);
        }
        P.fill("gold", rectPath(R.x, PY(0.07), R.w, PY(0.2) - PY(0.07)));
        P.fill("deep", rectPath(R.x, PY(0.085), R.w, PY(0.185) - PY(0.085)));
        // A pinstripe near the rear, a band of vents glowing with the engine core.
        P.fill("deep", rectPath(R.x, PY(0.83), R.w, PY(0.86) - PY(0.83)));
        for (const u of [0.15, 0.3, 0.7, 0.85, 0.5]) {
            for (let i = 0; i < 3; i++) {
                const y = PY(0.6 + i * 0.06);
                P.fill("dark", rectPath(PX(u) - 9, y, 18, 6));
                P.fill("ledCyan", rectPath(PX(u) - 7, y + 1.5, 14, 3));
            }
        }
        const ps = new Path2D();
        for (const v of [0.4, 0.95]) {
            ps.moveTo(R.x, PY(v));
            ps.lineTo(R.x + R.w, PY(v));
        }
        P.stroke("seam", 2, ps);
        if (albedo) {
            // Engine soot towards the nozzle.
            const g = ctx.createLinearGradient(0, PY(0.86), 0, PY(1));
            g.addColorStop(0, "rgba(40, 30, 50, 0)");
            g.addColorStop(1, "rgba(40, 30, 50, 0.4)");
            ctx.fillStyle = g;
            ctx.fillRect(R.x, PY(0.86), R.w, PY(1) - PY(0.86));
        }
    }

    // ── Rear bulkhead: deep accent, a pearl frame around the gold-lined doorway, light strips
    // either side and a light bar above ─────────────────────────────────────────────────
    {
        const R = REGION.rear;
        P.fill("deep", rectPath(R.x, R.y, R.w, R.h));
        const d = L.door;
        const a = new THREE.Vector2();
        const b = new THREE.Vector2();
        rearPx(-d.hw - 0.07, d.y1 + 0.06, a);
        rearPx(d.hw + 0.07, d.y0 - 0.1, b);
        P.fill("pearl", rectPath(a.x, a.y, b.x - a.x, b.y - a.y));
        rearPx(-d.hw - 0.012, d.y1 + 0.012, a);
        rearPx(d.hw + 0.012, d.y0 - 0.1, b);
        P.fill("gold", rectPath(a.x, a.y, b.x - a.x, b.y - a.y));
        for (const sx of [-1, 1]) {
            rearPx(sx * (d.hw + 0.045) - 0.008, d.y1 - 0.02, a);
            rearPx(sx * (d.hw + 0.045) + 0.008, d.y0 + 0.04, b);
            P.fill("ledCyan", rectPath(a.x, a.y, b.x - a.x, b.y - a.y));
        }
        rearPx(-0.12, d.y1 + 0.085, a);
        rearPx(0.12, d.y1 + 0.068, b);
        P.fill("ledAccent", rectPath(a.x, a.y, b.x - a.x, b.y - a.y));
    }

    // ── Hatch door: deep accent, gold border, pearl chevrons pointing up, hazard sill ────────
    {
        const R = REGION.door;
        P.fill("deep", rectPath(R.x, R.y, R.w, R.h));
        const hw = L.hatch.w / 2;
        const h = L.hatch.h;
        const a = new THREE.Vector2();
        const b = new THREE.Vector2();
        const pxD = R.w / (DOOR_BOUNDS.x1 - DOOR_BOUNDS.x0);
        // Gold border just inside the panel's edge.
        doorPx(-hw + 0.02, h - 0.02, a);
        doorPx(hw - 0.02, 0.02, b);
        const border = new Path2D();
        border.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, [0.09 * pxD, 0.09 * pxD, 0.035 * pxD, 0.035 * pxD]);
        P.stroke("gold", 0.014 * pxD, border);
        // Hazard sill: yellow and dark diagonal stripes along the bottom.
        doorPx(-hw + 0.035, 0.075, a);
        doorPx(hw - 0.035, 0.03, b);
        ctx.save();
        ctx.beginPath();
        ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.clip();
        P.fill("hazard", rectPath(a.x, a.y, b.x - a.x, b.y - a.y));
        const st = new Path2D();
        const hh = b.y - a.y;
        for (let x = a.x - hh; x < b.x + hh; x += 14) {
            st.moveTo(x, b.y);
            st.lineTo(x + 7, b.y);
            st.lineTo(x + 7 + hh, a.y);
            st.lineTo(x + hh, a.y);
            st.closePath();
        }
        P.fill("dark", st);
        ctx.restore();
        // Two chevrons pointing up (the way in).
        for (let i = 0; i < 2; i++) {
            const y = 0.12 + i * 0.06;
            const c = new Path2D();
            doorPx(-0.08, y, a);
            c.moveTo(a.x, a.y);
            doorPx(0, y + 0.045, a);
            c.lineTo(a.x, a.y);
            doorPx(0.08, y, a);
            c.lineTo(a.x, a.y);
            P.stroke(i === 0 ? "pearl" : "deepHi", 0.022 * pxD, c);
        }
    }

    // ── Wear: grime (albedo) and roughness variation (data) over everything ────────────────
    if (albedo && overlays.grime) {
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        ctx.imageSmoothingEnabled = true;
        for (let y = 0; y < ATLAS; y += 256) for (let x = 0; x < ATLAS; x += 256) ctx.drawImage(overlays.grime, x, y, 256, 256);
        ctx.restore();
        // Soot at the tail, around the rear bulkhead.
        const g = ctx.createLinearGradient(0, Y(0.9), 0, Y(1));
        g.addColorStop(0, "rgba(40, 30, 55, 0)");
        g.addColorStop(1, "rgba(40, 30, 55, 0.22)");
        ctx.fillStyle = g;
        ctx.fillRect(F.x, Y(0.9), F.w, Y(1) - Y(0.9));
    }
    if (data && overlays.rough) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let y = 0; y < ATLAS; y += 256) for (let x = 0; x < ATLAS; x += 256) ctx.drawImage(overlays.rough, x, y, 256, 256);
        ctx.restore();
    }
}

/**
 * Pearlescent drift: a faint mint -> lavender -> peach sweep multiplied over the pearl from (x0, y0)
 * to (x1, y1), so the hull shimmers in colour even without the iridescent material ("low").
 */
function pearlDrift(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, r: Region): void {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "#e9fbf6");
    g.addColorStop(0.45, "#f1ebff");
    g.addColorStop(1, "#fff0ea");
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
}

/** sRGB hex of a colour with its HSL lightness / saturation reshaped. */
function shade(c: THREE.Color, l: number, sMul: number): string {
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    return `#${new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * sMul), l).getHexString()}`;
}

function neutral(r: number, g: number, b: number, srgb: boolean): THREE.DataTexture {
    const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
}

/**
 * Paint the ship's albedo / data / glow atlases. `size` is the real canvas size (1024 on "high",
 * 512 on "low"); `accent` the game face colour (the livery is a deep shade of it).
 */
export function createShipTextures(layout: ShipPaintLayout, accent: THREE.Color, size: number): ShipTextureSet {
    if (typeof document === "undefined") {
        return { albedo: neutral(244, 241, 251, true), data: neutral(...DATA.pearl, false), glow: neutral(0, 0, 0, true) };
    }
    const colors: Colors = {
        deep: `#${deepAccent(accent).getHexString()}`,
        deepHi: shade(accent, 0.36, 1.0),
        accentGlow: shade(accent, 0.72, 1.0),
    };
    const N = 128;
    const noise = fbm(N, 7);
    const grime = noiseCanvas(noise, N, [150, 140, 170], 0.32, 1.6);
    const rough = noiseCanvas(fbm(N, 19), N, [0, 70, 0], 1, 1.2);

    const make = (pass: Pass): THREE.CanvasTexture => {
        const cv = document.createElement("canvas");
        cv.width = cv.height = size;
        const ctx = cv.getContext("2d");
        const tex = new THREE.CanvasTexture(cv);
        tex.flipY = false;
        tex.anisotropy = 8;
        tex.colorSpace = pass === "data" ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        if (!ctx) return tex;
        ctx.scale(size / ATLAS, size / ATLAS);
        const p = new Painter(ctx, colors);
        p.pass = pass;
        paintLivery(p, layout, { grime, rough });
        tex.needsUpdate = true;
        return tex;
    };
    return { albedo: make("albedo"), data: make("data"), glow: make("glow") };
}

// ── Studio environment ───────────────────────────────────────────────────────────────────────

/**
 * A small HDR equirect "cosmic studio" for reflections on the cube face (world space: the viewer is
 * on +z, the sun up and to the right, as in WorldEngine): a violet sky over a dark floor, two long
 * soft-box strips, a warm key, cyan and magenta rims. Converted to PMREM by three on first use.
 */
export function studioEnvironment(): THREE.DataTexture {
    const W = 128;
    const H = 64;
    const data = new Uint16Array(W * H * 4);
    const key = new THREE.Vector3(6, 10, 9).normalize();
    const rimC = new THREE.Vector3(-1, 0.25, -0.6).normalize();
    const rimM = new THREE.Vector3(1, -0.1, -0.7).normalize();
    const d = new THREE.Vector3();
    const toHalf = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < H; j++) {
        const lat = ((j + 0.5) / H - 0.5) * Math.PI;
        const y = Math.sin(lat);
        const cl = Math.cos(lat);
        for (let i = 0; i < W; i++) {
            const phi = ((i + 0.5) / W - 0.5) * Math.PI * 2;
            d.set(Math.cos(phi) * cl, y, Math.sin(phi) * cl);
            let r: number;
            let g: number;
            let b: number;
            if (y > 0) {
                const k = Math.pow(y, 0.6);
                r = 0.12 + 0.3 * k;
                g = 0.08 + 0.3 * k;
                b = 0.24 + 0.42 * k;
            } else {
                const k = Math.pow(-y, 0.5);
                r = 0.1 - 0.08 * k;
                g = 0.04 - 0.03 * k;
                b = 0.14 - 0.1 * k;
            }
            // Two long horizontal soft boxes (in front of the viewer and above).
            const az = Math.abs(Math.atan2(d.x, d.z));
            const strip = (latC: number, wLat: number, azMax: number) => {
                const a = Math.max(0, 1 - Math.abs(lat - latC) / wLat);
                const b2 = Math.max(0, Math.min(1, (azMax - az) / 0.15));
                return a * a * b2;
            };
            const s = 3.2 * strip(0.45, 0.07, 1.3) + 2.2 * strip(1.0, 0.06, 2.2);
            r += s;
            g += s;
            b += s * 1.05;
            const kd = Math.max(0, d.dot(key));
            const kk = 7 * Math.pow(kd, 90) + 0.6 * Math.pow(kd, 6);
            r += kk;
            g += kk * 0.95;
            b += kk * 0.85;
            const c = 1.3 * Math.pow(Math.max(0, d.dot(rimC)), 10);
            g += c * 0.9;
            b += c * 1.1;
            r += c * 0.15;
            const m = 1.1 * Math.pow(Math.max(0, d.dot(rimM)), 10);
            r += m;
            g += m * 0.25;
            b += m * 0.8;
            const o = (j * W + i) * 4;
            data[o] = toHalf(r);
            data[o + 1] = toHalf(g);
            data[o + 2] = toHalf(b);
            data[o + 3] = toHalf(1);
        }
    }
    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
}
