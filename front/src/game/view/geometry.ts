// Procedural geometry of the voyage, generated once at load (no assets). Every geometry carries the
// same attributes: position, normal, color (linear albedo, vertex colours) and aFleck (0..1 emissive
// mask: mineral veins, wreck lights, station windows; see shaders.patchLit). Sizes are normalised so
// the instancing code can scale them by the sim's collision radius:
//   asteroid  icosphere + fbm displacement + craters, mean radius 1 (max ~1.25), smooth normals
//   ice       a cluster of hexagonal crystals, flat shaded, bounding radius ~1.15
//   debris    hull panel with ribs and greebles / satellite / broken girder chunk / torn engine
//             nacelle / cockpit section / escape pod, radius ~1.15
//   truss     girder along x from -1 to 1, cross-section half size 1 (beams scale it by len and r)
//   crystal   faceted bipyramid (pickup), hex cell (shield), ring (magnet), chip (shatter fragment)
//   station / gate ring / far planet sphere / planet rings for the arrival scenery
// The bigger view-only set pieces (derelict cruiser, easter eggs, ...) are in setPieceGeometry.ts,
// built with the helpers exported here (part, merge, M, fitRadius).
// Built from three primitives merged per mesh (BufferGeometryUtils.mergeGeometries).

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { mulberry32, type Rng } from "../sim/rng";
import { fbm3, valueNoise3 } from "./noise";

export type RGB = readonly [number, number, number];

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();

/** Matrix from a position, Euler rotation (XYZ) and scale (a shared scratch matrix: use it at once). */
export function M(px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
    return tmpM.compose(tmpP.set(px, py, pz), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), tmpS.set(sx, sy, sz));
}

/** Non-indexed copy without uv, transformed, with a flat colour and fleck value. Disposes the input. */
export function part(g: THREE.BufferGeometry, color: RGB, fleck = 0, m?: THREE.Matrix4): THREE.BufferGeometry {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.deleteAttribute("uv");
    geo.deleteAttribute("uv1");
    if (m) geo.applyMatrix4(m);
    const n = geo.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
        col[i * 3] = color[0];
        col[i * 3 + 1] = color[1];
        col[i * 3 + 2] = color[2];
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aFleck", new THREE.BufferAttribute(new Float32Array(n).fill(fleck), 1));
    geo.clearGroups();
    return geo;
}

/** Merge parts into one geometry (disposes the parts). */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const g = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!g) throw new Error("voyage geometry: merge failed");
    return g;
}

/** Scale a geometry about its origin so its bounding sphere has radius r. */
export function fitRadius(g: THREE.BufferGeometry, r: number): THREE.BufferGeometry {
    g.computeBoundingSphere();
    const bs = g.boundingSphere!;
    g.translate(-bs.center.x, -bs.center.y, -bs.center.z);
    const s = r / Math.max(1e-6, bs.radius);
    g.scale(s, s, s);
    g.computeBoundingSphere();
    return g;
}

/** Uniform random unit vector, into out. */
export function unit(rng: Rng, out: THREE.Vector3): THREE.Vector3 {
    const z = rng.range(-1, 1);
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(1 - z * z);
    return out.set(r * Math.cos(a), r * Math.sin(a), z);
}

// ── Asteroids ────────────────────────────────────────────────────────────────────────────────────

/**
 * A lumpy cratered rock, mean radius 1. `detail`: icosphere subdivision (3 low, 5 high). `veins`:
 * strength of the emissive mineral veins (aFleck), or a negative value for a random choice per rock.
 */
export function asteroidGeometry(seed: number, detail: number, veinsK = -1): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
    g.deleteAttribute("normal");
    g.deleteAttribute("uv");
    const merged = mergeVertices(g);
    g.dispose();
    g = merged;
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const n = pos.count;
    const sx = rng.range(0.8, 1.2);
    const sy = rng.range(0.7, 1.05);
    const sz = rng.range(0.85, 1.3);
    const lump = rng.range(0.16, 0.28);
    const nSeed = rng.int(1, 1 << 20);
    const craters: { d: THREE.Vector3; size: number; depth: number }[] = [];
    const nc = rng.int(2, 6);
    for (let i = 0; i < nc; i++) craters.push({ d: unit(rng, new THREE.Vector3()), size: rng.range(0.25, 0.6), depth: rng.range(0.06, 0.16) });
    // Albedo: dark, slightly warm or cool per rock; glowing mineral veins on most rocks.
    const warm = rng.range(-1, 1);
    const base: RGB = [0.11 + 0.02 * warm, 0.1, 0.095 - 0.018 * warm];
    const veinsR = rng.next() < 0.75 ? rng.range(0.5, 1) : 0;
    const veins = veinsK >= 0 ? veinsK : veinsR;
    const col = new Float32Array(n * 3);
    const fl = new Float32Array(n);
    const v = new THREE.Vector3();
    const radii = new Float32Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).normalize();
        let r = 1 + lump * fbm3(v.x * 1.5, v.y * 1.5, v.z * 1.5, nSeed, 3) + 0.05 * fbm3(v.x * 5, v.y * 5, v.z * 5, nSeed + 7, 2);
        let shade = 1;
        for (const c of craters) {
            const a = Math.acos(Math.max(-1, Math.min(1, v.dot(c.d))));
            const t = a / c.size;
            if (t < 1) {
                r -= c.depth * (1 - t * t);
                shade *= 0.75 + 0.25 * t;
            } else if (t < 1.35) {
                const k = 1 - (t - 1) / 0.35;
                r += c.depth * 0.35 * k;
                shade *= 1 + 0.25 * k;
            }
        }
        radii[i] = r;
        sum += r;
        const tone = shade * (0.75 + 0.5 * (0.5 + 0.5 * fbm3(v.x * 3.3, v.y * 3.3, v.z * 3.3, nSeed + 3, 3)));
        col[i * 3] = base[0] * tone;
        col[i * 3 + 1] = base[1] * tone;
        col[i * 3 + 2] = base[2] * tone;
        if (veins > 0) {
            const w = Math.abs(valueNoise3(v.x * 4.2 + 3, v.y * 4.2, v.z * 4.2 - 1, nSeed + 11));
            fl[i] = veins * (1 - Math.min(1, w / 0.035)) ** 2;
        }
        pos.setXYZ(i, v.x * r * sx, v.y * r * sy, v.z * r * sz);
    }
    // Mean radius 1 (the collision sphere), whatever the stretch.
    const mean = (sum / n) * Math.cbrt(sx * sy * sz);
    g.scale(1 / mean, 1 / mean, 1 / mean);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aFleck", new THREE.BufferAttribute(fl, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
}

/** A small sharp chip (shatter fragment), radius ~1, flat shaded. */
export function chipGeometry(seed: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const g = new THREE.IcosahedronGeometry(1, 0);
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    // Same displacement for vertices sharing a position (no cracks).
    const seen = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
        const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
        let k = seen.get(key);
        if (k === undefined) {
            k = rng.range(0.55, 1.15);
            seen.set(key, k);
        }
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.7, pos.getZ(i) * k);
    }
    const out = part(g, [0.1, 0.092, 0.085]);
    out.computeVertexNormals();
    return out;
}

// ── Ice ──────────────────────────────────────────────────────────────────────────────────────────

/** A cluster of hexagonal ice crystals radiating from a core. */
export function iceGeometry(seed: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const parts: THREE.BufferGeometry[] = [];
    const d = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const n = rng.int(3, 5);
    for (let i = 0; i < n; i++) {
        const r = rng.range(0.28, 0.48) * (i === 0 ? 1.3 : 1);
        const h = rng.range(1.1, 1.9) * (i === 0 ? 1.2 : 1);
        const tint: RGB = [rng.range(0.42, 0.6), rng.range(0.66, 0.8), rng.range(0.85, 0.95)];
        unit(rng, d);
        q.setFromUnitVectors(up, d);
        const crystal = merge([
            part(new THREE.CylinderGeometry(r, r * 0.9, h * 0.55, 6, 1, true), tint),
            part(new THREE.ConeGeometry(r, h * 0.3, 6, 1, true), tint, 0, M(0, h * 0.275 + h * 0.15, 0)),
            part(new THREE.ConeGeometry(r * 0.9, h * 0.15, 6, 1, true), tint, 0, M(0, -h * 0.275 - h * 0.075, 0, Math.PI)),
        ]);
        // Out from the core: most of the crystal on one side.
        crystal.translate(0, h * 0.25, 0);
        crystal.applyQuaternion(q);
        parts.push(crystal);
    }
    const g = merge(parts);
    g.computeVertexNormals();
    return fitRadius(g, 1.15);
}

// ── Wreck debris ─────────────────────────────────────────────────────────────────────────────────

export const HULL: RGB = [0.42, 0.43, 0.45];
export const HULL_DARK: RGB = [0.12, 0.13, 0.15];
export const STRIPE: RGB = [0.55, 0.16, 0.03];
export const GOLD: RGB = [0.5, 0.33, 0.06];
export const PANEL: RGB = [0.015, 0.03, 0.09];
export const STEEL: RGB = [0.2, 0.2, 0.22];
export const RUST: RGB = [0.22, 0.09, 0.04];

/** Number of wreck debris variants (debrisGeometry). */
export const DEBRIS_VARIANTS = 6;

/** Debris variant 0..5: hull panel, satellite, broken girder chunk, engine nacelle, cockpit section, escape pod. */
export function debrisGeometry(variant: number, seed: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const p: THREE.BufferGeometry[] = [];
    const box = (w: number, h: number, d: number, c: RGB, m: THREE.Matrix4, f = 0) => p.push(part(new THREE.BoxGeometry(w, h, d), c, f, m));
    if (variant === 0) {
        // Torn hull panel: skin, ribs, frame, greebles, an orange stripe and a warning light.
        box(2, 0.08, 1.3, HULL, M(0, 0, 0));
        for (let i = -1; i <= 1; i++) box(0.07, 0.16, 1.3, HULL_DARK, M(i * 0.62, -0.08, 0));
        box(2, 0.14, 0.07, HULL_DARK, M(0, -0.06, 0.62));
        box(2, 0.05, 0.22, STRIPE, M(0, 0.05, -0.35));
        for (let i = 0; i < 6; i++) {
            const w = rng.range(0.12, 0.35);
            box(w, rng.range(0.05, 0.14), rng.range(0.1, 0.3), rng.next() < 0.5 ? HULL_DARK : STEEL, M(rng.range(-0.8, 0.8), 0.08, rng.range(-0.5, 0.5)));
        }
        box(0.1, 0.08, 0.1, [0.4, 0.2, 0.05], M(0.9, 0.09, 0.55), 1);
        box(0.6, 0.06, 0.5, HULL, M(-1.15, 0.02, 0.2, 0, 0.4, 0.3));
    } else if (variant === 1) {
        // Satellite: foil body, two solar wings, a dish and an antenna with a light.
        box(0.7, 0.7, 0.9, GOLD, M(0, 0, 0));
        box(0.74, 0.12, 0.94, HULL_DARK, M(0, 0.3, 0));
        for (const s of [-1, 1]) {
            box(0.5, 0.05, 0.05, STEEL, M(s * 0.6, 0, 0));
            box(1.4, 0.03, 0.6, PANEL, M(s * 1.5, 0, 0));
            for (let i = 0; i < 3; i++) box(0.02, 0.04, 0.6, STEEL, M(s * (1.05 + i * 0.45), 0, 0));
        }
        p.push(part(new THREE.ConeGeometry(0.45, 0.22, 18, 1, true), HULL, 0, M(0, 0.15, -0.62, -Math.PI / 2)));
        p.push(part(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 5), STEEL, 0, M(0, 0.7, 0.2)));
        box(0.06, 0.06, 0.06, [0.5, 0.1, 0.05], M(0, 1.06, 0.2), 1);
    } else if (variant === 3) {
        // Torn-off engine nacelle: barrel with a painted band, intake ring, a bell nozzle still glowing
        // inside, the pylon stub it was ripped from and jagged skin at the torn front.
        const X = -Math.PI / 2;
        p.push(part(new THREE.CylinderGeometry(0.42, 0.46, 1.5, 14), HULL, 0, M(0, 0, 0, 0, 0, X)));
        p.push(part(new THREE.CylinderGeometry(0.465, 0.465, 0.22, 14), STRIPE, 0, M(0.25, 0, 0, 0, 0, X)));
        p.push(part(new THREE.TorusGeometry(0.4, 0.06, 6, 16), HULL_DARK, 0, M(-0.76, 0, 0, 0, Math.PI / 2, 0)));
        p.push(part(new THREE.CylinderGeometry(0.3, 0.52, 0.55, 14, 1, true), STEEL, 0, M(1.02, 0, 0, 0, 0, X)));
        p.push(part(new THREE.CircleGeometry(0.3, 12), [0.55, 0.25, 0.05], 1, M(0.78, 0, 0, 0, -Math.PI / 2, 0)));
        box(0.5, 0.35, 0.16, HULL_DARK, M(0.1, 0.5, 0));
        for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + rng.range(-0.3, 0.3);
            box(rng.range(0.2, 0.45), 0.04, 0.22, HULL, M(-0.8 - rng.range(0, 0.15), Math.cos(a) * 0.38, Math.sin(a) * 0.38, a, rng.range(-0.5, 0.5), 0));
        }
        box(0.06, 0.06, 0.06, [0.5, 0.1, 0.05], M(0.1, 0.7, 0), 1);
    } else if (variant === 4) {
        // Cockpit section of a small craft: nose cone, a dark canopy with a faint instrument glow,
        // a racing stripe, and the torn bulkhead behind it with snapped ribs.
        const X = -Math.PI / 2;
        p.push(part(new THREE.ConeGeometry(0.55, 1.1, 14), HULL, 0, M(-0.75, 0, 0, 0, 0, Math.PI / 2)));
        p.push(part(new THREE.CylinderGeometry(0.55, 0.6, 0.9, 14), HULL, 0, M(0.25, 0, 0, 0, 0, X)));
        p.push(part(new THREE.SphereGeometry(0.42, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), [0.02, 0.04, 0.07], 0.2, M(-0.05, 0.32, 0, 0, 0, 0, 1.5, 0.7, 1)));
        box(1.6, 0.06, 0.16, STRIPE, M(-0.15, 0.1, 0.55, 0, 0, 0));
        box(1.6, 0.06, 0.16, STRIPE, M(-0.15, 0.1, -0.55, 0, 0, 0));
        p.push(part(new THREE.CylinderGeometry(0.58, 0.58, 0.06, 14), HULL_DARK, 0, M(0.72, 0, 0, 0, 0, X)));
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            box(rng.range(0.15, 0.45), 0.05, 0.05, STEEL, M(0.85 + rng.range(0, 0.1), Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0, 0, rng.range(-0.4, 0.4)));
        }
        box(0.05, 0.05, 0.05, [0.5, 0.1, 0.05], M(0.4, 0.62, 0), 1);
    } else if (variant === 5) {
        // Escape pod: a capsule with domed ends, a hatch ring and porthole, grab rails, a hazard band
        // and a distress beacon on top.
        const X = -Math.PI / 2;
        p.push(part(new THREE.CylinderGeometry(0.48, 0.48, 1.1, 16), [0.62, 0.6, 0.55], 0, M(0, 0, 0, 0, 0, X)));
        p.push(part(new THREE.SphereGeometry(0.48, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), [0.62, 0.6, 0.55], 0, M(0.55, 0, 0, 0, 0, X)));
        p.push(part(new THREE.SphereGeometry(0.48, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), HULL_DARK, 0, M(-0.55, 0, 0, 0, 0, -X)));
        p.push(part(new THREE.CylinderGeometry(0.49, 0.49, 0.18, 16), STRIPE, 0, M(-0.2, 0, 0, 0, 0, X)));
        p.push(part(new THREE.TorusGeometry(0.22, 0.04, 6, 16), HULL_DARK, 0, M(0.2, 0, 0.46)));
        p.push(part(new THREE.CircleGeometry(0.18, 12), [0.4, 0.3, 0.1], 0.6, M(0.2, 0, 0.47)));
        for (const s of [-1, 1]) box(0.8, 0.04, 0.04, STEEL, M(0, s * 0.3, -0.48));
        box(0.1, 0.14, 0.1, HULL_DARK, M(0.1, 0.52, 0));
        box(0.08, 0.08, 0.08, [0.5, 0.1, 0.05], M(0.1, 0.62, 0), 1);
    } else {
        // Broken girder chunk: triangular truss, one longeron snapped, rust.
        const L = 2.2;
        const r = 0.38;
        for (let k = 0; k < 3; k++) {
            const a = (k / 3) * Math.PI * 2;
            const len = k === 2 ? L * 0.7 : L;
            p.push(part(new THREE.BoxGeometry(len, 0.09, 0.09), RUST, 0, M((L - len) / 2, Math.cos(a) * r, Math.sin(a) * r)));
        }
        for (let i = 0; i < 6; i++) {
            const x = -L / 2 + 0.2 + i * 0.36;
            for (let k = 0; k < 3; k++) {
                if (k === 2 && x < -L / 2 + L * 0.3) continue;
                const a0 = (k / 3) * Math.PI * 2;
                const a1 = ((k + 1) / 3) * Math.PI * 2;
                const y0 = Math.cos(a0) * r;
                const z0 = Math.sin(a0) * r;
                const y1 = Math.cos(a1) * r;
                const z1 = Math.sin(a1) * r;
                const len = Math.hypot(y1 - y0, z1 - z0, 0.3);
                const g = new THREE.BoxGeometry(0.05, len, 0.05);
                // Orient the brace from (x, y0, z0) to (x + 0.3, y1, z1).
                const dir = new THREE.Vector3(0.3, y1 - y0, z1 - z0).normalize();
                const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
                const m = new THREE.Matrix4().compose(new THREE.Vector3(x + 0.15, (y0 + y1) / 2, (z0 + z1) / 2), q, new THREE.Vector3(1, 1, 1));
                p.push(part(g, STEEL, 0, m));
            }
        }
        box(0.12, 0.9, 0.9, HULL_DARK, M(L / 2, 0, 0, rng.range(0, 1)));
        box(0.08, 0.08, 0.08, [0.5, 0.2, 0.05], M(L / 2 + 0.07, 0.38, 0.3), 1);
    }
    const g = merge(p);
    g.rotateX(rng.range(-0.4, 0.4));
    return fitRadius(g, 1.15);
}

/** Girder along x from -1 to 1, square section of half size 1, lit end caps and running lights. */
export function trussGeometry(): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    const c = 0.86;
    const t = 0.13;
    const paint: RGB = [0.72, 0.3, 0.04];
    for (const [y, z] of [
        [c, c],
        [c, -c],
        [-c, c],
        [-c, -c],
    ]) {
        p.push(part(new THREE.BoxGeometry(2, t * 2, t * 2), [0.42, 0.42, 0.46], 0, M(0, y, z)));
    }
    const bays = 8;
    const bw = 2 / bays;
    const diag = Math.hypot(bw, 2 * c);
    const ang = Math.atan2(bw, 2 * c);
    for (let i = 0; i < bays; i++) {
        const x = -1 + bw * (i + 0.5);
        const s = i % 2 === 0 ? 1 : -1;
        // One diagonal on each of the four faces, alternating per bay.
        p.push(part(new THREE.BoxGeometry(0.08, diag, 0.08), paint, 0, M(x, 0, c, 0, 0, s * ang)));
        p.push(part(new THREE.BoxGeometry(0.08, diag, 0.08), paint, 0, M(x, 0, -c, 0, 0, -s * ang)));
        p.push(part(new THREE.BoxGeometry(0.08, 0.08, diag), paint, 0, M(x, c, 0, 0, -s * ang, 0)));
        p.push(part(new THREE.BoxGeometry(0.08, 0.08, diag), paint, 0, M(x, -c, 0, 0, s * ang, 0)));
    }
    // Running lights at the joints of the two upper longerons: amber dots that read against dark space
    // (their fleck value shifts their blink, so they chase along the girder).
    for (let i = 1; i < bays; i++) {
        const x = -1 + bw * i;
        for (const z of [c, -c]) p.push(part(new THREE.BoxGeometry(0.07, 0.2, 0.2), [0.7, 0.3, 0.06], 0.35 + 0.08 * i, M(x, c + 0.12, z)));
    }
    for (const sx of [-1, 1]) {
        p.push(part(new THREE.BoxGeometry(0.1, 2 * c + 0.3, 2 * c + 0.3), HULL_DARK, 0, M(sx * 0.98, 0, 0)));
        p.push(part(new THREE.BoxGeometry(0.12, 0.22, 0.22), [0.6, 0.1, 0.04], 1, M(sx * 1.02, c, c)));
        p.push(part(new THREE.BoxGeometry(0.12, 0.22, 0.22), [0.6, 0.1, 0.04], 1, M(sx * 1.02, -c, -c)));
    }
    const g = merge(p);
    g.computeBoundingSphere();
    return g;
}

// ── Pickups ──────────────────────────────────────────────────────────────────────────────────────

/** Faceted bipyramid crystal, about 0.55 u tall. */
export function crystalGeometry(): THREE.BufferGeometry {
    const w: RGB = [1, 1, 1];
    const g = merge([
        part(new THREE.ConeGeometry(0.26, 0.42, 6, 1, true), w, 1, M(0, 0.21, 0)),
        part(new THREE.ConeGeometry(0.26, 0.3, 6, 1, true), w, 1, M(0, -0.15, 0, Math.PI)),
    ]);
    g.computeVertexNormals();
    return g;
}

/** Shield pickup: a hexagonal cell (frame + glowing plate), facing +z. */
export function hexGeometry(): THREE.BufferGeometry {
    const ring = new THREE.Shape();
    const hole = new THREE.Path();
    for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const fn = i === 0 ? "moveTo" : "lineTo";
        ring[fn](Math.cos(a) * 0.62, Math.sin(a) * 0.62);
        hole[fn](Math.cos(a) * 0.46, Math.sin(a) * 0.46);
    }
    ring.holes.push(hole);
    const plate = new THREE.Shape();
    for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        if (i === 0) plate.moveTo(Math.cos(a) * 0.44, Math.sin(a) * 0.44);
        else plate.lineTo(Math.cos(a) * 0.44, Math.sin(a) * 0.44);
    }
    const g = merge([
        part(new THREE.ExtrudeGeometry(ring, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }), [0.75, 0.8, 0.85], 0.25, M(0, 0, -0.08)),
        part(new THREE.ExtrudeGeometry(plate, { depth: 0.04, bevelEnabled: false }), [0.3, 0.6, 1], 1, M(0, 0, -0.02)),
    ]);
    g.computeVertexNormals();
    return g;
}

/** Magnet pickup: a ring with four pole studs, in the xy plane. */
export function magnetGeometry(): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [part(new THREE.TorusGeometry(0.5, 0.13, 10, 40), [0.75, 0.78, 0.82], 0.35)];
    for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        p.push(part(new THREE.BoxGeometry(0.2, 0.2, 0.34), i % 2 ? [0.7, 0.05, 0.05] : [0.85, 0.85, 0.9], 1, M(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0, 0, 0, a)));
    }
    return merge(p);
}

// ── Arrival scenery ──────────────────────────────────────────────────────────────────────────────

/** Station colours (linear): two hull whites for the panelling, a teal accent, lit windows. */
const ST_A: RGB = [0.62, 0.62, 0.65];
const ST_B: RGB = [0.46, 0.47, 0.52];
const ST_TEAL: RGB = [0.05, 0.75, 0.7];
const ST_WINDOW: RGB = [1, 0.72, 0.4];
const ST_SOLAR: RGB = [0.03, 0.08, 0.26];

/**
 * Orbital station, about 100 u across, hub axis along y. Panelled hub (alternating hull tones, teal
 * accent bands and rows of lit windows), a segmented habitat ring (modules in two tones, two rows of
 * window strips, glowing teal trim along both edges), spokes, two solar wings of framed cells, a
 * docking ring and a comms dish. Window and trim flecks glow in their own colour (fleckAlbedo).
 * userData.markers: beacon positions (x, y, z triplets) for blinking lights.
 */
export function stationGeometry(seed: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const p: THREE.BufferGeometry[] = [];
    // Hub: stacked hull sections, teal bands between some of them, window rows.
    for (let i = 0; i < 6; i++) {
        const y = -15 + i * 6;
        p.push(part(new THREE.CylinderGeometry(6, 6, 5.6, 24, 1, true), i % 2 ? ST_B : ST_A, 0, M(0, y + 0.2, 0)));
        p.push(part(new THREE.CylinderGeometry(6.15, 6.15, 0.5, 24, 1, true), i % 3 === 1 ? ST_TEAL : HULL_DARK, i % 3 === 1 ? 0.8 : 0, M(0, y - 2.8, 0)));
        for (let k = 0; k < 16; k++) {
            if (rng.next() < 0.3) continue;
            const a = (k / 16) * Math.PI * 2 + i * 0.2;
            p.push(part(new THREE.BoxGeometry(1.2, 1, 0.2), ST_WINDOW, 1, M(Math.cos(a) * 6.08, y, Math.sin(a) * 6.08, 0, -a + Math.PI / 2, 0)));
        }
    }
    p.push(part(new THREE.ConeGeometry(6, 8, 24), HULL_DARK, 0, M(0, 21, 0)));
    p.push(part(new THREE.ConeGeometry(6, 6, 24), HULL_DARK, 0, M(0, -20, 0, Math.PI)));
    // Habitat ring: a tube of modules in alternating tones, with joint collars.
    const RR = 42;
    const SEG = 16;
    for (let i = 0; i < SEG; i++) {
        const a0 = (i / SEG) * Math.PI * 2;
        p.push(part(new THREE.TorusGeometry(RR, 3.2, 12, 8, (Math.PI * 2) / SEG - 0.02), i % 2 ? ST_B : ST_A, 0, M(0, 0, 0, Math.PI / 2, 0, -a0)));
        p.push(part(new THREE.CylinderGeometry(3.6, 3.6, 1.2, 14), HULL_DARK, 0, M(Math.cos(a0) * RR, 0, Math.sin(a0) * RR, 0, Math.PI / 2 - a0, Math.PI / 2)));
    }
    // Glowing teal trim along both edges of the ring (seen as two bright lines from the approach).
    for (const sy of [-1, 1]) p.push(part(new THREE.TorusGeometry(RR, 0.35, 6, 96), ST_TEAL, 1, M(0, sy * 3.05, 0, Math.PI / 2)));
    // Window strips: two rows on the ring's outer face, a few modules dark.
    for (let i = 0; i < 80; i++) {
        const a = (i / 80) * Math.PI * 2;
        const lit = rng.next() < 0.82 ? 1 : 0;
        for (const wy of [-1.1, 1.1]) {
            p.push(part(new THREE.BoxGeometry(2.1, 0.6, 0.4), lit ? ST_WINDOW : HULL_DARK, lit, M(Math.cos(a) * (RR + 3.15), wy, Math.sin(a) * (RR + 3.15), 0, -a + Math.PI / 2, 0)));
        }
    }
    // Spokes with lit service tubes.
    for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        p.push(part(new THREE.CylinderGeometry(0.9, 0.9, 36, 8), STEEL, 0, M(Math.cos(a) * 24, 0, Math.sin(a) * 24, 0, -a, -Math.PI / 2)));
        p.push(part(new THREE.CylinderGeometry(0.25, 0.25, 34, 4), ST_TEAL, 0.6, M(Math.cos(a) * 24, 1.1, Math.sin(a) * 24, 0, -a, -Math.PI / 2)));
    }
    // Solar wings: masts above and below the ring, each with two panels of framed cells.
    for (const sy of [-1, 1]) {
        p.push(part(new THREE.BoxGeometry(1.2, 1.2, 62), STEEL, 0, M(0, sy * 12, 0)));
        for (const sz of [-1, 1]) {
            p.push(part(new THREE.BoxGeometry(15, 0.25, 24), GOLD, 0, M(0, sy * 12, sz * 19)));
            for (let cx = 0; cx < 3; cx++) {
                for (let cz = 0; cz < 5; cz++) {
                    p.push(part(new THREE.BoxGeometry(4.4, 0.32, 4.2), ST_SOLAR, 0, M(-5 + cx * 5, sy * 12, sz * (8.6 + cz * 4.6))));
                }
            }
        }
    }
    // Docking ring on top with landing lights, and a comms dish below.
    p.push(part(new THREE.TorusGeometry(9, 1, 8, 40), STEEL, 0, M(0, 26, 0, Math.PI / 2)));
    p.push(part(new THREE.TorusGeometry(9, 0.3, 6, 40), ST_TEAL, 1, M(0, 27, 0, Math.PI / 2)));
    p.push(part(new THREE.SphereGeometry(7, 16, 6, 0, Math.PI * 2, 0, 0.9), ST_A, 0, M(0, -22, 0, Math.PI)));
    p.push(part(new THREE.CylinderGeometry(0.4, 0.4, 6, 6), STEEL, 0, M(0, -25, 0)));
    const g = merge(p);
    g.computeBoundingSphere();
    // Beacons: the ring's outer edge (four), the docking ring, the solar mast tips.
    const markers: number[] = [];
    for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        markers.push(Math.cos(a) * (RR + 3.4), 3.4, Math.sin(a) * (RR + 3.4));
    }
    markers.push(0, 28, 9, 0, 28, -9, 0, 12, 31.5, 0, -12, -31.5);
    g.userData.markers = markers;
    return g;
}

/** The arrival gate: a ring of radius `r` around the track (in the xy plane) with pods and a lit stripe. */
export function gateGeometry(r: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    p.push(part(new THREE.TorusGeometry(r, 0.6, 14, 96), [0.55, 0.56, 0.6]));
    p.push(part(new THREE.TorusGeometry(r - 0.55, 0.12, 6, 96), [0.2, 0.3, 0.35], 1, M(0, 0, 0.35)));
    p.push(part(new THREE.TorusGeometry(r - 0.55, 0.12, 6, 96), [0.2, 0.3, 0.35], 1, M(0, 0, -0.35)));
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        p.push(part(new THREE.BoxGeometry(1.1, 1.6, 1.8), i % 3 === 0 ? STRIPE : HULL_DARK, 0, M(Math.cos(a) * (r + 0.5), Math.sin(a) * (r + 0.5), 0, 0, 0, a)));
    }
    // The tether to the station side: a lit girder (a pale hull tone, so it never reads as a black
    // line) carrying a glowing cable (the gate's lights blink along it, Scenery).
    p.push(part(new THREE.BoxGeometry(60, 0.9, 0.9), [0.42, 0.44, 0.48], 0, M(-r - 30, 0, 0)));
    p.push(part(new THREE.BoxGeometry(60, 0.22, 0.22), [0.2, 0.3, 0.35], 1, M(-r - 30, 0.75, 0.3)));
    p.push(part(new THREE.BoxGeometry(60, 0.5, 0.5), [0.36, 0.38, 0.42], 0, M(-r - 30, 1.5, 0.6)));
    const g = merge(p);
    g.computeBoundingSphere();
    return g;
}

/** A fallback ship (when the cube's ship model is unavailable): a small dart, nose to -z. */
export function dartGeometry(): THREE.BufferGeometry {
    const g = merge([
        part(new THREE.ConeGeometry(0.42, 2, 4), [0.85, 0.87, 0.9], 0, M(0, 0, 0, -Math.PI / 2, 0, Math.PI / 4)),
        part(new THREE.BoxGeometry(2, 0.06, 0.6), [0.7, 0.72, 0.75], 0, M(0, -0.05, 0.4)),
    ]);
    g.computeVertexNormals();
    return g;
}
