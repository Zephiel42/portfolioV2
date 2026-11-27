// Every gameplay number of the "Voyage" flight game in one place (pure data: no three, no DOM).
// The simulation, the fairness tests, the view and the host all read these values directly, so a
// tuning change here moves everything together.
//
// Units: u (world units; the ship model is ~2.3 u long), s (seconds). Cross-section coordinates
// (x, y) are in the track frame (x = right, y = up), origin on the centre line.

/** Marker string: scripts/check-bundle.mjs fails if it shows up in the entry or Home chunk. */
export const VOYAGE_BUILD_TAG = "cube-voyage-v1";

/** Fixed simulation step (s). */
export const DT = 1 / 60;

/** Seed of the curated voyage (the same every run unless ?seed= overrides it). */
export const DEFAULT_SEED = 7;

// ── Track and ship ───────────────────────────────────────────────────────────────────────────────

/** Radius of the flyable disc around the centre line (u). Beyond it is scenery (never collides). */
export const TRACK_RADIUS = 7;
/** The ship's collision sphere (u). */
export const SHIP_RADIUS = 0.85;
/** The ship's centre is clamped to this radius (TRACK_RADIUS - SHIP_RADIUS). */
export const SHIP_LIMIT = TRACK_RADIUS - SHIP_RADIUS;
/** Width of the soft band inside SHIP_LIMIT where outward speed fades to 0 (u). */
export const EDGE_SOFT = 1;

/** Cross-section steering limits: speed (u/s) and acceleration (u/s^2). */
export const SHIP_MAX_SPEED = 16;
export const SHIP_MAX_ACCEL = 60;
/** "target" mode: natural frequency of the critically damped follow (rad/s). */
export const SHIP_FOLLOW = 8.5;
/** "axis" / "none" modes: rate at which the velocity reaches the commanded one (1/s). */
export const SHIP_RESPONSE = 9;
/** Visual hints: max bank / pitch (rad) and their smoothing rate (1/s). */
export const SHIP_BANK_MAX = 0.6;
export const SHIP_PITCH_MAX = 0.32;
export const SHIP_TILT_RATE = 7;

// ── Hazards, pickups, score ──────────────────────────────────────────────────────────────────────

export const MAX_SHIELDS = 3;
/** Invulnerability after a hit (s); the view flickers the ship meanwhile. */
export const INVULN_TIME = 1.5;
/** An obstacle passing within this gap of the ship's surface without a hit is a near miss (u). */
export const NEAR_MISS = 1.2;

/** A pickup is collected when the ship passes it within this lateral distance (centre to centre, u). */
export const PICKUP_RADIUS = 1.3;
/** Magnet: duration (s), lateral reach (u) and how far ahead it starts pulling crystals (u). */
export const MAGNET_TIME = 8;
export const MAGNET_RADIUS = 7;
export const MAGNET_AHEAD = 32;

export const CRYSTAL_SCORE = 10;
/** Score for a shield picked up while the shields are already full. */
export const SHIELD_FULL_SCORE = 50;
export const NEAR_MISS_SCORE = 5;
export const COMPLETE_BONUS = 500;
/** Bonus per shield left when the voyage completes. */
export const SHIELD_BONUS = 100;

/** Stars (complete runs only): crystal ratio and max hits for 2 and 3 stars. */
export const STARS_2 = { crystals: 0.6, hits: 1 } as const;
export const STARS_3 = { crystals: 0.85, hits: 0 } as const;

// ── View window ──────────────────────────────────────────────────────────────────────────────────

/** How far ahead of the ship the view shows obstacles and pickups (u); the fog ends there. */
export const VIEW_AHEAD = 260;
/** How far behind the ship the view keeps them (u). */
export const VIEW_BEHIND = 30;

/** Size of the pooled event array (events of one step). */
export const MAX_EVENTS = 32;
