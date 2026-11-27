// Collision geometry in PATH SPACE: (ds, x, y) = (arc-length offset along the track, cross-section
// position). The ship is a sphere of radius SHIP_RADIUS; obstacles are spheres, except beams, which
// are capsules: the cross-section segment through (x, y) at `angle`, half length `len`, thickness
// radius `r`, lying at arc length `s`. Moving obstacles drift linearly in the cross-section:
// position(t) = (x, y) + (vx, vy) * (t - tRef). Pure functions, allocation free.

import { SHIP_RADIUS } from "./constants";
import type { Obstacle } from "./types";

export interface Vec2 {
    x: number;
    y: number;
}

/** Cross-section position of an obstacle's centre at voyage time t, into `out`. */
export function obstaclePos(o: Obstacle, t: number, out: Vec2): Vec2 {
    const dt = t - o.tRef;
    out.x = o.x + o.vx * dt;
    out.y = o.y + o.vy * dt;
    return out;
}

/**
 * Lateral (cross-section) distance from point (px, py) to the obstacle's core at time t: to its
 * centre for a sphere, to its segment for a beam. Subtract o.r for the distance to its surface.
 */
export function lateralDistance(o: Obstacle, t: number, px: number, py: number): number {
    const dt = t - o.tRef;
    const cx = o.x + o.vx * dt;
    const cy = o.y + o.vy * dt;
    let dx = px - cx;
    let dy = py - cy;
    if (o.kind === "beam" && o.len > 0) {
        const ax = Math.cos(o.angle);
        const ay = Math.sin(o.angle);
        let u = dx * ax + dy * ay;
        if (u > o.len) u = o.len;
        else if (u < -o.len) u = -o.len;
        dx -= ax * u;
        dy -= ay * u;
    }
    return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Distance between the surfaces of a sphere of radius `radius` at path position (s, x, y) and the
 * obstacle at time t (negative when they overlap). Default radius: the ship's.
 */
export function surfaceDistance(o: Obstacle, t: number, s: number, x: number, y: number, radius: number = SHIP_RADIUS): number {
    const ds = s - o.s;
    const lat = lateralDistance(o, t, x, y);
    return Math.sqrt(ds * ds + lat * lat) - o.r - radius;
}

/** True when a sphere of radius `radius` at path position (s, x, y) touches the obstacle at time t. */
export function hitTest(o: Obstacle, t: number, s: number, x: number, y: number, radius: number = SHIP_RADIUS): boolean {
    const reach = o.r + radius;
    const ds = s - o.s;
    if (ds >= reach || ds <= -reach) return false;
    const lat = lateralDistance(o, t, x, y);
    return ds * ds + lat * lat < reach * reach;
}
