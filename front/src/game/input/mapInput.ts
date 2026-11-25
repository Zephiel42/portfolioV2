// Pure mapping RawInput (+ aim ray point, player position) -> SimInput. No DOM, no three: tested.

import type { SimInput, Vec2 } from "../sim/types";

export type InputKind = "keys" | "touch" | "pad";

/** Touch stick: offset from the touch origin in CSS px (screen y down). */
export interface StickState {
    active: boolean;
    dx: number;
    dy: number;
}

export interface PadState {
    connected: boolean;
    /** Raw axes (-1..1, screen y down as reported by the Gamepad API). */
    lx: number;
    ly: number;
    rx: number;
    ry: number;
    fire: boolean;
}

export interface RawInput {
    kind: InputKind;
    up: boolean;
    down: boolean;
    left: boolean;
    right: boolean;
    fireKey: boolean;
    mouseDown: boolean;
    /** The mouse moved at least once over the game (aim follows it from then on). */
    mouseSeen: boolean;
    move: StickState;
    aim: StickState;
    pad: PadState;
}

export const STICK_RADIUS = 56;
export const PAD_MOVE_DEADZONE = 0.2;
export const PAD_AIM_DEADZONE = 0.3;

export type Dir = "up" | "down" | "left" | "right";

/** KeyboardEvent.code -> direction (physical keys: WASD on QWERTY, ZQSD on AZERTY, arrows). */
export function codeToDir(code: string): Dir | null {
    switch (code) {
        case "KeyW":
        case "KeyZ":
        case "ArrowUp":
            return "up";
        case "KeyS":
        case "ArrowDown":
            return "down";
        case "KeyA":
        case "KeyQ":
        case "ArrowLeft":
            return "left";
        case "KeyD":
        case "ArrowRight":
            return "right";
        default:
            return null;
    }
}

export function emptyRaw(): RawInput {
    return {
        kind: "keys",
        up: false,
        down: false,
        left: false,
        right: false,
        fireKey: false,
        mouseDown: false,
        mouseSeen: false,
        move: { active: false, dx: 0, dy: 0 },
        aim: { active: false, dx: 0, dy: 0 },
        pad: { connected: false, lx: 0, ly: 0, rx: 0, ry: 0, fire: false },
    };
}

/** Radial deadzone with rescale: |v| < dz -> 0, then (|v| - dz) / (1 - dz), capped at 1. Writes out. */
export function deadzone(x: number, y: number, dz: number, out: Vec2): Vec2 {
    const m = Math.hypot(x, y);
    if (!(m > dz)) {
        out.x = out.y = 0;
        return out;
    }
    const k = Math.min(1, (m - dz) / (1 - dz)) / m;
    out.x = x * k;
    out.y = y * k;
    return out;
}

/** Touch stick offset (px, screen y down) -> sim vector (y up), full deflection at 56 px. */
export function stickVector(s: StickState, out: Vec2): Vec2 {
    if (!s.active) {
        out.x = out.y = 0;
        return out;
    }
    let x = s.dx / STICK_RADIUS;
    let y = -s.dy / STICK_RADIUS;
    const m = Math.hypot(x, y);
    if (m > 1) {
        x /= m;
        y /= m;
    }
    out.x = x;
    out.y = y;
    return out;
}

const v = { x: 0, y: 0 };

/**
 * Build the sim input. `aimPoint` is where the mouse ray meets the arena plane (sim coords), or null.
 * Keeps the previous aim in `out` when nothing gives a new direction.
 */
export function mapInput(raw: RawInput, aimPoint: Vec2 | null, player: Vec2, out: SimInput): SimInput {
    out.aimAuto = false;
    out.fire = false;
    if (raw.kind === "touch") {
        stickVector(raw.move, v);
        out.moveX = v.x;
        out.moveY = v.y;
        stickVector(raw.aim, v);
        if (raw.aim.active && (v.x !== 0 || v.y !== 0)) {
            const l = Math.hypot(v.x, v.y);
            out.aimX = v.x / l;
            out.aimY = v.y / l;
            out.fire = true;
        } else {
            out.aimAuto = true;
            out.fire = true; // auto-fire only while a target exists (sim rule)
        }
        return out;
    }
    if (raw.kind === "pad") {
        deadzone(raw.pad.lx, -raw.pad.ly, PAD_MOVE_DEADZONE, v);
        out.moveX = v.x;
        out.moveY = v.y;
        deadzone(raw.pad.rx, -raw.pad.ry, PAD_AIM_DEADZONE, v);
        if (v.x !== 0 || v.y !== 0) {
            const l = Math.hypot(v.x, v.y);
            out.aimX = v.x / l;
            out.aimY = v.y / l;
        } else if (out.moveX !== 0 || out.moveY !== 0) {
            out.aimAuto = true;
        }
        out.fire = raw.pad.fire;
        return out;
    }
    // Keyboard + mouse.
    let x = (raw.right ? 1 : 0) - (raw.left ? 1 : 0);
    let y = (raw.up ? 1 : 0) - (raw.down ? 1 : 0);
    if (x !== 0 && y !== 0) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
    }
    out.moveX = x;
    out.moveY = y;
    if (raw.mouseSeen && aimPoint) {
        const ax = aimPoint.x - player.x;
        const ay = aimPoint.y - player.y;
        const l = Math.hypot(ax, ay);
        if (l > 1e-3) {
            out.aimX = ax / l;
            out.aimY = ay / l;
        }
    } else if (!raw.mouseSeen && out.aimX === 0 && out.aimY === 0) {
        out.aimX = 0;
        out.aimY = 1;
    }
    out.fire = raw.fireKey || raw.mouseDown;
    return out;
}

/** True when the raw input shows the player acting (hides the controls hint early). */
export function isActing(raw: RawInput, si: SimInput): boolean {
    return si.moveX !== 0 || si.moveY !== 0 || raw.fireKey || raw.mouseDown || raw.aim.active || raw.pad.fire;
}
