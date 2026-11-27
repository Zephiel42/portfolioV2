// "Voyage": the space flight game launched from the cube's spaceship. Shared CONTRACT between the
// simulation (sim/), the renderer (view/), the controller (host/), the audio (audio/) and the React
// overlay (ui/). Pure data: no three.js, no DOM. Changing a type here is a cross-team change.
//
// The ship flies a predefined 3D track at a predefined pace (it cannot speed up or slow down): the
// arc length reached at voyage time t is always paceS(t). The player only moves the ship inside the
// track's cross-section, a disc of radius TRACK_RADIUS around the centre line, to dodge obstacles
// and catch pickups. A voyage lasts about 3 minutes, crosses six sectors and ends at the arrival gate.
//
// Units: u (world units; the ship model is ~2.3 u long), s (seconds). Cross-section coordinates
// (x, y) are in the track frame: x = right, y = up, origin on the centre line.

// ── Track ────────────────────────────────────────────────────────────────────────────────────────

/** Position and orthonormal frame of the track at an arc length (rotation-minimizing frame). */
export interface TrackFrame {
    /** Centre-line position. */
    px: number;
    py: number;
    pz: number;
    /** Tangent: flight direction. */
    tx: number;
    ty: number;
    tz: number;
    /** Right vector (cross-section x axis). */
    rx: number;
    ry: number;
    rz: number;
    /** Up vector (cross-section y axis). */
    ux: number;
    uy: number;
    uz: number;
}

export interface Track {
    /** Total arc length (u). Frames past the ends are extrapolated along the end tangent. */
    readonly length: number;
    /** Writes the frame at arc length s into `out` and returns it. Allocation free. */
    frameAt(s: number, out: TrackFrame): TrackFrame;
}

// ── Voyage plan (generated once from a seed; immutable) ──────────────────────────────────────────

export type SectorId = "departure" | "nebula" | "belt" | "wreck" | "comets" | "arrival";

export interface SectorDef {
    readonly id: SectorId;
    /** Voyage time range (s). */
    readonly t0: number;
    readonly t1: number;
    /** Arc-length range (u): paceS(t0) .. paceS(t1). */
    readonly s0: number;
    readonly s1: number;
}

/**
 * rock    small / medium asteroid (static, tumbling)
 * boulder big asteroid (static, slow tumble)
 * meteor  burning rock crossing the track (moves in the cross-section; glowing trail)
 * debris  spinning wreck part: hull panel, satellite, girder chunk (may drift slowly)
 * beam    long girder across part of the track (capsule collider in the cross-section)
 * ice     comet ice chunk (drifts; icy, translucent look)
 */
export type ObstacleKind = "rock" | "boulder" | "meteor" | "debris" | "beam" | "ice";

export interface Obstacle {
    /** Index in Voyage.obstacles. */
    readonly id: number;
    readonly kind: ObstacleKind;
    /** Arc length of the obstacle's centre (u). */
    readonly s: number;
    /** Cross-section position at voyage time tRef (u). */
    readonly x: number;
    readonly y: number;
    /** Cross-section drift (u/s); 0 for static obstacles. Position at time t: x + vx * (t - tRef). */
    readonly vx: number;
    readonly vy: number;
    /** Voyage time when the ship reaches `s` (= paceTime(s)): the hazard is exactly at (x, y) then. */
    readonly tRef: number;
    /** Collision radius (u); for a beam its half thickness. The mesh may be a little larger. */
    readonly r: number;
    /** Beam only: half length (u) and angle in the cross-section (rad, 0 = along x). 0 otherwise. */
    readonly len: number;
    readonly angle: number;
    /** Visual only: shape variant seed and tumble speed (rad/s). */
    readonly seed: number;
    readonly spin: number;
}

/**
 * crystal  score (+CRYSTAL_SCORE); laid out in trails that hint at the safe line
 * shield   restores one shield (score instead when already full)
 * magnet   pulls nearby crystals towards the ship for MAGNET_TIME seconds
 */
export type PickupKind = "crystal" | "shield" | "magnet";

export interface Pickup {
    /** Index in Voyage.pickups. */
    readonly id: number;
    readonly kind: PickupKind;
    readonly s: number;
    readonly x: number;
    readonly y: number;
}

export interface Voyage {
    readonly seed: number;
    /** Nominal duration (s), ~180. The ship reaches the gate at gateT. */
    readonly duration: number;
    readonly sectors: readonly SectorDef[];
    /** Sorted by s. */
    readonly obstacles: readonly Obstacle[];
    /** Sorted by s. */
    readonly pickups: readonly Pickup[];
    /** Arrival gate (a ring the ship flies through at the end): arc length and time. */
    readonly gateS: number;
    readonly gateT: number;
    /** Number of crystals in the voyage (for the result screen). */
    readonly crystalsTotal: number;
}

// ── Live simulation ──────────────────────────────────────────────────────────────────────────────

/**
 * Steering command for one fixed step.
 *   none    no input: the ship coasts to a stop where it is
 *   target  steer towards (tx, ty), normalized cross-section position (-1..1 on each axis; clamped
 *           to the unit disc): pointer / touch
 *   axis    velocity command (ax, ay) in -1..1: keyboard / gamepad
 */
export interface SimInput {
    mode: "none" | "target" | "axis";
    tx: number;
    ty: number;
    ax: number;
    ay: number;
}

export interface ShipState {
    /** Cross-section position (u) and velocity (u/s). */
    x: number;
    y: number;
    vx: number;
    vy: number;
    /** Visual hints derived from the motion (rad): roll into turns, pitch with vertical moves. */
    bank: number;
    pitch: number;
}

export type VoyagePhase = "flying" | "destroyed" | "complete";

export type SimEventType =
    /** id = sector index */
    | "sector"
    /** id = obstacle id, value = shields left */
    | "hit"
    /** id = obstacle id, value = distance to its surface (u) */
    | "nearMiss"
    /** id = pickup id, value = PickupKind index in PICKUP_KINDS */
    | "pickup"
    /** the magnet ran out */
    | "magnetEnd"
    /** ship passed through the arrival gate (value = 1) */
    | "gate"
    /** shields gone: phase -> "destroyed" */
    | "destroyed"
    /** voyage finished: phase -> "complete" */
    | "complete";

/** Pooled, mutable event (the sim reuses these objects: copy what you keep). */
export interface SimEvent {
    type: SimEventType;
    id: number;
    value: number;
}

export const PICKUP_KINDS: readonly PickupKind[] = ["crystal", "shield", "magnet"];

export interface Sim {
    readonly voyage: Voyage;
    readonly track: Track;
    phase: VoyagePhase;
    /** Voyage time (s) and arc length reached (u): s === paceS(t) always. */
    t: number;
    s: number;
    /** Current pace (u/s). */
    speed: number;
    /** Current sector index. */
    sector: number;
    readonly ship: ShipState;
    shields: number;
    readonly maxShields: number;
    /** Seconds of invulnerability left after a hit. */
    invuln: number;
    /** Seconds of magnet left. */
    magnet: number;
    score: number;
    crystals: number;
    nearMisses: number;
    hits: number;
    /** Per pickup: 1 once collected. */
    readonly collected: Uint8Array;
    /** Per obstacle: 1 once it hit the ship (the view shatters it). */
    readonly struck: Uint8Array;
    /** Per pickup: live cross-section position (a magnet pulls crystals; otherwise the plan's x, y). */
    readonly pickupX: Float32Array;
    readonly pickupY: Float32Array;
    /** Index of the first obstacle / pickup not yet behind the ship's window (monotonic). */
    obsLo: number;
    pickLo: number;
    /** Events of the LAST step: events[0 .. nEvents-1]. */
    readonly events: SimEvent[];
    nEvents: number;
}

/** End-of-run figures (result screen, best score). */
export interface VoyageResult {
    complete: boolean;
    /** 0..1 along the voyage. */
    progress: number;
    score: number;
    crystals: number;
    crystalsTotal: number;
    nearMisses: number;
    hits: number;
    shields: number;
    /** Voyage time flown (s). */
    time: number;
    /** 0..3 (0 when not complete). */
    stars: number;
}
