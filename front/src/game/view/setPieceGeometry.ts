// Procedural geometry of the voyage's view-only set pieces and easter eggs, generated once at load (no
// assets). Same conventions as geometry.ts (whose helpers it uses): position, normal, color (linear
// albedo) and aFleck (0..1 emissive mask; the set-piece materials make flecks glow in their own colour,
// and on the wrecks a fleck's value is also its light's id for the flicker, see shaders.patchLit).
// Sizes are in world units (u) unless stated; each piece is centred on its bounding sphere.
//
//   derelictCruiser  a broken warship hull: intact bow with a bridge and window rows, torn plating,
//                    exposed ribs and snapped longerons, the engine block drifting apart behind
//   deadSatellite    a big foil-wrapped satellite with a dish and two solar wings (one bent)
//   ringSegment      a sheared arc of a ring station: habitat tube, window strip, decks and cables
//   cargoContainer   an intermodal container (tinted per instance)
//   crystalAsteroid  an asteroid encrusted with glowing crystal clusters
//   stoneRing        an ancient ring of rune-carved stone blocks around the track (lambda keystone)
//   monolith         a black slab in the 1 : 4 : 9 ratio, with a few rocks adrift around it
//   cometNucleus     a dirty-snow comet nucleus (its geysers are glows, SetPieces.ts)
//   planetoid        Ferris's little rust-red cratered moon (radius 1) with a gear-shaped crater
//   ferrisFlag       the flag planted beside Ferris (a gear on Rust orange)
//   ferrisBody / ferrisClaw   Ferris, the Rust crab (body, legs and eye stalks; a raised claw)
//   jellyfish        a glowing bell with tentacles and frilled arms (its own shader: aPart, aT)
//   haskellLogo      the Haskell mark (>, lambda, =) on a luminous disc (its own shader: color only)
//   gopherBody / gopherArm   the Go gopher in a space suit (easter egg)
//   whaleBody / whaleTail    a whale carrying containers (easter egg)

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { mulberry32, type Rng } from "../sim/rng";
import { GOLD, HULL, HULL_DARK, M, PANEL, RUST, STEEL, STRIPE, asteroidGeometry, merge, part, unit, type RGB } from "./geometry";
import { fbm3 } from "./noise";

const vA = new THREE.Vector3();
const vB = new THREE.Vector3();
const vD = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const qR = new THREE.Quaternion();
const mR = new THREE.Matrix4();

/** A cylinder (radius r) from point a to point b. */
function rod(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, c: RGB, fleck = 0, radial = 6): THREE.BufferGeometry {
    vA.set(ax, ay, az);
    vB.set(bx, by, bz);
    vD.subVectors(vB, vA);
    const len = Math.max(1e-4, vD.length());
    qR.setFromUnitVectors(UP, vD.multiplyScalar(1 / len));
    mR.compose(vA.add(vB).multiplyScalar(0.5), qR, ONE);
    return part(new THREE.CylinderGeometry(r, r, len, radial, 1), c, fleck, mR);
}

/**
 * Translate a geometry so its bounding sphere is centred on the origin, and the same for the marker
 * points `pts` (x, y, z triplets, in place). Returns the radius.
 */
export function centre(g: THREE.BufferGeometry, pts?: number[]): number {
    g.computeBoundingSphere();
    const c = g.boundingSphere!.center;
    if (pts) for (let i = 0; i < pts.length; i += 3) {
        pts[i] -= c.x;
        pts[i + 1] -= c.y;
        pts[i + 2] -= c.z;
    }
    g.translate(-c.x, -c.y, -c.z);
    g.computeBoundingSphere();
    return g.boundingSphere!.radius;
}

/** Light markers of a set piece: x, y, z triplets in its final local frame (SetPieces adds glows). */
export function markers(g: THREE.BufferGeometry): readonly number[] {
    return (g.userData.markers as number[] | undefined) ?? [];
}

/** A random value in [0.05, 1): a light's id for the flicker (0 would be "no light"). */
const lightId = (rng: Rng): number => 0.05 + 0.95 * rng.next();

const WINDOW_LIT: RGB = [1, 0.72, 0.38];
const WINDOW_DARK: RGB = [0.03, 0.035, 0.04];
const RED_LIGHT: RGB = [1, 0.08, 0.04];
const GUNMETAL: RGB = [0.2, 0.21, 0.24];
const GUNMETAL_2: RGB = [0.27, 0.28, 0.3];
const HULL_RED: RGB = [0.32, 0.05, 0.03];
/** Amber running lights and the cool white of the decks' light panels. */
const RUN_LIGHT: RGB = [1, 0.5, 0.14];
const DECK_LIGHT: RGB = [0.75, 0.9, 1];

// ── Wreck set pieces ─────────────────────────────────────────────────────────────────────────────

/**
 * The derelict cruiser, bow towards -z, about 145 u long. `light`: fewer greebles and ribs. Lit so it
 * reads against dark space: rows of amber running lights along the deck edges and the keel, window
 * rows, and the gutted decks at the break still lit inside (every light flickers on its own, the
 * faulty ones dropping out). Markers (its local frame): bridge mast, both sides of the break, the
 * keel's end (red beacons and arcs, SetPieces), then the bow tip and the engine block (white strobes).
 */
export function derelictCruiser(seed: number, light: boolean): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const p: THREE.BufferGeometry[] = [];
    const X = -Math.PI / 2;
    const HW = 8.5; // hull half width
    const HH = 5.5; // hull half height
    // Bow: an octagonal hull and its nose, flattened.
    p.push(part(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), GUNMETAL, 0, M(0, 0, -26, X, 0, 0, HW, 52, HH)));
    p.push(part(new THREE.ConeGeometry(1, 1, 8, 1, true), GUNMETAL, 0, M(0, 0, -62, X, 0, 0, HW, 20, HH)));
    // Armour belts and a faded red band down each side.
    for (const z of [-48, -34, -18]) p.push(part(new THREE.CylinderGeometry(1.03, 1.03, 1, 8, 1, true), GUNMETAL_2, 0, M(0, 0, z, X, 0, 0, HW, 2.2, HH)));
    for (const sx of [-1, 1]) p.push(part(new THREE.BoxGeometry(0.3, 1.2, 46), HULL_RED, 0, M(sx * 7.95, -2.2, -27)));
    // Bridge tower with a lit front window strip and masts.
    p.push(part(new THREE.BoxGeometry(7, 5, 13), GUNMETAL_2, 0, M(0, 7, -36)));
    p.push(part(new THREE.BoxGeometry(5, 2.2, 8), GUNMETAL, 0, M(0, 10.5, -35)));
    for (let i = 0; i < 7; i++) p.push(part(new THREE.BoxGeometry(0.7, 0.5, 0.15), WINDOW_LIT, lightId(rng), M(-2.4 + i * 0.8, 8.2, -42.6)));
    p.push(rod(0, 11.5, -34, 0, 18, -33, 0.15, STEEL));
    p.push(rod(1.5, 11.5, -36, 1.8, 15.5, -36, 0.1, STEEL));
    p.push(part(new THREE.BoxGeometry(0.4, 0.4, 0.4), RED_LIGHT, lightId(rng), M(0, 18.2, -33)));
    // Window rows down both flanks (about half still lit).
    const wStep = light ? 3.2 : 2.2;
    for (const sx of [-1, 1]) {
        for (const wy of [-0.6, 1.6]) {
            for (let z = -50; z < -3; z += wStep) {
                const lit = rng.next() < 0.5;
                p.push(part(new THREE.BoxGeometry(0.2, 0.55, 1), lit ? WINDOW_LIT : WINDOW_DARK, lit ? lightId(rng) : 0, M(sx * 8.05, wy, z)));
            }
        }
    }
    // Greebles on the deck.
    const nG = light ? 14 : 30;
    for (let i = 0; i < nG; i++) {
        const w = rng.range(0.8, 3);
        p.push(part(new THREE.BoxGeometry(w, rng.range(0.3, 1.2), rng.range(1, 4)), rng.next() < 0.5 ? GUNMETAL_2 : HULL_DARK, 0, M(rng.range(-5, 5), 4.9, rng.range(-55, -4))));
    }
    // Torn plating at the break (z ~ 0), bent outwards.
    for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2 + rng.range(-0.1, 0.1);
        const L = rng.range(1.5, 9);
        // Hinged on the hull edge at z = 0, its free end bent outwards (local -y is outwards once
        // turned to the angle a, local x along the hull's circumference).
        const plate = new THREE.BoxGeometry(2.9, 0.22, L).translate(0, 0, L / 2 - 0.3).rotateX(rng.range(0.05, 0.55));
        p.push(part(plate, rng.next() < 0.7 ? GUNMETAL : HULL_RED, 0, M(Math.cos(a) * HW * 0.95, Math.sin(a) * HH * 0.95, 0, 0, 0, a + Math.PI / 2)));
    }
    // Running lights: amber dots along both deck edges and the keel (the hull's outline at night).
    const runStep = light ? 4.5 : 3;
    for (const sx of [-1, 1]) {
        for (let z = -56; z < -2; z += runStep) p.push(part(new THREE.BoxGeometry(0.45, 0.3, 0.45), RUN_LIGHT, lightId(rng), M(sx * HW * 0.86, HH * 0.82, z)));
    }
    for (let z = -60; z < -2; z += runStep * 1.5) p.push(part(new THREE.BoxGeometry(0.45, 0.3, 0.45), RUN_LIGHT, lightId(rng), M(0, -HH * 1.01, z)));
    // Exposed skeleton: ribs (some broken arcs), a keel, snapped longerons, a gutted deck.
    const ribStep = light ? 6.5 : 4.5;
    for (let z = 3; z < 46; z += ribStep) {
        const arc = rng.next() < 0.45 ? Math.PI * 2 : rng.range(Math.PI * 0.7, Math.PI * 1.7);
        p.push(part(new THREE.TorusGeometry(1, 0.06, 4, 20, arc), rng.next() < 0.6 ? STEEL : RUST, 0, M(0, 0, z, 0, 0, rng.range(0, Math.PI * 2), HW * 0.95, HH * 0.95, 1)));
    }
    p.push(rod(0, -HH * 0.7, 0, 0, -HH * 0.75, 48, 0.7, HULL_DARK, 0, 6));
    for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        const L = rng.range(14, 46);
        p.push(rod(Math.cos(a) * HW * 0.93, Math.sin(a) * HH * 0.93, 0, Math.cos(a) * HW * 0.93, Math.sin(a) * HH * 0.93, L, 0.32, rng.next() < 0.5 ? STEEL : RUST, 0, 4));
    }
    p.push(part(new THREE.BoxGeometry(12, 0.35, 26), HULL_DARK, 0, M(0, -1.6, 13)));
    p.push(part(new THREE.BoxGeometry(11, 0.3, 18), HULL_DARK, 0, M(0, 2.2, 9)));
    for (let i = 0; i < 6; i++) p.push(part(new THREE.BoxGeometry(0.4, 0.4, 0.4), i % 2 ? RED_LIGHT : WINDOW_LIT, lightId(rng), M(rng.range(-5, 5), -1.3, rng.range(2, 24))));
    // The exposed decks still lit inside: light panels under the upper deck and over the lower one.
    for (let z = 2; z < 24; z += light ? 5 : 3.2) {
        for (const x of [-3.2, 0, 3.2]) {
            if (rng.next() < 0.3) continue;
            p.push(part(new THREE.BoxGeometry(1.6, 0.12, 0.9), DECK_LIGHT, lightId(rng), M(x, z < 18 ? 2.0 : -1.4, z)));
        }
    }
    // A few torn hull plates still hanging on the ribs.
    for (let i = 0; i < 5; i++) {
        const a = rng.range(0, Math.PI * 2);
        p.push(part(new THREE.BoxGeometry(4, 0.2, rng.range(4, 9)), GUNMETAL, 0, M(Math.cos(a) * HW * 0.97, Math.sin(a) * HH * 0.97, rng.range(8, 38), 0, 0, a + Math.PI / 2)));
    }
    // The engine block, broken off and drifting apart behind: housing, three dead nozzles, torn front.
    const eng: THREE.BufferGeometry[] = [];
    eng.push(part(new THREE.CylinderGeometry(1, 1, 1, 8, 1), GUNMETAL, 0, M(0, 0, 0, X, 0, 0, 7.6, 16, 5)));
    eng.push(part(new THREE.CylinderGeometry(1.03, 1.03, 1, 8, 1, true), HULL_RED, 0, M(0, 0, -4, X, 0, 0, 7.6, 1.4, 5)));
    for (const [nx, ny] of [
        [-3.6, -0.8],
        [3.6, -0.8],
        [0, 1.6],
    ]) {
        eng.push(part(new THREE.CylinderGeometry(1.4, 2.6, 4.5, 14, 1, true), HULL_DARK, 0, M(nx, ny, 10, X, 0, 0)));
        eng.push(part(new THREE.CircleGeometry(1.35, 12), [0.25, 0.08, 0.03], 0, M(nx, ny, 8.2)));
    }
    for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        eng.push(part(new THREE.BoxGeometry(2.6, 0.2, rng.range(1, 4)), GUNMETAL, 0, M(Math.cos(a) * 7.3, Math.sin(a) * 4.8, -8.5, 0, 0, a + Math.PI / 2)));
    }
    for (let i = 0; i < 3; i++) eng.push(part(new THREE.BoxGeometry(0.4, 0.4, 0.4), RED_LIGHT, lightId(rng), M(rng.range(-5, 5), 5, rng.range(-6, 6))));
    const engine = merge(eng);
    engine.applyMatrix4(M(5, -3, 62, 0.12, 0.28, 0.35));
    p.push(engine);
    const g = merge(p);
    const k = 1.08;
    g.scale(k, k, k);
    // Red glows: the bridge mast, the torn edges of the break, the keel's end; white strobes: the bow
    // tip and the engine block's top.
    const pts = [0, 18.4, -33, 8.2, 3.6, 0.5, -8.2, -3.6, 0.5, 0, -HH * 0.75, 48.5, 0, 0, -72, 5, 3, 62].map((v) => v * k);
    centre(g, pts);
    g.userData.markers = pts;
    return g;
}

/** The dead satellite, about 50 u across its wings. */
export function deadSatellite(seed: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const p: THREE.BufferGeometry[] = [];
    // Foil-wrapped bus: a quilt of slightly different golds.
    p.push(part(new THREE.BoxGeometry(6, 6, 8), GOLD));
    for (const sx of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
            for (let j = 0; j < 3; j++) {
                const k = rng.range(0.65, 1.15);
                const c: RGB = [GOLD[0] * k, GOLD[1] * k, GOLD[2] * k * rng.range(0.7, 1.3)];
                p.push(part(new THREE.BoxGeometry(0.1, 1.85, 1.9), c, 0, M(sx * 3.02, -2 + j * 2, -2.9 + i * 1.95, 0, 0, rng.range(-0.05, 0.05))));
            }
        }
    }
    p.push(part(new THREE.BoxGeometry(6.2, 0.6, 8.2), HULL_DARK, 0, M(0, 3.2, 0)));
    p.push(part(new THREE.BoxGeometry(6.2, 0.6, 8.2), HULL, 0, M(0, -3.2, 0)));
    // Solar wings: booms and four panels each; the left wing is bent down at its second joint and has
    // lost its last panel (only the frame is left).
    for (const sx of [-1, 1]) {
        p.push(rod(sx * 3, 0, 0, sx * 6, 0, 0, 0.25, STEEL));
        const wing: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 4; i++) {
            const x = 3.3 + i * 5.4;
            const missing = sx < 0 && i === 3;
            if (!missing) wing.push(part(new THREE.BoxGeometry(5, 0.18, 7.5), PANEL, 0, M(x, 0, 0)));
            // Cell grid and frame.
            for (let c = 0; c < 4; c++) wing.push(part(new THREE.BoxGeometry(0.08, 0.24, 7.5), STEEL, 0, M(x - 2.5 + c * (5 / 3), 0, 0)));
            for (const z of [-3.75, 0, 3.75]) wing.push(part(new THREE.BoxGeometry(5, 0.24, 0.08), STEEL, 0, M(x, 0, z)));
        }
        const g = merge(wing);
        if (sx < 0) {
            // Bend the outer half (x > 8.7) about the joint.
            const pos = g.getAttribute("position") as THREE.BufferAttribute;
            const nrm = g.getAttribute("normal") as THREE.BufferAttribute;
            const a = 0.65;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            for (let i = 0; i < pos.count; i++) {
                const x = pos.getX(i);
                if (x <= 8.7) continue;
                const dx = x - 8.7;
                const y = pos.getY(i);
                // Rotate (dx, y) by -a: the outer panels hang down.
                pos.setXY(i, 8.7 + dx * ca + y * sa, -dx * sa + y * ca);
                const nx = nrm.getX(i);
                const ny = nrm.getY(i);
                nrm.setXY(i, nx * ca + ny * sa, -nx * sa + ny * ca);
            }
        }
        g.applyMatrix4(M(sx * 3, 0, 0, sx < 0 ? 0.25 : -0.1, sx < 0 ? Math.PI : 0, 0));
        p.push(g);
    }
    // The dish on a short mast, facing up and forward, with its feed horn.
    p.push(rod(0, 3.4, 1, 0, 6.2, 1.6, 0.35, STEEL));
    p.push(part(new THREE.SphereGeometry(6, 24, 6, 0, Math.PI * 2, 0, 0.55), [0.62, 0.62, 0.6], 0, M(0, 12.4, 3.2, Math.PI - 0.4, 0, 0)));
    p.push(rod(0, 7, 2.2, 0, 10.8, 4.7, 0.12, STEEL));
    // Antenna with a red light, thrusters underneath.
    p.push(rod(-2, 3.4, -3, -2.6, 9, -3.4, 0.1, STEEL));
    p.push(part(new THREE.BoxGeometry(0.4, 0.4, 0.4), RED_LIGHT, lightId(rng), M(-2.6, 9.2, -3.4)));
    for (const [tx, tz] of [
        [-2, -3],
        [2, -3],
        [-2, 3],
        [2, 3],
    ])
        p.push(part(new THREE.ConeGeometry(0.5, 1, 8, 1, true), HULL_DARK, 0, M(tx, -3.9, tz, Math.PI)));
    const g = merge(p);
    const pts = [-2.6, 9.3, -3.4];
    centre(g, pts);
    g.userData.markers = pts;
    return g;
}

/** A sheared segment of a ring station: an arc of `arc` rad of a ring of radius 70 u. */
export function ringSegment(seed: number, light: boolean): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const p: THREE.BufferGeometry[] = [];
    const R = 70;
    const arc = 1.15;
    const W: RGB = [0.5, 0.5, 0.52];
    // The habitat tube (octagonal section), its spine and the rim trim.
    p.push(part(new THREE.TorusGeometry(R, 7, 8, light ? 18 : 30, arc), W));
    p.push(part(new THREE.TorusGeometry(R - 7.6, 1.2, 6, light ? 14 : 24, arc), STEEL));
    p.push(part(new THREE.TorusGeometry(R, 7.15, 8, light ? 18 : 30, arc), STRIPE, 0, M(0, 0, 0, 0, 0, 0, 1, 1, 0.12)));
    // Window strip along the outer face, half dead.
    const n = light ? 36 : 60;
    for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * arc;
        for (const wz of [-2.2, 2.2]) {
            const lit = rng.next() < 0.55;
            p.push(part(new THREE.BoxGeometry(0.4, 1.4, 1.1), lit ? WINDOW_LIT : WINDOW_DARK, lit ? lightId(rng) : 0, M(Math.cos(a) * (R + 7.05), Math.sin(a) * (R + 7.05), wz, 0, 0, a)));
        }
    }
    // The sheared ends: torn plates, exposed deck floors and dangling cables.
    for (const a of [0, arc]) {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const dir = a === 0 ? -1 : 1; // outward along the arc
        const tx = -sa * dir;
        const ty = ca * dir;
        const tan = new THREE.Vector3(tx, ty, 0);
        const nrm = new THREE.Vector3();
        const wid = new THREE.Vector3();
        const basis = new THREE.Matrix4();
        for (let k = 0; k < 14; k++) {
            const b = (k / 14) * Math.PI * 2;
            const L = rng.range(1.5, 6);
            // A torn plate on the tube's surface at section angle b, sticking out past the cut: its
            // thickness along the surface normal, its length along the arc.
            nrm.set(ca * Math.cos(b), sa * Math.cos(b), Math.sin(b));
            wid.crossVectors(nrm, tan);
            basis.makeBasis(wid, nrm, tan);
            basis.setPosition(ca * R + nrm.x * 6.7 + tx * L * 0.35, sa * R + nrm.y * 6.7 + ty * L * 0.35, nrm.z * 6.7);
            p.push(part(new THREE.BoxGeometry(2.6, 0.25, L).rotateX(rng.range(-0.35, 0.1)), rng.next() < 0.8 ? W : STEEL, 0, basis));
        }
        for (const dz of [-3, 0, 3]) p.push(part(new THREE.BoxGeometry(12, 0.3, 0.3), HULL_DARK, 0, M(ca * R + tx * 1.5, sa * R + ty * 1.5, dz, 0, 0, a)));
        for (const dz of [-2, 0.5, 2.5]) p.push(part(new THREE.BoxGeometry(9, 2.6, 0.35), HULL_DARK, 0, M(ca * R + tx * 0.6, sa * R + ty * 0.6, dz, 0, 0, a)));
        for (let c = 0; c < 5; c++) {
            const z = rng.range(-5, 5);
            const r0 = R + rng.range(-5, 5);
            const L = rng.range(6, 16);
            const x0 = ca * r0;
            const y0 = sa * r0;
            p.push(rod(x0, y0, z, x0 + tx * L * 0.7 - ca * L * 0.5, y0 + ty * L * 0.7 - sa * L * 0.5, z + rng.range(-2, 2), 0.12, c % 2 ? RUST : HULL_DARK, 0, 4));
        }
        p.push(part(new THREE.BoxGeometry(0.5, 0.5, 0.5), RED_LIGHT, lightId(rng), M(ca * (R + 7.4), sa * (R + 7.4), 0)));
    }
    // A broken spoke reaching inwards.
    const am = arc * 0.45;
    p.push(rod(Math.cos(am) * (R - 7), Math.sin(am) * (R - 7), 0, Math.cos(am) * (R - 34), Math.sin(am) * (R - 34), 0, 1.6, STEEL, 0, 8));
    p.push(rod(Math.cos(am) * (R - 34), Math.sin(am) * (R - 34), 0, Math.cos(am + 0.05) * (R - 40), Math.sin(am + 0.05) * (R - 40), 1.5, 0.6, RUST, 0, 4));
    const g = merge(p);
    // Electrical arcs: in the middle of each sheared end, and at the broken spoke's tip.
    const pts = [R, -0.8, 1, Math.cos(arc) * R, Math.sin(arc) * R + 0.8, -1, Math.cos(am) * (R - 34), Math.sin(am) * (R - 34), 0];
    centre(g, pts);
    g.userData.markers = pts;
    return g;
}

/** An intermodal cargo container (6.1 x 2.6 x 2.5 u, long axis z), light grey for instance tints. */
export function cargoContainer(): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    const C: RGB = [0.75, 0.75, 0.75];
    const D: RGB = [0.42, 0.42, 0.42];
    const F: RGB = [0.08, 0.08, 0.09];
    p.push(part(new THREE.BoxGeometry(2.4, 2.5, 6), C));
    // Corrugation on the long sides and the roof.
    for (let i = 0; i < 14; i++) {
        const z = -2.75 + i * (5.5 / 13);
        for (const sx of [-1, 1]) p.push(part(new THREE.BoxGeometry(0.1, 2.3, 0.18), D, 0, M(sx * 1.22, 0, z)));
        p.push(part(new THREE.BoxGeometry(2.2, 0.08, 0.16), D, 0, M(0, 1.27, z)));
    }
    // Dark corner posts and rails, door bars at one end.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) p.push(part(new THREE.BoxGeometry(0.22, 0.22, 6.1), F, 0, M(sx * 1.2, sy * 1.25, 0)));
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) p.push(part(new THREE.BoxGeometry(0.22, 2.6, 0.22), F, 0, M(sx * 1.2, 0, sz * 3)));
    for (let i = 0; i < 4; i++) p.push(part(new THREE.BoxGeometry(0.07, 2.2, 0.07), D, 0, M(-0.9 + i * 0.6, 0, 3.05)));
    const g = merge(p);
    g.computeBoundingSphere();
    return g;
}

// ── Fantastic set pieces ─────────────────────────────────────────────────────────────────────────

const CRYSTAL_COLOURS: readonly RGB[] = [
    [0.25, 0.95, 1],
    [0.95, 0.3, 1],
    [0.6, 0.75, 1],
];

/** An asteroid of radius ~R encrusted with clusters of glowing hexagonal crystals. */
export function crystalAsteroid(seed: number, R: number, detail: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const rock = asteroidGeometry(rng.int(1, 1 << 30), detail, 0.3);
    const base = rock.toNonIndexed();
    rock.dispose();
    base.scale(R, R, R);
    const p: THREE.BufferGeometry[] = [base];
    const d = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const nClusters = detail >= 4 ? 18 : 11;
    for (let c = 0; c < nClusters; c++) {
        unit(rng, d);
        const col = CRYSTAL_COLOURS[rng.int(0, CRYSTAL_COLOURS.length - 1)];
        const n = rng.int(2, 4);
        for (let i = 0; i < n; i++) {
            const e = new THREE.Vector3(d.x + rng.range(-0.35, 0.35), d.y + rng.range(-0.35, 0.35), d.z + rng.range(-0.35, 0.35)).normalize();
            const len = rng.range(0.25, 0.7) * R * (i === 0 ? 1.2 : 0.8);
            const r = rng.range(0.05, 0.1) * R;
            const prism = merge([
                part(new THREE.CylinderGeometry(r, r * 1.1, len, 6, 1, true), col, rng.range(0.16, 0.3)),
                part(new THREE.ConeGeometry(r, r * 2.2, 6, 1, true), col, 0.42, M(0, len / 2 + r * 1.1, 0)),
            ]);
            q.setFromUnitVectors(UP, e);
            pos.copy(d).multiplyScalar(R * 0.78).addScaledVector(e, len / 2);
            m.compose(pos, q, ONE);
            prism.applyMatrix4(m);
            p.push(prism);
        }
    }
    const g = merge(p);
    centre(g);
    return g;
}

const STONE: RGB = [0.15, 0.145, 0.16];
/** Gold glyphs (they glow in their own colour): a warm set piece against the cool nebula rocks. */
const RUNE: RGB = [1, 0.6, 0.14];

/** One rune: 2-4 strokes on a block's inner face (local: x tangent, y radial inward, z along). */
function runeStrokes(rng: Rng, p: THREE.BufferGeometry[], m: THREE.Matrix4): void {
    const n = rng.int(2, 4);
    for (let i = 0; i < n; i++) {
        const g = part(new THREE.BoxGeometry(rng.range(0.3, 0.42), 0.08, rng.range(1.1, 2.6)), RUNE, 0.9);
        g.applyMatrix4(M(rng.range(-0.9, 0.9), 0, rng.range(-1, 1), 0, rng.range(-1.2, 1.2), 0));
        g.applyMatrix4(m);
        p.push(g);
    }
}

/**
 * The lambda on the keystone's front face (face frame as runeStrokes: strokes in its x-z plane, and
 * face z = -glyph y once mounted on the front face).
 */
function lambdaRune(p: THREE.BufferGeometry[], m: THREE.Matrix4): void {
    const strokes: [number, number, number, number][] = [
        // x0, z0, x1, z1: the long leg (top left to bottom right), the short leg (middle to bottom left).
        [-1.4, -1.8, 1.4, 1.8],
        [0, 0, -1.4, 1.8],
    ];
    for (const [x0, z0, x1, z1] of strokes) {
        const g = rod(x0, 0, z0, x1, 0, z1, 0.3, RUNE, 1, 4);
        g.applyMatrix4(m);
        p.push(g);
    }
}

/**
 * The ancient stone ring: blocks around a circle of radius `R` (centre line of the blocks) in the xy
 * plane, facing +z (the ship flies through it along -z). A few blocks are missing or knocked loose;
 * runes glow on the inner and front faces, a lambda on the keystone's front (top). Loose stones float
 * around it. Marker: the lambda.
 */
export function stoneRing(seed: number, R: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const p: THREE.BufferGeometry[] = [];
    const n = 18;
    const blockM = new THREE.Matrix4();
    const faceM = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
        const a = Math.PI / 2 + (i / n) * Math.PI * 2;
        if (i === 7 || i === 12) continue; // fallen out
        const loose = i === 11 ? 3.5 : 0;
        const r = R + loose + rng.range(-0.2, 0.2);
        const tone = rng.range(0.8, 1.2);
        const c: RGB = [STONE[0] * tone, STONE[1] * tone, STONE[2] * tone * rng.range(0.95, 1.15)];
        const w = 2 * R * Math.sin(Math.PI / n) * 0.93;
        blockM.compose(
            vA.set(Math.cos(a) * r, Math.sin(a) * r, rng.range(-0.3, 0.3)),
            qR.setFromEuler(new THREE.Euler(rng.range(-0.05, 0.05) + (loose ? 0.3 : 0), rng.range(-0.05, 0.05), a - Math.PI / 2 + (loose ? 0.25 : 0))),
            ONE,
        );
        const block = part(new THREE.BoxGeometry(w, 4.4, 5.2), c);
        block.applyMatrix4(blockM);
        p.push(block);
        // Capstones on the outer face.
        const cap = part(new THREE.BoxGeometry(w * 0.7, 0.8, 6), [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], 0, M(0, 2.6, 0));
        cap.applyMatrix4(blockM);
        p.push(cap);
        // Runes on the inner face (local -y of the block is towards the centre) and on the front face
        // (+z, towards the incoming ship); the keystone's front face carries a lambda.
        faceM.multiplyMatrices(blockM, M(0, -2.22, 0));
        runeStrokes(rng, p, faceM);
        faceM.multiplyMatrices(blockM, M(0, 0, 2.62, Math.PI / 2, 0, 0));
        if (i === 0) lambdaRune(p, faceM);
        else if (rng.next() < 0.6) runeStrokes(rng, p, faceM);
    }
    // Loose stones adrift around the ring.
    for (let i = 0; i < 9; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = R + rng.range(4, 9);
        const s = rng.range(0.6, 1.6);
        p.push(part(new THREE.DodecahedronGeometry(s, 0), STONE, 0, M(Math.cos(a) * r, Math.sin(a) * r, rng.range(-6, 6), rng.range(0, 3), rng.range(0, 3), 0)));
    }
    const g = merge(p);
    g.computeBoundingSphere();
    g.userData.markers = [0, R, 2.9];
    return g;
}

/** The black monolith (2 x 8 x 18 u, 1 : 4 : 9), upright along y, with rocks adrift around it. */
export function monolith(seed: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const p: THREE.BufferGeometry[] = [part(new THREE.BoxGeometry(8, 18, 2), [0.01, 0.01, 0.012])];
    for (let i = 0; i < 6; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = rng.range(6, 9);
        p.push(part(new THREE.DodecahedronGeometry(rng.range(0.3, 0.8), 0), STONE, 0, M(Math.cos(a) * r, rng.range(-9, 4), Math.sin(a) * r, rng.range(0, 3), rng.range(0, 3), 0)));
    }
    const g = merge(p);
    g.computeBoundingSphere();
    return g;
}

/** A comet nucleus of radius ~R: lumpy dirty snow with dark crusts. */
export function cometNucleus(seed: number, R: number, detail: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const g = asteroidGeometry(rng.int(1, 1 << 30), detail, 0);
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const col = g.getAttribute("color") as THREE.BufferAttribute;
    const fl = g.getAttribute("aFleck") as THREE.BufferAttribute;
    const nSeed = rng.int(1, 1 << 20);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).normalize();
        const k = 0.5 + 0.5 * fbm3(v.x * 2.6, v.y * 2.6, v.z * 2.6, nSeed, 4);
        const snow = Math.min(1, Math.max(0, (k - 0.38) * 3));
        col.setXYZ(i, 0.09 + 0.55 * snow, 0.095 + 0.62 * snow, 0.11 + 0.7 * snow);
        fl.setX(i, 0);
    }
    g.scale(R, R, R);
    g.computeBoundingSphere();
    return g;
}

/** Direction (local) of the gear-shaped crater on Ferris's moon: towards the track and the ship. */
export const GEAR_CRATER: readonly [number, number, number] = [0.62, 0.22, 0.75];

/**
 * Ferris's moon: a round, cratered planetoid of radius 1, in rust-red regolith (a nod to Rust) with
 * darker maria and pale crater rims, and one crater shaped like a gear (8 teeth) facing GEAR_CRATER.
 */
export function planetoid(seed: number, detail: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const ico = new THREE.IcosahedronGeometry(1, detail);
    ico.deleteAttribute("normal");
    ico.deleteAttribute("uv");
    // Indexed (shared vertices): smooth normals.
    const g = mergeVertices(ico);
    ico.dispose();
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const n = pos.count;
    const nSeed = rng.int(1, 1 << 20);
    const craters: { d: THREE.Vector3; size: number }[] = [];
    for (let i = 0; i < 14; i++) craters.push({ d: unit(rng, new THREE.Vector3()), size: rng.range(0.08, 0.32) });
    // The gear crater's frame: its axis and two tangents (the teeth's angle is measured in them).
    const gd = new THREE.Vector3(GEAR_CRATER[0], GEAR_CRATER[1], GEAR_CRATER[2]).normalize();
    const ge1 = new THREE.Vector3().crossVectors(gd, UP).normalize();
    const ge2 = new THREE.Vector3().crossVectors(gd, ge1);
    const GEAR = 0.36;
    const col = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).normalize();
        let r = 1 + 0.03 * fbm3(v.x * 3, v.y * 3, v.z * 3, nSeed, 3);
        let shade = 1;
        for (const c of craters) {
            const t = Math.acos(Math.max(-1, Math.min(1, v.dot(c.d)))) / c.size;
            if (t < 1) {
                r -= 0.05 * c.size * (1 - t * t);
                shade *= 0.62 + 0.38 * t;
            } else if (t < 1.3) shade *= 1.22;
        }
        // Gear crater: a crater whose rim has 8 teeth, with a hub in the middle.
        {
            const a = Math.acos(Math.max(-1, Math.min(1, v.dot(gd))));
            const th = Math.atan2(v.dot(ge2), v.dot(ge1));
            const teeth = Math.min(1, Math.max(0, (Math.cos(th * 8) + 0.15) * 3));
            const edge = GEAR * (0.8 + 0.2 * teeth);
            const t = a / edge;
            if (t < 1) {
                const hub = a < GEAR * 0.22 ? 1 : 0;
                r -= hub ? 0.004 : 0.022;
                shade *= hub ? 0.95 : 0.5;
            } else if (t < 1.15) shade *= 1.35;
        }
        const maria = 0.5 + 0.5 * fbm3(v.x * 1.7 + 5, v.y * 1.7, v.z * 1.7, nSeed + 1, 3);
        const tone = shade * (0.6 + 0.55 * maria);
        col[i * 3] = 0.48 * tone;
        col[i * 3 + 1] = 0.16 * tone;
        col[i * 3 + 2] = 0.07 * tone;
        pos.setXYZ(i, v.x * r, v.y * r, v.z * r);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aFleck", new THREE.BufferAttribute(new Float32Array(n), 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
}

// ── Ferris, the Rust crab (easter egg) ───────────────────────────────────────────────────────────
// Ferris is the unofficial mascot of Rust (by Karen Rustad Tölva, public domain / CC0). Built here
// from primitives, about 5 u wide: local x right, y up, z towards the viewer, feet at y = 0.

/**
 * Ferris orange and its darker shade (linear). The mascot's #F74C00 / #A52B00, lifted a little so they
 * still read as orange (not red) once lit by a sector sun and tone mapped.
 */
export const FERRIS_ORANGE: RGB = [1, 0.2, 0.01];
const FERRIS_DARK: RGB = [0.42, 0.055, 0];
/** Shoulder pivots of the two claws (local, feet at y = 0). */
export const FERRIS_SHOULDER: readonly [number, number, number] = [1.2, 1.75, 0.5];
const BODY_Y = 1.3;

/** Ferris's body: shell with its spiky rim, eye stalks and eyes, smile, six legs. */
export function ferrisBody(segments: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    const glow = 0.2; // a faint self-glow so the orange reads against dark space
    const seg = segments;
    // Shell: a domed top half, a flatter darker underside.
    p.push(part(new THREE.SphereGeometry(1, seg, seg / 2, 0, Math.PI * 2, 0, Math.PI / 2), FERRIS_ORANGE, glow, M(0, BODY_Y, 0, 0, 0, 0, 1.6, 1.0, 1.15)));
    p.push(part(new THREE.SphereGeometry(1, seg, seg / 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), FERRIS_DARK, glow, M(0, BODY_Y, 0, 0, 0, 0, 1.6, 0.45, 1.15)));
    // The spiky rim along the top of the shell (Ferris's jagged outline).
    for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.1 + 0.8 * (i / 8));
        const ex = Math.cos(a) * 1.5;
        const ey = Math.sin(a) * 0.92;
        qR.setFromUnitVectors(UP, vD.set(Math.cos(a), Math.sin(a) * 1.1, -0.25).normalize());
        mR.compose(vA.set(ex, BODY_Y + ey, -0.2), qR, vB.set(1, 1, 1));
        p.push(part(new THREE.ConeGeometry(0.26, 0.62, 6), FERRIS_ORANGE, glow, mR));
    }
    // Eye stalks, glossy black eyes with white highlights.
    for (const sx of [-1, 1]) {
        p.push(rod(sx * 0.45, BODY_Y + 0.75, 0.55, sx * 0.5, BODY_Y + 1.35, 0.62, 0.08, FERRIS_DARK, glow));
        p.push(part(new THREE.SphereGeometry(0.3, 12, 8), [0.012, 0.01, 0.012], 0, M(sx * 0.5, BODY_Y + 1.5, 0.65)));
        p.push(part(new THREE.SphereGeometry(0.09, 8, 6), [1, 1, 1], 1, M(sx * 0.5 + 0.1, BODY_Y + 1.6, 0.92)));
    }
    // The smile.
    p.push(part(new THREE.TorusGeometry(0.34, 0.06, 6, 14, Math.PI), [0.05, 0.005, 0], 0, M(0, BODY_Y + 0.42, 1.08, -0.25, 0, Math.PI)));
    // Six legs, two segments each, out and down to the ground.
    for (const sx of [-1, 1]) {
        for (const z of [0.55, 0, -0.55]) {
            const hx = sx * 1.3;
            const kx = sx * 2.05;
            const fx = sx * 2.35;
            p.push(rod(hx, BODY_Y - 0.1, z, kx, BODY_Y + 0.35, z * 1.3, 0.12, FERRIS_DARK, glow));
            p.push(rod(kx, BODY_Y + 0.35, z * 1.3, fx, 0.05, z * 1.45, 0.1, FERRIS_ORANGE, glow));
        }
    }
    return merge(p);
}

/**
 * One of Ferris's raised claws (side +1 right, -1 left), its shoulder at the origin: arm up and out,
 * a big rounded pincer open at the top. The view rotates it about z to wave.
 */
export function ferrisClaw(side: 1 | -1, segments: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    const glow = 0.2;
    const s = side;
    p.push(rod(0, 0, 0, s * 0.55, 0.75, 0.1, 0.13, FERRIS_DARK, glow));
    p.push(rod(s * 0.55, 0.75, 0.1, s * 0.85, 1.6, 0.15, 0.12, FERRIS_ORANGE, glow));
    // Pincer: a big lobe and a smaller movable finger, the gap between them pointing up.
    p.push(part(new THREE.SphereGeometry(1, segments, segments / 2), FERRIS_ORANGE, glow, M(s * 1.05, 2.15, 0.15, 0, 0, s * -0.35, 0.42, 0.62, 0.3)));
    p.push(part(new THREE.SphereGeometry(1, segments, segments / 2), FERRIS_ORANGE, glow, M(s * 0.55, 2.35, 0.15, 0, 0, s * 0.45, 0.2, 0.45, 0.22)));
    return merge(p);
}

/**
 * The flag planted on Ferris's moon, its foot at the origin, about 5 u tall: a pole with a gold knob
 * and a Rust-orange cloth (facing +z) carrying a dark gear.
 */
export function ferrisFlag(): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    p.push(rod(0, 0, 0, 0, 5, 0, 0.07, [0.7, 0.7, 0.72]));
    p.push(part(new THREE.SphereGeometry(0.16, 8, 6), GOLD, 0.4, M(0, 5.05, 0)));
    p.push(part(new THREE.BoxGeometry(2.6, 1.6, 0.06), FERRIS_ORANGE, 0.25, M(1.35, 4.1, 0)));
    // The gear: a ring with eight teeth and a hub, printed on both faces.
    for (const z of [0.045, -0.045]) {
        p.push(part(new THREE.TorusGeometry(0.42, 0.11, 6, 20), [0.03, 0.02, 0.02], 0, M(1.35, 4.1, z)));
        p.push(part(new THREE.CircleGeometry(0.13, 10), [0.03, 0.02, 0.02], 0, M(1.35, 4.1, z * 1.05, 0, z < 0 ? Math.PI : 0, 0)));
        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            p.push(part(new THREE.BoxGeometry(0.17, 0.2, 0.02), [0.03, 0.02, 0.02], 0, M(1.35 + Math.cos(a) * 0.56, 4.1 + Math.sin(a) * 0.56, z, 0, 0, a + Math.PI / 2)));
        }
    }
    return merge(p);
}

// ── Jellyfish (nebula creature) ──────────────────────────────────────────────────────────────────

/**
 * A jellyfish-like creature, bell radius 1 (top at y = 1), tentacles hanging to about y = -4.5. Plain
 * attributes for its own additive shader: position, normal, aPart (0 bell, 1 tentacle, 2 frilled arm,
 * 3 inner glow) and aT (0 at the root, 1 at the tip of a tentacle; 0..1 down the bell).
 */
export function jellyfish(seed: number, tentacles: number): THREE.BufferGeometry {
    const rng = mulberry32(seed);
    const parts: THREE.BufferGeometry[] = [];
    const tag = (g: THREE.BufferGeometry, kind: number, tOf: (y: number) => number): THREE.BufferGeometry => {
        const ng = g.index ? g.toNonIndexed() : g;
        if (ng !== g) g.dispose();
        ng.deleteAttribute("uv");
        const pos = ng.getAttribute("position");
        const n = pos.count;
        const kindA = new Float32Array(n).fill(kind);
        const tA = new Float32Array(n);
        for (let i = 0; i < n; i++) tA[i] = tOf(pos.getY(i));
        ng.setAttribute("aPart", new THREE.BufferAttribute(kindA, 1));
        ng.setAttribute("aT", new THREE.BufferAttribute(tA, 1));
        return ng;
    };
    // Bell: a dome down to a little below its equator.
    parts.push(tag(new THREE.SphereGeometry(1, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), 0, (y) => 1 - (y + 0.31) / 1.31));
    parts.push(tag(new THREE.SphereGeometry(0.5, 16, 10), 3, () => 0).translate(0, 0.35, 0));
    // Tentacles from the rim.
    for (let i = 0; i < tentacles; i++) {
        const a = (i / tentacles) * Math.PI * 2 + rng.range(-0.1, 0.1);
        const L = rng.range(2.8, 4.4);
        const g = new THREE.CylinderGeometry(0.035, 0.012, 1, 4, 22, true);
        g.translate(0, -0.5, 0);
        g.scale(1, L, 1);
        const t = tag(g, 1, (y) => -y / L);
        t.translate(Math.cos(a) * 0.86, -0.28, Math.sin(a) * 0.86);
        parts.push(t);
    }
    // Frilled oral arms in the middle.
    for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const L = rng.range(1.8, 2.6);
        const g = new THREE.CylinderGeometry(0.12, 0.04, 1, 5, 18, true);
        g.translate(0, -0.5, 0);
        g.scale(1, L, 1);
        const t = tag(g, 2, (y) => -y / L);
        t.translate(Math.cos(a) * 0.22, -0.1, Math.sin(a) * 0.22);
        parts.push(t);
    }
    const g = mergeGeometries(parts, false);
    for (const q of parts) q.dispose();
    if (!g) throw new Error("voyage geometry: jellyfish merge failed");
    g.computeBoundingSphere();
    return g;
}

// ── The Haskell logo (easter egg) ────────────────────────────────────────────────────────────────

/** The classic Haskell palette (sRGB #453a62, #5e5086, #8f4e8b) in linear RGB. */
export const HASKELL_DARK: RGB = [0.0595, 0.0423, 0.1221];
export const HASKELL_MID: RGB = [0.1119, 0.0823, 0.2384];
export const HASKELL_LIGHT: RGB = [0.2747, 0.0762, 0.2582];

/**
 * The Haskell logo (the ">" chevron, the lambda and the two bars of >>=, from its 17 x 12 drawing),
 * centred, 1 u per drawing unit, in the xy plane facing +z, in front of a deep violet disc of radius
 * `disc` (drawing units; 0 for none) with a pale lavender rim `rim` wide. Attributes: position and
 * color (linear RGB; the shader scales them). The logo's palette is multiplied by `glow` so it shines
 * out of the dark disc.
 */
export function haskellLogo(disc: number, rim: number, glow: number): THREE.BufferGeometry {
    // Drawing coordinates: x right, y DOWN, 17 x 12. Flipped to y up and centred below.
    const shapes: { pts: number[]; col: RGB }[] = [
        { pts: [0, 12, 4, 6, 0, 0, 3, 0, 7, 6, 3, 12], col: HASKELL_DARK },
        { pts: [4, 12, 8, 6, 4, 0, 7, 0, 15, 12, 12, 12, 9.5, 8.25, 7, 12], col: HASKELL_MID },
        { pts: [13.6667, 8.5, 12.3333, 6.5, 17, 6.5, 17, 8.5], col: HASKELL_LIGHT },
        { pts: [11.6667, 5.5, 10.3333, 3.5, 17, 3.5, 17, 5.5], col: HASKELL_LIGHT },
    ];
    const parts: THREE.BufferGeometry[] = [];
    const colour = (g: THREE.BufferGeometry, c: RGB, k: number): THREE.BufferGeometry => {
        const ng = g.index ? g.toNonIndexed() : g;
        if (ng !== g) g.dispose();
        for (const a of ["uv", "normal"]) ng.deleteAttribute(a);
        const n = ng.getAttribute("position").count;
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) col.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
        ng.setAttribute("color", new THREE.BufferAttribute(col, 3));
        return ng;
    };
    if (disc > 0) {
        parts.push(colour(new THREE.CircleGeometry(disc, 48), [0.03, 0.012, 0.07], 1));
        if (rim > 0) parts.push(colour(new THREE.RingGeometry(disc, disc + rim, 48, 1), [0.78, 0.66, 1], 1).translate(0, 0, 0.02));
    }
    for (const s of shapes) {
        const sh = new THREE.Shape();
        for (let i = 0; i < s.pts.length; i += 2) {
            const x = s.pts[i] - 8.5;
            const y = 6 - s.pts[i + 1];
            if (i === 0) sh.moveTo(x, y);
            else sh.lineTo(x, y);
        }
        sh.closePath();
        const g = colour(new THREE.ShapeGeometry(sh), s.col, glow);
        g.translate(0, 0, 0.05);
        parts.push(g);
    }
    const g = mergeGeometries(parts, false);
    for (const q of parts) q.dispose();
    if (!g) throw new Error("voyage geometry: logo merge failed");
    g.computeBoundingSphere();
    return g;
}

// ── The Go gopher, adrift in a space suit (easter egg) ────────────────────────────────────────────
// A tribute to the Go gopher (designed by Renée French, CC BY 4.0), built from primitives: about
// 4.5 units from feet to ears, local x right, y up, z towards the viewer, centred near the belly.
// Go is the back end of the portfolio's 3D game project.

/** Gopher blue and tan (linear): the mascot's light cyan and its hands / feet / snout. */
export const GOPHER_BLUE: RGB = [0.13, 0.6, 0.76];
const GOPHER_TAN: RGB = [0.86, 0.58, 0.3];
const SUIT_WHITE: RGB = [0.86, 0.87, 0.9];
/** Pivot of the waving right arm (local). */
export const GOPHER_SHOULDER: readonly [number, number, number] = [1.15, 0.45, 0.25];

/** The gopher's body: tall round body, ears, big eyes, snout with buck teeth, feet, helmet rim, backpack. */
export function gopherBody(segments: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    const seg = segments;
    const glow = 0.14;
    p.push(part(new THREE.SphereGeometry(1, seg, seg / 2), GOPHER_BLUE, glow, M(0, 0.2, 0, 0, 0, 0, 1.35, 1.95, 1.2)));
    for (const sx of [-1, 1]) {
        // Ears, eyes (big, white, protruding), pupils looking a little inwards, a highlight.
        p.push(part(new THREE.SphereGeometry(0.32, 12, 8), GOPHER_BLUE, glow, M(sx * 0.95, 1.95, -0.1)));
        p.push(part(new THREE.SphereGeometry(0.56, 16, 12), [0.95, 0.95, 0.97], 0.35, M(sx * 0.56, 1.15, 0.8)));
        p.push(part(new THREE.SphereGeometry(0.21, 10, 8), [0.01, 0.01, 0.015], 0, M(sx * 0.44, 1.12, 1.3)));
        p.push(part(new THREE.SphereGeometry(0.06, 6, 4), [1, 1, 1], 1, M(sx * 0.48, 1.24, 1.48)));
        // Feet.
        p.push(part(new THREE.SphereGeometry(1, 12, 8), GOPHER_TAN, glow, M(sx * 0.62, -1.72, 0.35, 0, 0, 0, 0.4, 0.22, 0.52)));
    }
    // Snout, nose, two buck teeth.
    p.push(part(new THREE.SphereGeometry(1, 14, 10), GOPHER_TAN, glow, M(0, 0.55, 1.06, 0, 0, 0, 0.52, 0.32, 0.32)));
    p.push(part(new THREE.SphereGeometry(1, 10, 8), [0.03, 0.02, 0.02], 0, M(0, 0.78, 1.3, 0, 0, 0, 0.2, 0.12, 0.12)));
    p.push(part(new THREE.BoxGeometry(0.16, 0.26, 0.06), [0.97, 0.97, 0.95], 0.3, M(-0.09, 0.27, 1.32)));
    p.push(part(new THREE.BoxGeometry(0.16, 0.26, 0.06), [0.97, 0.97, 0.95], 0.3, M(0.09, 0.27, 1.32)));
    // Left arm, resting on the belly.
    p.push(part(new THREE.SphereGeometry(1, 12, 8), GOPHER_TAN, glow, M(-1.3, 0.05, 0.45, 0, 0, -0.5, 0.2, 0.48, 0.2)));
    // Space suit: the helmet's rim framing the face, a belt, a backpack with an antenna and a red light.
    p.push(part(new THREE.TorusGeometry(1.78, 0.1, 8, 44), SUIT_WHITE, 0.25, M(0, 0.85, 0.25)));
    p.push(part(new THREE.TorusGeometry(1.22, 0.12, 8, 36), SUIT_WHITE, 0.15, M(0, -0.85, 0, Math.PI / 2, 0, 0)));
    p.push(part(new THREE.BoxGeometry(1.5, 1.8, 0.6), SUIT_WHITE, 0.12, M(0, 0.3, -1.3)));
    p.push(rod(0.45, 1.2, -1.35, 0.62, 2.75, -1.45, 0.04, [0.7, 0.7, 0.72]));
    p.push(part(new THREE.SphereGeometry(0.12, 8, 6), [1, 0.15, 0.1], 1, M(0.62, 2.8, -1.45)));
    return merge(p);
}

/** The gopher's right arm (tan), its shoulder at the origin, raised to wave (the view rotates it about z). */
export function gopherArm(segments: number): THREE.BufferGeometry {
    return part(new THREE.SphereGeometry(1, segments / 2, segments / 4), GOPHER_TAN, 0.14, M(0.3, 0.55, 0, 0, 0, -0.5, 0.2, 0.55, 0.2));
}

// ── A whale carrying containers (easter egg) ─────────────────────────────────────────────────────
// A nod to the whale that carries containers (the portfolio is deployed with Docker Compose): a
// round blue whale, head to -x, with a stack of shipping containers on its back. About 9 units long,
// local x along the body, y up, z towards the viewer (it shows its side, like the logo).

export const WHALE_BLUE: RGB = [0.02, 0.26, 0.82];
const CONTAINER_LIGHT: RGB = [0.16, 0.48, 0.95];
const CONTAINER_PALE: RGB = [0.62, 0.78, 0.96];
/** Where the tail flukes hinge (local). */
export const WHALE_TAIL: readonly [number, number, number] = [4.1, 1.05, 0];

/** The whale's body, eyes and the stack of containers on its back. */
export function whaleBody(segments: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    const seg = segments;
    const glow = 0.12;
    // Body (flat-ish back, where the containers sit) and the tail stock curving up.
    p.push(part(new THREE.SphereGeometry(1, seg, seg / 2), WHALE_BLUE, glow, M(0, 0, 0, 0, 0, 0, 3.4, 1.3, 1.4)));
    p.push(part(new THREE.SphereGeometry(1, seg, seg / 2), WHALE_BLUE, glow, M(3.1, 0.45, 0, 0, 0, 0.55, 1.25, 0.5, 0.6)));
    // A paler belly line.
    p.push(part(new THREE.SphereGeometry(1, seg, seg / 2), [0.5, 0.68, 0.92], glow, M(-0.3, -0.55, 0, 0, 0, 0, 2.9, 0.75, 1.15)));
    for (const sz of [-1, 1]) {
        p.push(part(new THREE.SphereGeometry(0.24, 12, 8), [0.95, 0.95, 0.97], 0.5, M(-2.35, 0.2, sz * 1.02)));
        p.push(part(new THREE.SphereGeometry(0.11, 8, 6), [0.01, 0.01, 0.02], 0, M(-2.45, 0.2, sz * 1.22)));
        // Flippers.
        p.push(part(new THREE.SphereGeometry(1, 12, 8), WHALE_BLUE, glow, M(-1.1, -0.75, sz * 1.25, sz * 0.5, 0, -0.4, 0.75, 0.14, 0.38)));
    }
    // Containers: five on the deck, three above, one on top (alternating blues).
    const rows: [number, number, number][] = [
        [5, 1.32, 0.82],
        [3, 1.94, 0.82],
        [1, 2.56, 0.82],
    ];
    let k = 0;
    for (const [n, y, w] of rows) {
        for (let i = 0; i < n; i++) {
            const x = (i - (n - 1) / 2) * w - 0.3;
            const c = k++ % 2 ? CONTAINER_PALE : CONTAINER_LIGHT;
            p.push(part(new THREE.BoxGeometry(w * 0.9, 0.56, 1.1), c, 0.18, M(x, y, 0)));
            // Corrugation: two dark ribs on each long face.
            for (const sz of [-1, 1]) for (const dx of [-0.17, 0.17]) p.push(part(new THREE.BoxGeometry(0.05, 0.46, 0.02), [0.02, 0.08, 0.22], 0, M(x + dx, y, sz * 0.56)));
        }
    }
    return merge(p);
}

/** The tail flukes, hinged at the origin (the view flaps them about z). */
export function whaleTail(segments: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    for (const sz of [-1, 1]) p.push(part(new THREE.SphereGeometry(1, segments, segments / 2), WHALE_BLUE, 0.12, M(0.35, 0.15, sz * 0.7, 0, sz * 0.35, 0.3, 0.6, 0.12, 0.85)));
    return merge(p);
}
