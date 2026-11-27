// Pure mapping RawInput -> SimInput for the Voyage (no DOM, no three: vitest-tested).
//
// One device drives the ship at a time: the last one used (RawInput.kind, set by devices.ts).
//   mouse  ABSOLUTE: the cursor's offset from the screen centre is the target. The whole flyable disc
//          fits a circle of POINTER_SPAN x the shorter screen side, so the cursor's spot on screen is
//          where the ship goes (outside that circle it is clamped to the edge).
//   touch  RELATIVE drag anywhere: target = the ship's position when the finger went down + the
//          finger's travel x TOUCH_GAIN. The finger never covers the ship, and lifting it holds the
//          last target. At the disc edge the anchor slides along, so a finger that overshot steers
//          back at once instead of first unwinding the excess.
//   keys   WASD / ZQSD / arrows: an "axis" velocity command (diagonals normalised); no key held = coast.
//   pad    left stick with a radial deadzone: "axis"; inside the deadzone = coast.
// Cross-section convention: x right, y up (screen y is down, so it is flipped here).

import { SHIP_LIMIT } from "../sim/constants";
import type { SimInput } from "../sim/types";

export type InputKind = "mouse" | "touch" | "keys" | "pad";

export interface PointerState {
    /** The mouse moved over the game at least once (absolute steering starts then). */
    seen: boolean;
    /** Cursor position relative to the input layer's top-left corner (CSS px). */
    x: number;
    y: number;
}

export interface TouchState {
    /** A finger is down. */
    active: boolean;
    /** Set by the device on touch start; mapInput anchors on the ship then clears it. */
    fresh: boolean;
    /** Finger travel since touch start (CSS px, screen y down). */
    dx: number;
    dy: number;
    /** Anchor: the ship's normalised position at touch start (slides at the disc edge). */
    ax: number;
    ay: number;
    /** Finger travel already folded into the anchor by edge sliding (CSS px). */
    bx: number;
    by: number;
    /** Last normalised target (held after the finger lifts). */
    tx: number;
    ty: number;
    /** A touch steered this voyage: hold `tx, ty` while no finger is down. */
    holding: boolean;
}

export interface PadState {
    connected: boolean;
    /** Left stick, as reported by the Gamepad API (-1..1, screen y down). */
    lx: number;
    ly: number;
}

export interface RawInput {
    kind: InputKind;
    up: boolean;
    down: boolean;
    left: boolean;
    right: boolean;
    pointer: PointerState;
    touch: TouchState;
    pad: PadState;
}

/** Layout of the input layer (CSS px). */
export interface InputLayout {
    width: number;
    height: number;
}

/** The disc fills this fraction of the shorter screen side under the mouse (absolute mapping). */
export const POINTER_SPAN = 0.8;
/** Touch: finger travel gain (1 = the mouse's scale; higher = a shorter drag crosses the disc). */
export const TOUCH_GAIN = 1.7;
export const PAD_DEADZONE = 0.2;

export type Dir = "up" | "down" | "left" | "right";
export type KeyAction = "pause" | "mute";

/** KeyboardEvent.code -> direction (physical keys: WASD on QWERTY, ZQSD on AZERTY, and arrows). */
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

/**
 * Command keys: Escape / P pause, M mutes. M is matched on the produced character (AZERTY keyboards
 * have M where QWERTY has ";"), falling back to the physical key when the browser gives no character.
 */
export function keyAction(code: string, key: string): KeyAction | null {
    if (code === "Escape" || code === "KeyP") return "pause";
    if (key === "m" || key === "M" || (code === "KeyM" && (key === "" || key === "Unidentified"))) return "mute";
    return null;
}

export function emptyRaw(kind: InputKind = "keys"): RawInput {
    return {
        kind,
        up: false,
        down: false,
        left: false,
        right: false,
        pointer: { seen: false, x: 0, y: 0 },
        touch: { active: false, fresh: false, dx: 0, dy: 0, ax: 0, ay: 0, bx: 0, by: 0, tx: 0, ty: 0, holding: false },
        pad: { connected: false, lx: 0, ly: 0 },
    };
}

/** Radius (CSS px) of the on-screen circle the disc maps to under the mouse. */
export function pointerRadius(layout: InputLayout): number {
    return Math.max(1, POINTER_SPAN * 0.5 * Math.min(layout.width, layout.height));
}

/** Radial deadzone with rescale: |v| <= dz -> 0, then (|v| - dz) / (1 - dz), capped at 1. */
export function deadzone(x: number, y: number, dz: number, out: { x: number; y: number }): { x: number; y: number } {
    const m = Math.sqrt(x * x + y * y);
    if (!(m > dz)) {
        out.x = out.y = 0;
        return out;
    }
    const k = Math.min(1, (m - dz) / (1 - dz)) / m;
    out.x = x * k;
    out.y = y * k;
    return out;
}

const v = { x: 0, y: 0 };

function setTarget(out: SimInput, tx: number, ty: number): void {
    const l = Math.sqrt(tx * tx + ty * ty);
    if (l > 1) {
        tx /= l;
        ty /= l;
    }
    out.mode = "target";
    out.tx = tx;
    out.ty = ty;
    out.ax = 0;
    out.ay = 0;
}

function setAxis(out: SimInput, ax: number, ay: number): void {
    out.mode = ax === 0 && ay === 0 ? "none" : "axis";
    out.tx = 0;
    out.ty = 0;
    out.ax = ax;
    out.ay = ay;
}

/** Touch: anchor + travel x gain, with the anchor sliding along at the disc edge. Mutates `t`. */
function touchTarget(t: TouchState, layout: InputLayout, ship: { x: number; y: number }): void {
    if (t.fresh) {
        t.fresh = false;
        t.ax = ship.x / SHIP_LIMIT;
        t.ay = ship.y / SHIP_LIMIT;
        t.bx = t.dx;
        t.by = t.dy;
    }
    const k = TOUCH_GAIN / pointerRadius(layout);
    let tx = t.ax + (t.dx - t.bx) * k;
    let ty = t.ay - (t.dy - t.by) * k;
    const l = Math.sqrt(tx * tx + ty * ty);
    if (l > 1) {
        tx /= l;
        ty /= l;
        // Fold the overshoot into the anchor: the target stays on the edge, and reversing the finger
        // moves the ship back immediately.
        t.ax = tx;
        t.ay = ty;
        t.bx = t.dx;
        t.by = t.dy;
    }
    t.tx = tx;
    t.ty = ty;
    t.holding = true;
}

/**
 * Build the sim input for this frame from the raw device state. `ship` is the ship's cross-section
 * position (u), used to anchor a new touch. Writes `out` and returns it. Allocation free.
 */
export function mapInput(raw: RawInput, layout: InputLayout, ship: { x: number; y: number }, out: SimInput): SimInput {
    switch (raw.kind) {
        case "mouse": {
            if (!raw.pointer.seen) {
                setAxis(out, 0, 0);
                break;
            }
            const r = pointerRadius(layout);
            setTarget(out, (raw.pointer.x - layout.width * 0.5) / r, -(raw.pointer.y - layout.height * 0.5) / r);
            break;
        }
        case "touch": {
            const t = raw.touch;
            if (t.active) touchTarget(t, layout, ship);
            if (t.holding) setTarget(out, t.tx, t.ty);
            else setAxis(out, 0, 0);
            break;
        }
        case "pad":
            deadzone(raw.pad.lx, -raw.pad.ly, PAD_DEADZONE, v);
            setAxis(out, v.x, v.y);
            break;
        default: {
            let x = (raw.right ? 1 : 0) - (raw.left ? 1 : 0);
            let y = (raw.up ? 1 : 0) - (raw.down ? 1 : 0);
            if (x !== 0 && y !== 0) {
                x *= Math.SQRT1_2;
                y *= Math.SQRT1_2;
            }
            setAxis(out, x, y);
            break;
        }
    }
    return out;
}

/** Forget the held touch target and any finger (a new voyage, or after a pause). */
export function releaseTouch(raw: RawInput): void {
    const t = raw.touch;
    t.active = t.fresh = t.holding = false;
    t.dx = t.dy = t.bx = t.by = t.ax = t.ay = t.tx = t.ty = 0;
}

/** Release every held key and finger (pause, blur, retry). The pointer position is kept. */
export function clearHeld(raw: RawInput): void {
    raw.up = raw.down = raw.left = raw.right = false;
    raw.pad.lx = raw.pad.ly = 0;
    releaseTouch(raw);
}
