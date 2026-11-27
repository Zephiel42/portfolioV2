// The flight of the Haskell comet (easter egg; pure, no three): once per voyage, in the comet tail, a
// small purple comet carrying the Haskell logo (HaskellComet.ts draws it) dives in out of the fog and
// plays around the track for a quarter of a minute, unlike anything else in the voyage: it darts
// forward and back, zig-zags, loops right around the track and changes its distance at random, then
// shoots off ahead into the fog.
//
// It is VIEW-ONLY: it never collides and is never closer than COMET_MIN_R to the centre line, so it
// always stays outside the flyable disc. Its motion is a pure function of the voyage time (layered
// value noise at unrelated rates plus sharp triangle-wave jinks), relative to the ship's arc length
// paceS(t): the same at every frame rate, after a jump or a Retry, and its past positions (its tail)
// are just the same function at earlier times. Allocation free.

import { TRACK_RADIUS } from "../sim/constants";
import { paceS } from "../sim/track";
import { valueNoise3 } from "./noise";

/** Voyage time window of the comet (s): the comets sector runs from 122 to 152 s. */
export const COMET_T0 = 126;
export const COMET_T1 = 142;
/** Distance range from the centre line (u): always outside the flyable disc. */
export const COMET_MIN_R = TRACK_RADIUS + 5;
export const COMET_MAX_R = 30;
/** Closest it comes ahead of the ship (u): in front of the camera, never on top of the ship. */
export const COMET_MIN_AHEAD = 34;
/** How far ahead it enters from and leaves to (u): beyond the fog. */
export const COMET_FAR = 300;
/** Entry dive and exit dash durations (s). */
const ENTRY = 1.6;
const EXIT = 1.8;

export interface CometPose {
    /** Inside the comet's window (the other fields are meaningful). */
    active: boolean;
    /** Arc length of the comet (u) and how far ahead of the ship that is (u). */
    s: number;
    ahead: number;
    /** Polar position in the cross-section at s: angle (rad, 0 = right, pi/2 = up) and radius (u). */
    angle: number;
    radius: number;
    /** Cross-section position (u). */
    x: number;
    y: number;
    /** Opacity of its glows 0..1 (fades in and out at the ends of the window). */
    fade: number;
}

export const newCometPose = (): CometPose => ({ active: false, s: 0, ahead: 0, angle: 0, radius: 0, x: 0, y: 0, fade: 0 });

/** 1D value noise in [-1, 1] (a line through the 3D noise). */
const n1 = (x: number, seed: number): number => valueNoise3(x, 0.37, 0.71, seed);

/** Sharp triangle wave in [-1, 1], period 1: the sudden zig-zags. */
const tri = (x: number): number => 1 - 4 * Math.abs(x - Math.floor(x) - 0.5);

const smooth = (e0: number, e1: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
};

/**
 * The comet at voyage time t. `calm` (reduced motion) softens the fast jinks but keeps the play.
 * Writes out and returns it; out.active is false outside [COMET_T0, COMET_T1].
 */
export function cometPose(t: number, out: CometPose, calm = false): CometPose {
    out.active = t >= COMET_T0 && t <= COMET_T1;
    const fast = calm ? 0.4 : 1;
    // Around the track: big wandering swings (full loops), quick wobbles and hard zig-zags.
    const angle = 1.1 + 9 * n1(t * 0.31, 13) + 1.6 * fast * n1(t * 1.7, 14) + 0.6 * fast * tri(t * 0.93);
    // Distance from the centre line: in and out, never into the disc.
    let radius = 18 + 8 * n1(t * 0.8, 15) + 3.5 * fast * tri(t * 1.37 + 0.3);
    radius = radius < COMET_MIN_R ? COMET_MIN_R : radius > COMET_MAX_R ? COMET_MAX_R : radius;
    // Distance ahead: slow surges and fast darts, clamped in front of the camera. Below the track it
    // keeps further ahead: close and low, it would hide right behind the ship on screen.
    let ahead = 88 + 44 * n1(t * 0.55, 11) + 18 * fast * n1(t * 2.3, 12) + 9 * fast * tri(t * 0.7 + 0.2);
    const low = -Math.sin(angle);
    if (low > 0) ahead += 40 * low;
    if (ahead < COMET_MIN_AHEAD) ahead = COMET_MIN_AHEAD + (COMET_MIN_AHEAD - ahead) * 0.3;
    // Entry dive out of the fog, exit dash into it.
    const e = smooth(COMET_T0, COMET_T0 + ENTRY, t);
    ahead = COMET_FAR + (ahead - COMET_FAR) * e;
    const x = Math.min(1, Math.max(0, (t - (COMET_T1 - EXIT)) / EXIT));
    ahead += (COMET_FAR + 60) * x * x * x;
    out.ahead = ahead;
    out.s = paceS(t) + ahead;
    out.angle = angle;
    out.radius = radius;
    out.x = Math.cos(angle) * radius;
    out.y = Math.sin(angle) * radius;
    out.fade = out.active ? smooth(COMET_T0, COMET_T0 + 0.5, t) * (1 - smooth(COMET_T1 - 0.4, COMET_T1, t)) : 0;
    return out;
}
