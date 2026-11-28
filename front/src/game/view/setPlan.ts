// Where the view-only set pieces of a voyage sit (pure, no three): the "fantastic stuff" beyond the
// track (SetPieces.ts draws it) and the Ferris easter egg. None of it ever collides: every piece is a
// bounding sphere kept CLEARANCE u outside the flyable disc, against the whole nearby track (a curve
// can bring another stretch of it closer than the piece's own cross-section).
//
// Each piece is authored by the voyage time at which the ship passes it (so it lands in its sector
// whatever the seed) and a wanted offset in the track's cross-section there (x right, y up, u). If the
// offset is not clear of the track, the piece is pushed further out along the same direction.
//
//   departure  Ferris the Rust crab, waving from a little moon below and left of the track (easter
//              egg): off the flight lane, so the ship never hides him or his moon. Portrait screens
//              see far less to the sides, so they get their own placement (FERRIS_PORTRAIT): closer
//              in and lower, where a tall screen has room, so he is not cut by its left edge
//   nebula     three glowing jellyfish-like creatures adrift in the gas, an ancient stone ring the
//              track passes through (runes, a lambda keystone), a black monolith beside it
//   belt       two crystal-encrusted asteroids, and the Go gopher adrift in a space suit, waving
//              (easter egg)
//   wreck      two broken derelict cruisers (one bow-on, the other broadside, sparking at the break),
//              a dead satellite with its solar wings, a sheared segment of a ring station, and
//              drifting cargo containers (scatterContainers)
//   comets     an icy comet nucleus venting geysers (the Haskell comet is cometPath.ts)
//   arrival    a blue whale gliding past with shipping containers on its back (easter egg)
//
// Every function here runs once at load (no per-frame work).

import { TRACK_RADIUS } from "../sim/constants";
import { mulberry32 } from "../sim/rng";
import { newFrame, paceS } from "../sim/track";
import type { Track, TrackFrame, Voyage } from "../sim/types";

/** Smallest gap between a piece's bounding sphere and the flyable disc (u). */
export const CLEARANCE = 6;
/** Ferris (and his moon) may come closer: the crab's claws stay this far outside the disc (u). */
export const FERRIS_CLEARANCE = 2.5;

export type SetPieceId =
    | "ferris"
    | "jellyA"
    | "jellyB"
    | "jellyC"
    | "arch"
    | "monolith"
    | "crystalA"
    | "crystalB"
    | "gopher"
    | "cruiser"
    | "cruiserB"
    | "satellite"
    | "ringSegment"
    | "nucleus"
    | "whale";

export interface SetPieceSpec {
    readonly id: SetPieceId;
    /** Voyage time when the ship passes the piece (s). */
    readonly t: number;
    /** Wanted cross-section offset of the piece's centre (u). */
    readonly x: number;
    readonly y: number;
    /** Bounding radius of the piece (u). */
    readonly radius: number;
    /** Centred on the track (a ring the ship flies through): no clearance push. */
    readonly centred?: boolean;
}

/** Size of Ferris's moon (u) and of Ferris standing on top of it (feet to raised claws, u). */
export const MOON_R = 13;
export const FERRIS_H = 8;
/** Bounding radii of the gopher (about 9 u tall) and of the whale with its containers (about 28 u long). */
export const GOPHER_R = 6.5;
export const WHALE_R = 16;

export const SET_PIECES: readonly SetPieceSpec[] = [
    // Departure: the moon is below and left of the track (beside the ship on screen, not behind it),
    // Ferris stands on its top.
    { id: "ferris", t: 19, x: -(MOON_R + 14), y: -(MOON_R + 1), radius: MOON_R },
    // Nebula.
    { id: "jellyA", t: 33, x: -62, y: 70, radius: 40 },
    { id: "jellyB", t: 41, x: 92, y: 52, radius: 52 },
    { id: "jellyC", t: 53, x: -74, y: -34, radius: 34 },
    { id: "arch", t: 46, x: 0, y: 0, radius: 32, centred: true },
    { id: "monolith", t: 47.6, x: 24, y: -4, radius: 12 },
    // Belt.
    { id: "crystalA", t: 71, x: -56, y: 6, radius: 25 },
    { id: "crystalB", t: 83, x: 36, y: -22, radius: 16 },
    // The gopher: up and right of the lane, between the two crystal asteroids.
    { id: "gopher", t: 77, x: 17, y: 12, radius: GOPHER_R },
    // Wreck.
    // The hero wrecks, one at a time through the middle of the sector (the ship flies close past the
    // first one's flank), then the satellite and the ring segment between them.
    { id: "satellite", t: 96, x: -40, y: 26, radius: 27 },
    { id: "cruiser", t: 106, x: 58, y: 10, radius: 82 },
    { id: "ringSegment", t: 111, x: -52, y: -46, radius: 49 },
    { id: "cruiserB", t: 117, x: -70, y: 34, radius: 82 },
    // Comets.
    { id: "nucleus", t: 137, x: -52, y: 40, radius: 30 },
    // Arrival: the whale, up and left, showing its side (before the planet and the gate fill the view).
    { id: "whale", t: 160, x: -40, y: 20, radius: WHALE_R },
];

/**
 * Ferris on portrait screens (narrow horizontal field of view): his moon tucked in towards the lane
 * and lower, so moon and crab stay inside the frame while the ship approaches.
 */
export const FERRIS_PORTRAIT: SetPieceSpec = { id: "ferris", t: 19, x: -15, y: -(MOON_R + 11), radius: MOON_R };

export interface PlacedPiece {
    readonly id: SetPieceId;
    /** Voyage time when the ship passes it (s), its arc length (u) and final cross-section offset (u). */
    readonly t: number;
    readonly s: number;
    readonly x: number;
    readonly y: number;
    /** World position of its centre. */
    readonly px: number;
    readonly py: number;
    readonly pz: number;
    readonly radius: number;
    /** The track frame at s (the piece is oriented from it). */
    readonly frame: TrackFrame;
}

/**
 * Smallest distance (u) from the point to the track's centre line within `reach` u of arc length
 * around s, minus TRACK_RADIUS: the gap between the point and the flyable disc (negative inside).
 */
export function discGap(track: Track, x: number, y: number, z: number, s: number, reach: number, f: TrackFrame = newFrame()): number {
    let best = Infinity;
    const step = 3;
    for (let d = -reach; d <= reach; d += step) {
        track.frameAt(s + d, f);
        const dd = Math.hypot(x - f.px, y - f.py, z - f.pz);
        if (dd < best) best = dd;
    }
    return best - TRACK_RADIUS;
}

/** World position of the cross-section point (x, y) of frame f. */
function worldOf(f: TrackFrame, x: number, y: number, out: { x: number; y: number; z: number }): void {
    out.x = f.px + f.rx * x + f.ux * y;
    out.y = f.py + f.ry * x + f.uy * y;
    out.z = f.pz + f.rz * x + f.uz * y;
}

/** Place one piece: at its time's arc length, pushed out along its offset until it is clear. */
export function placePiece(track: Track, spec: SetPieceSpec, clearance = CLEARANCE): PlacedPiece {
    const s = paceS(spec.t);
    const frame = track.frameAt(s, newFrame());
    let x = spec.x;
    let y = spec.y;
    const p = { x: 0, y: 0, z: 0 };
    worldOf(frame, x, y, p);
    if (!spec.centred) {
        const d = Math.hypot(x, y) || 1;
        const ux = x / d;
        const uy = y / d;
        const g = newFrame();
        const reach = 240 + spec.radius * 2;
        for (let i = 0; i < 80 && discGap(track, p.x, p.y, p.z, s, reach, g) - spec.radius < clearance; i++) {
            x += ux * 3;
            y += uy * 3;
            worldOf(frame, x, y, p);
        }
    }
    return { id: spec.id, t: spec.t, s, x, y, px: p.x, py: p.y, pz: p.z, radius: spec.radius, frame };
}

/** Every set piece of the voyage, in SET_PIECES order. */
export function planSetPieces(track: Track): PlacedPiece[] {
    return SET_PIECES.map((spec) => placePiece(track, spec, spec.id === "ferris" ? FERRIS_CLEARANCE : CLEARANCE));
}

/** Drifting cargo containers of the wreck field (structure of arrays, sorted by s). */
export interface ContainerField {
    readonly count: number;
    /** Arc length where each one is passed (u) and the voyage time then (s). */
    readonly s: Float64Array;
    readonly t: Float32Array;
    /** World position at time t (xyz), drift velocity (xyz, u/s). */
    readonly pos: Float32Array;
    readonly drift: Float32Array;
    /** Tumble axis (xyz unit), phase (rad), spin (rad/s). */
    readonly axis: Float32Array;
    readonly phase: Float32Array;
    readonly spin: Float32Array;
    /** Paint colour index (SetPieces' CONTAINER_PAINT). */
    readonly paint: Uint8Array;
}

/** Bounding radius of a cargo container (6.1 x 2.6 x 2.5 u box). */
export const CONTAINER_R = 3.7;
/** Containers drift at most this fast (u/s): their clearance margin covers the visible window. */
export const CONTAINER_DRIFT = 0.35;

/**
 * `n` cargo containers spread over the wreck sector, CLEARANCE + a drift margin outside the disc
 * (a few on purpose close to it, the others further out), deterministic for the voyage seed.
 */
export function scatterContainers(track: Track, voyage: Voyage, n: number): ContainerField {
    const rng = mulberry32(voyage.seed ^ 0xc0a7a1);
    const wreck = voyage.sectors[3];
    const f = newFrame();
    const g = newFrame();
    const items: { s: number; t: number; p: number[]; d: number[]; a: number[]; ph: number; sp: number; c: number }[] = [];
    const p = { x: 0, y: 0, z: 0 };
    for (let k = 0; k < n * 4 && items.length < n; k++) {
        const t = wreck.t0 + 2 + rng.next() * (wreck.t1 - wreck.t0 - 4);
        const s = paceS(t);
        track.frameAt(s, f);
        const a = rng.range(0, Math.PI * 2);
        const R = TRACK_RADIUS + CLEARANCE + CONTAINER_R + 6 + rng.next() ** 1.4 * 55;
        worldOf(f, Math.cos(a) * R, Math.sin(a) * R, p);
        // Drift of 10 s either way must stay clear too.
        if (discGap(track, p.x, p.y, p.z, s, 260, g) - CONTAINER_R - CONTAINER_DRIFT * 10 < CLEARANCE) continue;
        const az = rng.range(-1, 1);
        const aa = rng.range(0, Math.PI * 2);
        const ar = Math.sqrt(1 - az * az);
        const dz = rng.range(-1, 1);
        const da = rng.range(0, Math.PI * 2);
        const dr = Math.sqrt(1 - dz * dz);
        const dv = rng.range(0.1, 1) * CONTAINER_DRIFT;
        items.push({
            s,
            t,
            p: [p.x, p.y, p.z],
            d: [dr * Math.cos(da) * dv, dr * Math.sin(da) * dv, dz * dv],
            a: [ar * Math.cos(aa), ar * Math.sin(aa), az],
            ph: rng.range(0, Math.PI * 2),
            sp: rng.range(0.04, 0.22) * (rng.next() < 0.5 ? -1 : 1),
            c: rng.int(0, 255),
        });
    }
    items.sort((a, b) => a.s - b.s);
    const m = items.length;
    const out: ContainerField = {
        count: m,
        s: new Float64Array(m),
        t: new Float32Array(m),
        pos: new Float32Array(m * 3),
        drift: new Float32Array(m * 3),
        axis: new Float32Array(m * 3),
        phase: new Float32Array(m),
        spin: new Float32Array(m),
        paint: new Uint8Array(m),
    };
    items.forEach((it, i) => {
        out.s[i] = it.s;
        out.t[i] = it.t;
        out.pos.set(it.p, i * 3);
        out.drift.set(it.d, i * 3);
        out.axis.set(it.a, i * 3);
        out.phase[i] = it.ph;
        out.spin[i] = it.sp;
        out.paint[i] = it.c;
    });
    return out;
}
