// Chase camera and ship pose of the voyage, as pure math (no three): the view copies the results into
// its THREE.PerspectiveCamera and the ship's Object3D, and the tests check them directly.
//
// SHIP. The sim gives the ship's cross-section position (x, y) at arc length s. shipPath() adds the
// flight offsets of the host's timelines (in path space: ds along the track, dx / dy across it):
//   intro    (take-off arrival, k 0 -> 1) the ship swoops in from below and behind the camera
//   outro    (after the gate, k 0 -> 1)   it accelerates away into the gate's light
//   leaving  (landing start, k 0 -> 1)    it pulls up and away out of the top of the screen
// and its attitude: bank (roll into lateral moves), pitch, and a little yaw into the motion.
//
// CAMERA. It rides the track BACK u behind the ship and UP u above the centre line, following a
// spring-smoothed copy of the ship's cross-section position (a fraction of it, so the ship
// moves on screen but never leaves it), and looks AHEAD u down the track. Portrait screens get a
// longer, higher, more following rig and a wider vertical FOV so the disc still fits. The camera
// banks into the track's curves and a little with the ship, and its FOV breathes with the pace.
// Reduced motion: no FOV breathing or kick, half the roll, a softer spring.
// The spring is the exact solution of a critically damped oscillator, stable for any dt.

import { trackBend } from "../sim/track";
import type { Track, TrackFrame } from "../sim/types";

export type FlightMode = "play" | "intro" | "outro" | "leaving";

export interface Flight {
    mode: FlightMode;
    /** Progress of the flight timeline, 0..1. */
    k: number;
}

/** The ship in path space plus its attitude (rad). */
export interface ShipPath {
    s: number;
    x: number;
    y: number;
    /** Roll: > 0 rolls the right wing down. */
    roll: number;
    /** Pitch: > 0 nose up. */
    pitch: number;
    /** Yaw: > 0 nose to the left. */
    yaw: number;
}

export const newShipPath = (): ShipPath => ({ s: 0, x: 0, y: 0, roll: 0, pitch: 0, yaw: 0 });

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut3 = (v: number): number => 1 - (1 - clamp01(v)) ** 3;

/** How far the intro starts behind the ship (u): behind the camera, so the ship flies into view. */
export const INTRO_BACK = 15;

/**
 * Ship pose for the sim state (s, x, y, velocity, bank, pitch) and the current flight timeline.
 * `maxSpeed` normalises the lateral velocity for the yaw. Allocation free; returns out.
 */
export function shipPath(
    s: number,
    x: number,
    y: number,
    vx: number,
    bank: number,
    pitch: number,
    maxSpeed: number,
    flight: Readonly<Flight>,
    reducedMotion: boolean,
    out: ShipPath,
): ShipPath {
    out.s = s;
    out.x = x;
    out.y = y;
    out.roll = bank;
    out.pitch = pitch;
    out.yaw = -0.18 * (vx / maxSpeed);
    const k = clamp01(flight.k);
    switch (flight.mode) {
        case "intro": {
            if (reducedMotion) break;
            const e = easeOut3(k);
            const r = 1 - e;
            out.s -= INTRO_BACK * r;
            out.y -= 4 * r * r;
            out.roll += 0.9 * r * r;
            out.pitch += 0.25 * r;
            break;
        }
        case "outro":
            out.s += 4 * k + 140 * k * k * k;
            out.roll *= 1 - k;
            out.yaw *= 1 - k;
            break;
        case "leaving":
            out.s += 34 * k * k;
            out.y += 10 * k * k;
            out.pitch += 0.5 * k;
            break;
        default:
            break;
    }
    return out;
}

/** Camera pose in world space: position, look-at target, up (rolled) and vertical FOV (degrees). */
export interface CameraPose {
    px: number;
    py: number;
    pz: number;
    tx: number;
    ty: number;
    tz: number;
    ux: number;
    uy: number;
    uz: number;
    fov: number;
}

export const newCameraPose = (): CameraPose => ({ px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: -1, ux: 0, uy: 1, uz: 0, fov: 60 });

/** Rig geometry: landscape values, then portrait values (blended by the screen aspect). */
export const RIG = {
    // A little closer and higher than a plain chase cam, so the wings' upper surfaces and livery read.
    back: [7.8, 10.2],
    up: [3.05, 3.9],
    /** Share of the ship's cross-section offset the camera follows, across and up (screens are wider than tall). */
    followX: [0.55, 0.74],
    followY: [0.75, 0.84],
    lookFollow: [0.8, 0.9],
    ahead: 18,
    lookUp: 0.7,
    /** Vertical FOV floor (deg), the horizontal FOV kept on narrow screens, and the cap. */
    fov: 62,
    hfovMin: 66,
    fovMax: 86,
    /** FOV breathing: extra degrees at full pace (24 -> 40 u/s) and during the outro. */
    breathe: 5,
    outro: 14,
    /** Spring frequency (rad/s), and with reduced motion. */
    spring: 7.5,
    springRm: 5,
    /** Largest distance between the followed and the real ship position (u). */
    maxLag: 2.2,
    /** Roll: per unit of track curvature (u), cap (rad), share of the ship's bank, smoothing (1/s). */
    rollBend: 34,
    rollMax: 0.2,
    rollBank: 0.16,
    rollRate: 3,
    fovRate: 4,
} as const;

/** 0 on landscape screens (aspect >= 1.3), 1 on tall phones (aspect <= 0.5). */
export function portraitness(aspect: number): number {
    return clamp01((1.3 - aspect) / 0.8);
}

/** Vertical FOV (deg) for a screen aspect: at least RIG.fov, and wide enough to keep RIG.hfovMin across. */
export function baseFov(aspect: number): number {
    const a = Math.max(0.2, aspect);
    const v = (2 * Math.atan(Math.tan((RIG.hfovMin * Math.PI) / 360) / a) * 180) / Math.PI;
    return Math.min(RIG.fovMax, Math.max(RIG.fov, v));
}

/** One axis of an exact critically damped spring towards `target`: updates [x, v] in place. */
function spring(state: Float64Array, i: number, target: number, w: number, dt: number): void {
    const x0 = state[i] - target;
    const v0 = state[i + 1];
    const e = Math.exp(-w * dt);
    const c = v0 + w * x0;
    state[i] = target + (x0 + c * dt) * e;
    state[i + 1] = (v0 - w * c * dt) * e;
}

export interface RigInput {
    /** Arc length of the ship (interpolated) and its pace (u/s). */
    s: number;
    speed: number;
    /** Ship cross-section position (sim, before flight offsets) and bank. */
    x: number;
    y: number;
    bank: number;
}

export const newRigInput = (): RigInput => ({ s: 0, speed: 24, x: 0, y: 0, bank: 0 });

export class CameraRig {
    /** Spring state: followed x, vx, y, vy. */
    private readonly st = new Float64Array(4);
    private roll = 0;
    private fov: number = RIG.fov;
    private snapped = false;
    /** Extra FOV (deg) from effects, decays by itself (0 with reduced motion). */
    kick = 0;
    private readonly fa: TrackFrame = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };
    private readonly fb: TrackFrame = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };
    private readonly bend = { x: 0, y: 0 };

    /** Snap to the target on the next update (start, Retry, a jump). */
    reset(): void {
        this.snapped = false;
        this.kick = 0;
    }

    /** Followed cross-section position (for tests and the dust). */
    get followX(): number {
        return this.st[0];
    }

    get followY(): number {
        return this.st[2];
    }

    update(track: Track, input: Readonly<RigInput>, flight: Readonly<Flight>, aspect: number, dt: number, reducedMotion: boolean, out: CameraPose): CameraPose {
        const step = dt > 0 && dt < 1 ? dt : 0;
        const p = portraitness(aspect);
        const back = RIG.back[0] + (RIG.back[1] - RIG.back[0]) * p;
        const up = RIG.up[0] + (RIG.up[1] - RIG.up[0]) * p;
        const followX = RIG.followX[0] + (RIG.followX[1] - RIG.followX[0]) * p;
        const followY = RIG.followY[0] + (RIG.followY[1] - RIG.followY[0]) * p;
        const lookFollow = RIG.lookFollow[0] + (RIG.lookFollow[1] - RIG.lookFollow[0]) * p;
        const k = clamp01(flight.k);

        // Lateral follow (spring).
        const st = this.st;
        if (!this.snapped) {
            st[0] = input.x;
            st[1] = 0;
            st[2] = input.y;
            st[3] = 0;
        } else if (step > 0) {
            const w = reducedMotion ? RIG.springRm : RIG.spring;
            spring(st, 0, input.x, w, step);
            spring(st, 2, input.y, w, step);
        }
        // The lag stays bounded, so a full-speed dash never takes the ship off screen.
        const lx0 = st[0] - input.x;
        const ly0 = st[2] - input.y;
        const lag = Math.hypot(lx0, ly0);
        if (lag > RIG.maxLag) {
            st[0] = input.x + (lx0 * RIG.maxLag) / lag;
            st[2] = input.y + (ly0 * RIG.maxLag) / lag;
        }
        const fx = st[0];
        const fy = st[2];

        // Roll into the track's curve (looked at a little ahead) and with the ship.
        trackBend(track, input.s + 12, this.bend);
        let rollT = Math.max(-RIG.rollMax, Math.min(RIG.rollMax, this.bend.x * RIG.rollBend));
        rollT += input.bank * RIG.rollBank;
        if (reducedMotion) rollT *= 0.5;
        if (flight.mode === "outro") rollT *= 1 - k;

        // FOV: base for the aspect, breathing with the pace, the outro rush, effect kicks.
        let fovT = baseFov(aspect);
        if (!reducedMotion) {
            fovT += RIG.breathe * clamp01((input.speed - 24) / 16);
            if (flight.mode === "outro") fovT += RIG.outro * k * k;
            fovT += this.kick;
        }
        this.kick = reducedMotion ? 0 : this.kick * Math.exp(-3 * step);

        if (!this.snapped) {
            this.roll = rollT;
            this.fov = fovT;
            this.snapped = true;
        } else {
            this.roll += (rollT - this.roll) * (1 - Math.exp(-RIG.rollRate * step));
            this.fov += (fovT - this.fov) * (1 - Math.exp(-RIG.fovRate * step));
        }

        // Position: behind the ship along the track, above the centre line, following the ship.
        const fa = track.frameAt(input.s - back, this.fa);
        const cx = fx * followX;
        const cy = fy * followY + up;
        out.px = fa.px + fa.rx * cx + fa.ux * cy;
        out.py = fa.py + fa.ry * cx + fa.uy * cy;
        out.pz = fa.pz + fa.rz * cx + fa.uz * cy;

        // Target: down the track, towards the ship's side; tilts up to watch the ship leave.
        const fb = track.frameAt(input.s + RIG.ahead, this.fb);
        // The aim follows the ship more directly than the position: the lag reads as parallax.
        const lx = 0.5 * (fx + input.x) * lookFollow;
        const ly = 0.5 * (fy + input.y) * lookFollow + RIG.lookUp + (flight.mode === "leaving" ? 7 * k * k : 0);
        out.tx = fb.px + fb.rx * lx + fb.ux * ly;
        out.ty = fb.py + fb.ry * lx + fb.uy * ly;
        out.tz = fb.pz + fb.rz * lx + fb.uz * ly;

        // Up: the camera frame's up, rolled towards its right (roll > 0 banks right).
        const c = Math.cos(this.roll);
        const s = Math.sin(this.roll);
        out.ux = fa.ux * c + fa.rx * s;
        out.uy = fa.uy * c + fa.ry * s;
        out.uz = fa.uz * c + fa.rz * s;
        out.fov = this.fov;
        return out;
    }
}
