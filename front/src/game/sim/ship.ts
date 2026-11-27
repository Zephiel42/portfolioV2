// Ship steering in the track's cross-section (pure, allocation free).
//
//   target  critically damped follow towards (tx, ty) * SHIP_LIMIT (the target is clamped to the unit
//           disc): a = w^2 (T - p) - 2 w v. With the acceleration and speed caps this brakes before
//           it arrives, so it never overshoots: responsive, but with a little weight.
//   axis    velocity command: the velocity eases towards (ax, ay) * SHIP_MAX_SPEED.
//   none    the velocity eases to 0: the ship coasts to a stop where it is.
// Every mode caps |a| at SHIP_MAX_ACCEL and |v| at SHIP_MAX_SPEED (the fairness solver relies on
// both). The disc edge is soft: within EDGE_SOFT of SHIP_LIMIT the outward speed fades to 0 (a
// cushion that may brake harder than SHIP_MAX_ACCEL; the solver keeps out of that band), and the
// centre is hard-clamped to SHIP_LIMIT. Integration is semi-implicit Euler (v first, then p).
//
// bank / pitch are visual hints for the view, smoothed: bank > 0 while moving right (the view rolls
// the right wing down), pitch > 0 while moving up (nose up). Both lean a little into acceleration.

import {
    EDGE_SOFT,
    SHIP_BANK_MAX,
    SHIP_FOLLOW,
    SHIP_LIMIT,
    SHIP_MAX_ACCEL,
    SHIP_MAX_SPEED,
    SHIP_PITCH_MAX,
    SHIP_RESPONSE,
    SHIP_TILT_RATE,
} from "./constants";
import type { ShipState, SimInput } from "./types";

export const newShip = (): ShipState => ({ x: 0, y: 0, vx: 0, vy: 0, bank: 0, pitch: 0 });

export function resetShip(ship: ShipState, x = 0, y = 0): void {
    ship.x = x;
    ship.y = y;
    ship.vx = 0;
    ship.vy = 0;
    ship.bank = 0;
    ship.pitch = 0;
}

const clamp1 = (v: number): number => (v > 1 ? 1 : v < -1 ? -1 : v);
const finite = (v: number): number => (Number.isFinite(v) ? v : 0);

/** Advance the ship by one step of dt seconds under `input`. */
export function stepShip(ship: ShipState, input: SimInput, dt: number): void {
    if (!(dt > 0)) return;
    let ax: number;
    let ay: number;
    if (input.mode === "target") {
        let tx = finite(input.tx);
        let ty = finite(input.ty);
        const l = Math.sqrt(tx * tx + ty * ty);
        if (l > 1) {
            tx /= l;
            ty /= l;
        }
        const w = SHIP_FOLLOW;
        ax = w * w * (tx * SHIP_LIMIT - ship.x) - 2 * w * ship.vx;
        ay = w * w * (ty * SHIP_LIMIT - ship.y) - 2 * w * ship.vy;
    } else {
        let cx = 0;
        let cy = 0;
        if (input.mode === "axis") {
            cx = finite(input.ax);
            cy = finite(input.ay);
            const l = Math.sqrt(cx * cx + cy * cy);
            if (l > 1) {
                cx /= l;
                cy /= l;
            }
        }
        ax = (cx * SHIP_MAX_SPEED - ship.vx) * SHIP_RESPONSE;
        ay = (cy * SHIP_MAX_SPEED - ship.vy) * SHIP_RESPONSE;
    }
    // Acceleration cap (also bounds the "axis" response: a full reversal takes ~0.5 s).
    const al = Math.sqrt(ax * ax + ay * ay);
    if (al > SHIP_MAX_ACCEL) {
        ax *= SHIP_MAX_ACCEL / al;
        ay *= SHIP_MAX_ACCEL / al;
    }
    let vx = ship.vx + ax * dt;
    let vy = ship.vy + ay * dt;
    const vl = Math.sqrt(vx * vx + vy * vy);
    if (vl > SHIP_MAX_SPEED) {
        vx *= SHIP_MAX_SPEED / vl;
        vy *= SHIP_MAX_SPEED / vl;
    }
    // Soft edge: cap the outward speed by the room left before the limit.
    const r = Math.sqrt(ship.x * ship.x + ship.y * ship.y);
    if (r > SHIP_LIMIT - EDGE_SOFT && r > 1e-9) {
        const nx = ship.x / r;
        const ny = ship.y / r;
        const out = vx * nx + vy * ny;
        const room = SHIP_LIMIT - r;
        const cap = room > 0 ? (SHIP_MAX_SPEED * room) / EDGE_SOFT : 0;
        if (out > cap) {
            vx -= nx * (out - cap);
            vy -= ny * (out - cap);
        }
    }
    let x = ship.x + vx * dt;
    let y = ship.y + vy * dt;
    const r2 = Math.sqrt(x * x + y * y);
    if (r2 > SHIP_LIMIT) {
        const nx = x / r2;
        const ny = y / r2;
        x = nx * SHIP_LIMIT;
        y = ny * SHIP_LIMIT;
        const out = vx * nx + vy * ny;
        if (out > 0) {
            vx -= nx * out;
            vy -= ny * out;
        }
    }
    // Visual tilt from the velocity, leaning into the acceleration actually applied.
    const accX = (vx - ship.vx) / dt;
    const accY = (vy - ship.vy) / dt;
    const bankT = SHIP_BANK_MAX * clamp1(0.8 * (vx / SHIP_MAX_SPEED) + 0.25 * (accX / SHIP_MAX_ACCEL));
    const pitchT = SHIP_PITCH_MAX * clamp1(0.8 * (vy / SHIP_MAX_SPEED) + 0.25 * (accY / SHIP_MAX_ACCEL));
    const k = 1 - Math.exp(-SHIP_TILT_RATE * dt);
    ship.bank += (bankT - ship.bank) * k;
    ship.pitch += (pitchT - ship.pitch) * k;
    ship.x = x;
    ship.y = y;
    ship.vx = vx;
    ship.vy = vy;
}
