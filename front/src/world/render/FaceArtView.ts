// Painted face art: one transparent CanvasTexture overlay per face of the big cube.
// Each face gets a themed floor pattern, a large faint emblem, a frame with corner brackets,
// a slot under every pad, soft contact shadows under props and the section title in the title band.
// The canvas maps 1:1 to face coords: canvas x -> +u, canvas up -> +v (u right / v up in the face view).

import * as THREE from "three";
import { translations, type Lang } from "../../i18n/translations";
import { FACE_FRAMES, FACE_IDS, FACE_META, type FaceId } from "../layout/faceFrames";
import type { FaceLayout } from "../layout/worldLayout";
import { H } from "../physics/constants";
import { EMBLEMS, FACE_EMBLEM } from "./emblems";
import type { ResourceTracker } from "./ResourceTracker";

const SIZE = 1024;
/** Painted area (stays inside the big cube's rounded edges). */
const EXTENT = H - 0.2;
const PX = SIZE / (2 * EXTENT);
/** Lift above the face (pads sit at +0.012). */
const LIFT = 0.005;

const px = (u: number) => (u + EXTENT) * PX;
const py = (v: number) => (EXTENT - v) * PX;

interface FaceEntry {
    face: FaceId;
    layout: FaceLayout;
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
}

/** Orientation taking the plane's +x/+y/+z to U/V/n. */
function faceOrientation(face: FaceId): THREE.Quaternion {
    const { n, U, V } = FACE_FRAMES[face];
    const m = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(U.x, U.y, U.z),
        new THREE.Vector3(V.x, V.y, V.z),
        new THREE.Vector3(n.x, n.y, n.z),
    );
    return new THREE.Quaternion().setFromRotationMatrix(m);
}

export class FaceArtView {
    readonly group = new THREE.Group();
    private readonly entries: FaceEntry[] = [];

    constructor(
        layouts: Readonly<Record<FaceId, FaceLayout>>,
        tracker: ResourceTracker,
        lang: Lang,
        opts: { anisotropy?: number } = {},
    ) {
        const geo = tracker.track(new THREE.PlaneGeometry(2 * EXTENT, 2 * EXTENT));
        for (const face of FACE_IDS) {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = SIZE;
            const texture = tracker.track(new THREE.CanvasTexture(canvas));
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = opts.anisotropy ?? 1;
            const mat = tracker.track(
                new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
            );
            const mesh = new THREE.Mesh(geo, mat);
            const { n } = FACE_FRAMES[face];
            mesh.position.set(n.x * (H + LIFT), n.y * (H + LIFT), n.z * (H + LIFT));
            mesh.quaternion.copy(faceOrientation(face));
            mesh.renderOrder = 0;
            mesh.name = `faceArt-${face}`;
            this.group.add(mesh);
            this.entries.push({ face, layout: layouts[face], canvas, texture });
        }
        this.setLabels(lang);
    }

    /** Redraw every face (titles are translated). */
    setLabels(lang: Lang): void {
        const t = translations[lang];
        for (const e of this.entries) {
            const ctx = e.canvas.getContext("2d");
            if (!ctx) continue;
            drawFace(ctx, e.layout, t.faces[e.face], t.faceHints[e.face], t.ui.shipHint);
            e.texture.needsUpdate = true;
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Drawing

/** CSS colour from "#rrggbb" (sRGB, as written) + alpha. */
function rgba(hex: string, a: number): string {
    const n = parseInt(hex.replace("#", ""), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Deterministic pseudo random in [0, 1). */
function rng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function drawFace(ctx: CanvasRenderingContext2D, layout: FaceLayout, title: string, hint: string, shipHint: string): void {
    const face = layout.face;
    const accent = FACE_META[face].bg;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Soft accent wash.
    const wash = ctx.createRadialGradient(SIZE / 2, SIZE * 0.45, SIZE * 0.05, SIZE / 2, SIZE / 2, SIZE * 0.72);
    wash.addColorStop(0, rgba(accent, 0.09));
    wash.addColorStop(1, rgba(accent, 0.015));
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, SIZE, SIZE);

    drawPattern(ctx, face, accent);
    drawEmblem(ctx, FACE_EMBLEM[face], SIZE / 2, py(0.6), 5.6 * PX, rgba(accent, layout.game ? 0.09 : 0.045), 1.1);
    drawFrame(ctx, accent);

    // Contact shadows under props.
    for (const s of layout.shapes) {
        const hw = s.w / 2 + 0.25;
        const hd = (s.kind === "box" ? s.d ?? s.w : s.w) / 2 + 0.25;
        const g = ctx.createRadialGradient(px(s.u), py(s.v), 0, px(s.u), py(s.v), Math.max(hw, hd) * PX * 1.25);
        g.addColorStop(0, "rgba(0,0,10,0.45)");
        g.addColorStop(1, "rgba(0,0,10,0)");
        ctx.fillStyle = g;
        ctx.fillRect(px(s.u - hw * 1.3), py(s.v + hd * 1.3), hw * 2.6 * PX, hd * 2.6 * PX);
    }

    if (layout.game) drawLaunchDeck(ctx, layout, accent, shipHint);

    // Pad slots (content and action pads).
    for (const p of [...layout.pads, ...(layout.actions ?? [])]) {
        const cx = px(p.u);
        const cy = py(p.v);
        const r = p.r * PX;
        const fill = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 1.6);
        fill.addColorStop(0, rgba(p.color, 0.16));
        fill.addColorStop(1, rgba(p.color, 0));
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = rgba(p.color, 0.5);
        ctx.lineWidth = 2.5;
        ctx.setLineDash([10, 9]);
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    drawTitle(ctx, face, accent, title, hint);
}

function drawFrame(ctx: CanvasRenderingContext2D, accent: string): void {
    const m = 18;
    ctx.strokeStyle = rgba(accent, 0.35);
    ctx.lineWidth = 3;
    roundRect(ctx, m, m, SIZE - 2 * m, SIZE - 2 * m, 26);
    ctx.stroke();
    // Corner brackets (welcome page motif).
    ctx.strokeStyle = rgba(accent, 0.85);
    ctx.lineWidth = 6;
    const L = 64;
    const k = m + 14;
    for (const [x, y, sx, sy] of [
        [k, k, 1, 1],
        [SIZE - k, k, -1, 1],
        [k, SIZE - k, 1, -1],
        [SIZE - k, SIZE - k, -1, -1],
    ]) {
        ctx.beginPath();
        ctx.moveTo(x, y + sy * L);
        ctx.lineTo(x, y);
        ctx.lineTo(x + sx * L, y);
        ctx.stroke();
    }
}

function drawTitle(ctx: CanvasRenderingContext2D, face: FaceId, accent: string, title: string, hint: string): void {
    const cy = py(-4.1);
    const text = title.toUpperCase();
    ctx.font = "800 70px system-ui, 'Segoe UI', sans-serif";
    const spacing = 14;
    const w = spacedWidth(ctx, text, spacing);
    const icon = 78;
    const gap = 26;
    const total = icon + gap + w;
    const x0 = (SIZE - total) / 2;

    // Band behind the title.
    const band = ctx.createLinearGradient(0, 0, SIZE, 0);
    band.addColorStop(0, rgba(accent, 0));
    band.addColorStop(0.5, rgba(accent, 0.2));
    band.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = band;
    ctx.fillRect(40, cy - 66, SIZE - 80, 132);

    drawEmblem(ctx, FACE_EMBLEM[face], x0 + icon / 2, cy - 8, icon, rgba(accent, 0.95), 2.1);

    ctx.save();
    ctx.shadowColor = rgba(accent, 0.9);
    ctx.shadowBlur = 22;
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    drawSpaced(ctx, text, x0 + icon + gap, cy - 10, spacing);
    ctx.restore();

    ctx.font = "500 30px system-ui, 'Segoe UI', sans-serif";
    ctx.fillStyle = rgba("#dbe6ff", 0.7);
    ctx.textBaseline = "middle";
    const hw = spacedWidth(ctx, hint, 3);
    drawSpaced(ctx, hint, (SIZE - hw) / 2, cy + 46, 3);
}

function drawEmblem(
    ctx: CanvasRenderingContext2D,
    id: keyof typeof EMBLEMS,
    cx: number,
    cy: number,
    size: number,
    color: string,
    width: number,
): void {
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const d of EMBLEMS[id]) ctx.stroke(new Path2D(d));
    ctx.restore();
}

function drawPattern(ctx: CanvasRenderingContext2D, face: FaceId, accent: string): void {
    ctx.save();
    switch (face) {
        case "top": {
            // Ruled notebook paper with a margin line.
            ctx.strokeStyle = rgba("#9fb8ff", 0.045);
            ctx.lineWidth = 2;
            for (let y = 60; y < SIZE - 40; y += 44) line(ctx, 40, y, SIZE - 40, y);
            ctx.strokeStyle = rgba("#ff6b6b", 0.08);
            ctx.lineWidth = 3;
            line(ctx, 150, 40, 150, SIZE - 40);
            break;
        }
        case "left": {
            // City block map: streets with dashed centre lines.
            ctx.strokeStyle = rgba(accent, 0.05);
            ctx.lineWidth = 26;
            for (const x of [px(-1.3), px(1.3)]) line(ctx, x, 40, x, SIZE - 40);
            line(ctx, 40, py(0.85), SIZE - 40, py(0.85));
            ctx.strokeStyle = rgba("#ffffff", 0.06);
            ctx.lineWidth = 3;
            ctx.setLineDash([16, 14]);
            for (const x of [px(-1.3), px(1.3)]) line(ctx, x, 40, x, SIZE - 40);
            line(ctx, 40, py(0.85), SIZE - 40, py(0.85));
            ctx.setLineDash([]);
            break;
        }
        case "right": {
            // Faint blueprint grid.
            ctx.strokeStyle = rgba("#9ec5ff", 0.035);
            ctx.lineWidth = 1.5;
            for (let k = 0; k <= SIZE; k += PX / 2) {
                line(ctx, k, 0, k, SIZE);
                line(ctx, 0, k, SIZE, k);
            }
            ctx.strokeStyle = rgba("#9ec5ff", 0.07);
            ctx.lineWidth = 2.5;
            for (let k = 0; k <= SIZE; k += PX * 2) {
                line(ctx, k, 0, k, SIZE);
                line(ctx, 0, k, SIZE, k);
            }
            break;
        }
        case "bottom": {
            // Circuit traces with solder dots.
            const r = rng(7);
            ctx.strokeStyle = rgba(accent, 0.14);
            ctx.fillStyle = rgba(accent, 0.2);
            ctx.lineWidth = 3;
            for (let i = 0; i < 12; i++) {
                let x = 60 + Math.round(r() * 15) * 60;
                let y = 60 + Math.round(r() * 15) * 60;
                ctx.beginPath();
                ctx.moveTo(x, y);
                for (let s = 0; s < 3; s++) {
                    const len = (1 + Math.round(r() * 3)) * 60;
                    if (s % 2 === 0) x = Math.min(SIZE - 60, Math.max(60, x + (r() < 0.5 ? -len : len)));
                    else y = Math.min(SIZE - 60, Math.max(60, y + (r() < 0.5 ? -len : len)));
                    ctx.lineTo(x, y);
                }
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(x, y, 7, 0, Math.PI * 2);
                ctx.fill();
            }
            break;
        }
        case "front": {
            // A rug in the middle (where the little cube starts) and a dotted floor.
            ctx.fillStyle = rgba("#ffffff", 0.025);
            for (let x = 50; x < SIZE; x += 48) for (let y = 50; y < SIZE; y += 48) {
                ctx.beginPath();
                ctx.arc(x, y, 2.5, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.strokeStyle = rgba(accent, 0.15);
            ctx.lineWidth = 4;
            roundRect(ctx, px(-2.2), py(1.9), 4.4 * PX, 2.2 * PX, 40);
            ctx.stroke();
            ctx.strokeStyle = rgba(accent, 0.07);
            ctx.lineWidth = 2;
            roundRect(ctx, px(-1.9), py(1.6), 3.8 * PX, 1.6 * PX, 30);
            ctx.stroke();
            break;
        }
        case "back":
            break;
    }
    ctx.restore();
}

/**
 * Game face floor: arena rings and corner beacons, a hazard-striped launch circle under the
 * spaceship, chevrons leading from the boarding pad up the ramp, and the "jump into the ship" hint.
 */
function drawLaunchDeck(ctx: CanvasRenderingContext2D, layout: FaceLayout, accent: string, shipHint: string): void {
    const ship = layout.shapes.find((s) => s.prop === "spaceship");
    const board = (layout.actions ?? []).find((a) => a.action === "board");
    ctx.save();

    // Arena rings around the whole face.
    const ax = SIZE / 2;
    const ay = py(0.4);
    ctx.strokeStyle = rgba(accent, 0.22);
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 14]);
    ctx.beginPath();
    ctx.arc(ax, ay, 3.5 * PX, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Corner beacons.
    for (const [u, v] of [[-3.8, 3.8], [3.8, 3.8], [-3.8, -2.9], [3.8, -2.9]]) {
        const g = ctx.createRadialGradient(px(u), py(v), 0, px(u), py(v), 0.5 * PX);
        g.addColorStop(0, rgba(accent, 0.75));
        g.addColorStop(1, rgba(accent, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px(u), py(v), 0.5 * PX, 0, Math.PI * 2);
        ctx.fill();
    }

    if (ship) {
        // Launch circle with a hazard-striped rim under the ship.
        const cx = px(ship.u);
        const cy = py(ship.v);
        const R = 1.95 * PX;
        const glow = ctx.createRadialGradient(cx, cy, R * 0.3, cx, cy, R * 1.1);
        glow.addColorStop(0, rgba(accent, 0.16));
        glow.addColorStop(1, rgba(accent, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.1, 0, Math.PI * 2);
        ctx.fill();
        const stripes = 28;
        ctx.lineWidth = 0.16 * PX;
        for (let i = 0; i < stripes; i++) {
            ctx.strokeStyle = i % 2 === 0 ? "rgba(255,209,102,0.55)" : "rgba(20,14,36,0.65)";
            ctx.beginPath();
            ctx.arc(cx, cy, R, (i / stripes) * Math.PI * 2, ((i + 1) / stripes) * Math.PI * 2);
            ctx.stroke();
        }
        ctx.strokeStyle = rgba(accent, 0.7);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.86, 0, Math.PI * 2);
        ctx.stroke();

        // Chevrons from the boarding pad up to the hatch.
        if (board) {
            const hatchV = ship.v - (ship.kind === "box" ? ship.d ?? ship.w : ship.w) / 2;
            const v0 = board.v + board.r + 0.12;
            ctx.strokeStyle = rgba(accent, 0.85);
            ctx.lineWidth = 7;
            for (let v = v0; v < hatchV - 0.05; v += 0.24) {
                const y = py(v);
                const x = px(board.u);
                ctx.beginPath();
                ctx.moveTo(x - 0.22 * PX, y + 0.1 * PX);
                ctx.lineTo(x, y - 0.04 * PX);
                ctx.lineTo(x + 0.22 * PX, y + 0.1 * PX);
                ctx.stroke();
            }
        }
    }

    // Hint between the boarding pad and the title band.
    const text = shipHint.toUpperCase();
    let size = 34;
    ctx.font = `700 ${size}px system-ui, 'Segoe UI', sans-serif`;
    let w = spacedWidth(ctx, text, 5);
    const max = SIZE - 2 * 90;
    if (w > max) {
        size = Math.floor((size * max) / w);
        ctx.font = `700 ${size}px system-ui, 'Segoe UI', sans-serif`;
        w = spacedWidth(ctx, text, 5);
    }
    const ty = py(-2.55);
    ctx.fillStyle = "rgba(6,6,18,0.55)";
    roundRect(ctx, (SIZE - w) / 2 - 24, ty - size * 0.95, w + 48, size * 1.9, 12);
    ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.55);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.shadowColor = rgba(accent, 0.9);
    ctx.shadowBlur = 14;
    ctx.fillStyle = rgba("#ffffff", 0.92);
    ctx.textBaseline = "middle";
    drawSpaced(ctx, text, (SIZE - w) / 2, ty + 1, 5);
    ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Canvas helpers

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function spacedWidth(ctx: CanvasRenderingContext2D, text: string, spacing: number): number {
    let w = 0;
    for (const ch of text) w += ctx.measureText(ch).width + spacing;
    return Math.max(0, w - spacing);
}

function drawSpaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number): void {
    ctx.textAlign = "left";
    for (const ch of text) {
        ctx.fillText(ch, x, y);
        x += ctx.measureText(ch).width + spacing;
    }
}
