// Autopilot: flies the director's safe line hands-free (?demo=S pre-simulation, ?autopilot
// screenshots, and the tests that prove every voyage can be flown without a hit).
//
// It uses the same "target" input as a pointer. The ship's target follow is a critically damped
// spring (a = w^2 (T - p) - 2 w v), so aiming at the line point itself would lag behind it; the
// feed-forward target T = L + 2 L' / w + L'' / w^2 makes the ship track the line exactly (as long as
// the line's speed and acceleration stay under the ship's caps, which the director guarantees).
// Crystal trails sit on the line already; when the next crystal is a little off the line and no
// hazard lies ahead until the ship would be back on the line, the autopilot slides over to it.
// Allocation free.

import { DT, SHIP_FOLLOW, SHIP_LIMIT, SHIP_RADIUS } from "./constants";
import { lineAt, newLinePoint, type VoyagePlan } from "./director";
import type { Sim, SimInput } from "./types";

/** Time to settle back onto the line after a detour (s). */
const RETURN_TIME = 0.9;

const lp = newLinePoint();
const lc = newLinePoint();

/** Fill `out` with the input that keeps the ship on the safe line; returns out. */
export function autopilot(sim: Sim, out: SimInput): SimInput {
    const t = sim.t + DT;
    lineAt(sim.voyage, t, lp);
    const w = SHIP_FOLLOW;
    let tx = lp.x + (2 * lp.vx) / w + lp.ax / (w * w);
    let ty = lp.y + (2 * lp.vy) / w + lp.ay / (w * w);

    // A crystal slightly off the line, with no hazard until the ship is back on the line: go and get
    // it. Not while a magnet runs (it brings the crystals over anyway).
    const v = sim.voyage;
    const picks = v.pickups;
    for (let i = sim.magnet > 0 ? picks.length : sim.pickLo; i < picks.length; i++) {
        const p = picks[i];
        if (p.s > sim.s + sim.speed * 0.7) break;
        if (sim.collected[i] || p.kind !== "crystal") continue;
        const tc = sim.t + (p.s - sim.s) / Math.max(1, sim.speed);
        lineAt(v, tc, lc);
        const ox = sim.pickupX[i] - lc.x;
        const oy = sim.pickupY[i] - lc.y;
        const off = Math.sqrt(ox * ox + oy * oy);
        if (off < 0.3 || off > 2.5) break;
        const reach = (v as Partial<VoyagePlan>).maxR ?? 2.5;
        let clear = true;
        for (let j = sim.obsLo; j < v.obstacles.length; j++) {
            const o = v.obstacles[j];
            if (o.s - o.r - SHIP_RADIUS > p.s + sim.speed * RETURN_TIME) break;
            if (o.s + reach + SHIP_RADIUS >= sim.s && !sim.struck[j]) {
                clear = false;
                break;
            }
        }
        if (clear) {
            tx += ox;
            ty += oy;
        }
        break;
    }

    out.mode = "target";
    out.tx = tx / SHIP_LIMIT;
    out.ty = ty / SHIP_LIMIT;
    out.ax = 0;
    out.ay = 0;
    return out;
}
