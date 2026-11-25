// DOM input devices for the space arena: keyboard (window, by e.code), mouse / touch on the game's
// input layer (touch: left half = floating move stick, right half = aim stick), and gamepads (polled).
// Produces a RawInput (see mapInput.ts). The last device used decides the input kind.

import { STICK_RADIUS, codeToDir, emptyRaw, type InputKind, type RawInput } from "./mapInput";

export interface DeviceCallbacks {
    /** P / Escape / gamepad Start. */
    onPauseKey(): void;
    /** Window blur or a gamepad that was in use got disconnected. */
    onFocusLost(): void;
    /** The input kind changed (HUD hint text, pause button size). */
    onKind?(kind: InputKind): void;
}

/** DOM elements of the two touch stick rings (drawn by the HUD, moved here without React). */
export interface StickRings {
    move: HTMLElement | null;
    moveKnob: HTMLElement | null;
    aim: HTMLElement | null;
    aimKnob: HTMLElement | null;
}

interface Touch {
    id: number;
    ox: number;
    oy: number;
}

const PAD_FIRE_THRESHOLD = 0.3;

export class InputDevices {
    readonly raw: RawInput = emptyRaw();
    /** Last mouse position (client px), for the aim ray. */
    readonly mouse = { x: 0, y: 0 };
    /** False while not playing: keys still reach onPauseKey, but nothing is held. */
    enabled = false;
    rings: StickRings = { move: null, moveKnob: null, aim: null, aimKnob: null };
    private moveTouch: Touch | null = null;
    private aimTouch: Touch | null = null;
    private padIndex = -1;
    private padStart = false;
    private readonly offs: (() => void)[] = [];

    constructor(
        private readonly layer: HTMLElement,
        private readonly cb: DeviceCallbacks,
    ) {
        const on = <K extends string>(t: EventTarget, type: K, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
            const f = fn as unknown as EventListener;
            t.addEventListener(type, f, opts);
            this.offs.push(() => t.removeEventListener(type, f, opts));
        };
        on(window, "keydown", (e: KeyboardEvent) => this.key(e, true));
        on(window, "keyup", (e: KeyboardEvent) => this.key(e, false));
        on(window, "blur", () => {
            this.clear();
            this.cb.onFocusLost();
        });
        on(window, "pointermove", (e: PointerEvent) => {
            if (e.pointerType !== "mouse") return;
            this.mouse.x = e.clientX;
            this.mouse.y = e.clientY;
            this.raw.mouseSeen = true;
            this.setKind("keys");
        });
        on(window, "pointerup", (e: PointerEvent) => {
            if (e.pointerType === "mouse" && e.button === 0) this.raw.mouseDown = false;
        });
        on(layer, "pointerdown", (e: PointerEvent) => this.down(e));
        on(layer, "pointermove", (e: PointerEvent) => this.move(e));
        on(layer, "pointerup", (e: PointerEvent) => this.up(e));
        on(layer, "pointercancel", (e: PointerEvent) => this.up(e));
        on(layer, "contextmenu", (e: Event) => e.preventDefault());
        on(window, "gamepaddisconnected", (e: GamepadEvent) => {
            if (e.gamepad.index !== this.padIndex) return;
            this.padIndex = -1;
            this.raw.pad.connected = false;
            if (this.raw.kind === "pad") {
                this.clear();
                this.cb.onFocusLost();
            }
        });
    }

    private setKind(kind: InputKind): void {
        if (this.raw.kind === kind) return;
        this.raw.kind = kind;
        this.cb.onKind?.(kind);
    }

    private key(e: KeyboardEvent, down: boolean): void {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (down && (e.code === "Escape" || e.code === "KeyP") && !e.repeat) {
            e.preventDefault();
            this.clear();
            this.cb.onPauseKey();
            return;
        }
        if (!this.enabled) {
            if (!down) this.release(e.code);
            return;
        }
        const dir = codeToDir(e.code);
        if (dir) {
            this.raw[dir] = down;
            if (down) this.setKind("keys");
            e.preventDefault();
            return;
        }
        if (e.code === "Space") {
            this.raw.fireKey = down;
            if (down) this.setKind("keys");
            e.preventDefault(); // never "clicks" a focused HUD button while playing
        }
    }

    private release(code: string): void {
        const dir = codeToDir(code);
        if (dir) this.raw[dir] = false;
        if (code === "Space") this.raw.fireKey = false;
    }

    private down(e: PointerEvent): void {
        if (!this.enabled) return;
        if (e.pointerType === "mouse") {
            if (e.button !== 0) return;
            this.raw.mouseDown = true;
            this.raw.mouseSeen = true;
            this.mouse.x = e.clientX;
            this.mouse.y = e.clientY;
            this.setKind("keys");
            return;
        }
        e.preventDefault();
        try {
            this.layer.setPointerCapture(e.pointerId);
        } catch {
            /* ignore */
        }
        this.setKind("touch");
        const r = this.layer.getBoundingClientRect();
        const left = e.clientX - r.left < r.width / 2;
        const t: Touch = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
        if (left && !this.moveTouch) {
            this.moveTouch = t;
            this.raw.move.active = true;
            this.raw.move.dx = this.raw.move.dy = 0;
        } else if (!left && !this.aimTouch) {
            this.aimTouch = t;
            this.raw.aim.active = true;
            this.raw.aim.dx = this.raw.aim.dy = 0;
        }
        this.drawRings();
    }

    private move(e: PointerEvent): void {
        if (e.pointerType === "mouse") return;
        const mt = this.moveTouch;
        const at = this.aimTouch;
        if (mt && e.pointerId === mt.id) {
            this.raw.move.dx = e.clientX - mt.ox;
            this.raw.move.dy = e.clientY - mt.oy;
        } else if (at && e.pointerId === at.id) {
            this.raw.aim.dx = e.clientX - at.ox;
            this.raw.aim.dy = e.clientY - at.oy;
        } else return;
        this.drawRings();
    }

    private up(e: PointerEvent): void {
        if (e.pointerType === "mouse") {
            if (e.button === 0) this.raw.mouseDown = false;
            return;
        }
        if (this.moveTouch?.id === e.pointerId) {
            this.moveTouch = null;
            this.raw.move.active = false;
            this.raw.move.dx = this.raw.move.dy = 0;
        }
        if (this.aimTouch?.id === e.pointerId) {
            this.aimTouch = null;
            this.raw.aim.active = false;
            this.raw.aim.dx = this.raw.aim.dy = 0;
        }
        this.drawRings();
    }

    /** Move the HUD's stick rings to the touch origins (no React re-render). */
    private drawRings(): void {
        const place = (ring: HTMLElement | null, knob: HTMLElement | null, t: Touch | null, dx: number, dy: number) => {
            if (!ring) return;
            if (!t) {
                ring.style.display = "none";
                return;
            }
            ring.style.display = "block";
            const r = this.layer.getBoundingClientRect();
            ring.style.transform = `translate(${t.ox - r.left - STICK_RADIUS}px, ${t.oy - r.top - STICK_RADIUS}px)`;
            if (knob) {
                const m = Math.hypot(dx, dy);
                const k = m > STICK_RADIUS ? STICK_RADIUS / m : 1;
                knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
            }
        };
        place(this.rings.move, this.rings.moveKnob, this.moveTouch, this.raw.move.dx, this.raw.move.dy);
        place(this.rings.aim, this.rings.aimKnob, this.aimTouch, this.raw.aim.dx, this.raw.aim.dy);
    }

    /** Poll the gamepad (call once per frame). */
    poll(): void {
        const nav = typeof navigator !== "undefined" ? navigator : null;
        if (!nav || typeof nav.getGamepads !== "function") return;
        let pads: (Gamepad | null)[];
        try {
            pads = Array.from(nav.getGamepads());
        } catch {
            return;
        }
        let gp: Gamepad | null = this.padIndex >= 0 ? pads[this.padIndex] ?? null : null;
        if (!gp) {
            gp = pads.find((p) => !!p && p.connected) ?? null;
            this.padIndex = gp ? gp.index : -1;
        }
        const pad = this.raw.pad;
        if (!gp) {
            pad.connected = false;
            return;
        }
        pad.connected = true;
        pad.lx = gp.axes[0] ?? 0;
        pad.ly = gp.axes[1] ?? 0;
        pad.rx = gp.axes[2] ?? 0;
        pad.ry = gp.axes[3] ?? 0;
        const rt = gp.buttons[7];
        const a = gp.buttons[0];
        pad.fire = this.enabled && ((rt ? rt.value > PAD_FIRE_THRESHOLD || rt.pressed : false) || !!a?.pressed);
        const start = !!gp.buttons[9]?.pressed;
        if (start && !this.padStart) this.cb.onPauseKey();
        this.padStart = start;
        const active = Math.hypot(pad.lx, pad.ly) > 0.35 || Math.hypot(pad.rx, pad.ry) > 0.35 || pad.fire;
        if (active) this.setKind("pad");
    }

    /** Release everything held (pause, blur, retry). */
    clear(): void {
        const r = this.raw;
        r.up = r.down = r.left = r.right = r.fireKey = r.mouseDown = false;
        r.move.active = r.aim.active = false;
        r.move.dx = r.move.dy = r.aim.dx = r.aim.dy = 0;
        r.pad.fire = false;
        this.moveTouch = this.aimTouch = null;
        this.drawRings();
    }

    dispose(): void {
        for (const off of this.offs.splice(0)) off();
    }
}
