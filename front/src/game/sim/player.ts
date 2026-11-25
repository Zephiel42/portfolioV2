// Player ship: movement (accel toward input * maxSpeed, exponential damping without input, wall
// clamp), aim (manual or auto-aim with lead) and the visual facing / i-frame timers.

import { pickTarget, leadAim } from "./autoAim";
import { TUNING } from "./constants";
import type { Sim, SimInput, Vec2 } from "./types";

const P = TUNING.player;
const tmpAim: Vec2 = { x: 0, y: 1 };

export function resetPlayer(sim: Sim): void {
    const p = sim.player;
    p.x = p.px = 0;
    p.y = p.py = sim.cfg.hh * P.startY;
    p.vx = p.vy = 0;
    p.aimX = 0;
    p.aimY = 1;
    p.facing = Math.PI / 2;
    p.hp = P.hp;
    p.maxHp = P.maxHp;
    p.inv = 0;
    p.fireCd = 0;
    p.spreadT = p.rapidT = 0;
    p.shieldHits = 0;
    p.shieldT = 0;
    p.alive = true;
    p.firing = false;
}

/** Wrap an angle to (-PI, PI]. */
const wrap = (a: number): number => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a <= -Math.PI) a += Math.PI * 2;
    return a;
};

export function updatePlayer(sim: Sim, input: SimInput, dt: number): void {
    const p = sim.player;
    p.px = p.x;
    p.py = p.y;
    if (p.inv > 0) p.inv = Math.max(0, p.inv - dt);
    if (!p.alive) return;

    // ── Movement ────────────────────────────────────────────────────────────
    let ix = Number.isFinite(input.moveX) ? input.moveX : 0;
    let iy = Number.isFinite(input.moveY) ? input.moveY : 0;
    const il = Math.hypot(ix, iy);
    if (il > 1) {
        ix /= il;
        iy /= il;
    }
    if (il > 1e-3) {
        const dvx = ix * P.maxSpeed - p.vx;
        const dvy = iy * P.maxSpeed - p.vy;
        const dl = Math.hypot(dvx, dvy);
        const step = P.accel * dt;
        if (dl <= step) {
            p.vx += dvx;
            p.vy += dvy;
        } else {
            p.vx += (dvx / dl) * step;
            p.vy += (dvy / dl) * step;
        }
    } else {
        const k = Math.exp(-P.damping * dt);
        p.vx *= k;
        p.vy *= k;
    }
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > P.maxSpeed) {
        p.vx *= P.maxSpeed / sp;
        p.vy *= P.maxSpeed / sp;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const mx = sim.cfg.hw - P.radius;
    const my = sim.cfg.hh - P.radius;
    if (p.x > mx) {
        p.x = mx;
        if (p.vx > 0) p.vx = 0;
    } else if (p.x < -mx) {
        p.x = -mx;
        if (p.vx < 0) p.vx = 0;
    }
    if (p.y > my) {
        p.y = my;
        if (p.vy > 0) p.vy = 0;
    } else if (p.y < -my) {
        p.y = -my;
        if (p.vy < 0) p.vy = 0;
    }

    // ── Aim ─────────────────────────────────────────────────────────────────
    sim.target = -1;
    if (input.aimAuto) {
        const fx = Math.cos(p.facing);
        const fy = Math.sin(p.facing);
        const t = pickTarget(sim, fx, fy);
        if (t) {
            sim.target = t.id;
            leadAim(sim, t, tmpAim);
            p.aimX = tmpAim.x;
            p.aimY = tmpAim.y;
        } else if (il > 1e-3) {
            // No target: face where the ship goes.
            p.aimX = ix / Math.max(il, 1e-6);
            p.aimY = iy / Math.max(il, 1e-6);
        }
    } else {
        const al = Math.hypot(input.aimX, input.aimY);
        if (Number.isFinite(al) && al > 1e-6) {
            p.aimX = input.aimX / al;
            p.aimY = input.aimY / al;
        }
    }

    // ── Facing (visual): turn toward the aim at a limited rate ─────────────
    const want = Math.atan2(p.aimY, p.aimX);
    const d = wrap(want - p.facing);
    const maxTurn = P.turnRate * dt;
    p.facing = wrap(p.facing + (Math.abs(d) <= maxTurn ? d : Math.sign(d) * maxTurn));
}
