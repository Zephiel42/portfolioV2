// DOM input devices for the Voyage: the mouse (window pointermove, so steering keeps working over the
// HUD), touch / pen drags on the game's input layer, the keyboard (window, by KeyboardEvent.code) and
// gamepads (polled each frame, only once one has been seen). They fill a RawInput (see mapInput.ts);
// the last device used decides RawInput.kind.
//
// Hot path: pointermove and keydown handlers only write numbers into the preallocated RawInput (no
// allocation, no layout read: the layer's rect is cached by measure()). The only visual is one soft
// ring placed at a touch's starting point (moved on touch start, never per move).
// dispose() removes every listener.

import { PAD_DEADZONE, clearHeld, codeToDir, emptyRaw, keyAction, type InputKind, type RawInput } from "./mapInput";

export interface DeviceCallbacks {
    /** Escape / P / gamepad Start. */
    onPause(): void;
    /** M. */
    onMute(): void;
    /** The window lost focus, or the gamepad in use was disconnected. */
    onFocusLost(): void;
    /** The input kind changed (HUD hint text). */
    onKind?(kind: InputKind): void;
    /** Any key press or pointer press in the game: a user gesture (unlocks audio). */
    onGesture?(): void;
}

/** Radius of the touch ring (CSS px); the HUD draws the element, devices place it. */
export const TOUCH_RING = 30;
/** Mouse travel (CSS px) that counts as "the player is steering" (hides the hint). */
const MOUSE_ACT_PX = 24;
const PAD_START = 9;

export class InputDevices {
    readonly raw: RawInput;
    /** False while not flying: command keys still work, but nothing steers. */
    enabled = false;
    /** The player steered since the last clearActed() (hides the controls hint). */
    acted = false;
    /** Touch ring element (drawn by the HUD); null hides it. */
    ring: HTMLElement | null = null;
    private left = 0;
    private top = 0;
    private touchId = -1;
    private ox = 0;
    private oy = 0;
    private mouseTravel = 0;
    private lastMx = NaN;
    private lastMy = NaN;
    private padSeen = false;
    private padIndex = -1;
    private padStart = false;
    private disposed = false;

    private readonly onKeyDown = (e: KeyboardEvent): void => this.key(e, true);
    private readonly onKeyUp = (e: KeyboardEvent): void => this.key(e, false);
    private readonly onBlur = (): void => {
        this.clear();
        this.cb.onFocusLost();
    };
    private readonly onMouseMove = (e: PointerEvent): void => {
        if (e.pointerType !== "mouse") return;
        const x = e.clientX - this.left;
        const y = e.clientY - this.top;
        const p = this.raw.pointer;
        p.x = x;
        p.y = y;
        p.seen = true;
        if (this.enabled) {
            if (this.lastMx === this.lastMx) this.mouseTravel += Math.abs(x - this.lastMx) + Math.abs(y - this.lastMy);
            if (this.mouseTravel > MOUSE_ACT_PX) this.acted = true;
            this.setKind("mouse");
        }
        this.lastMx = x;
        this.lastMy = y;
    };
    private readonly onDown = (e: PointerEvent): void => {
        this.cb.onGesture?.();
        if (e.pointerType === "mouse") return;
        e.preventDefault();
        if (!this.enabled || this.touchId !== -1) return;
        try {
            this.layer.setPointerCapture(e.pointerId);
        } catch {
            /* capture is best effort */
        }
        this.touchId = e.pointerId;
        this.ox = e.clientX;
        this.oy = e.clientY;
        const t = this.raw.touch;
        t.active = true;
        t.fresh = true;
        t.dx = t.dy = 0;
        this.acted = true;
        this.setKind("touch");
        this.placeRing(true);
    };
    private readonly onMove = (e: PointerEvent): void => {
        if (e.pointerId !== this.touchId) return;
        this.raw.touch.dx = e.clientX - this.ox;
        this.raw.touch.dy = e.clientY - this.oy;
    };
    private readonly onUp = (e: PointerEvent): void => {
        if (e.pointerId !== this.touchId) return;
        this.touchId = -1;
        this.raw.touch.active = false;
        this.placeRing(false);
    };
    private readonly onContext = (e: Event): void => e.preventDefault();
    private readonly onPadConnected = (): void => {
        this.padSeen = true;
    };
    private readonly onPadDisconnected = (e: GamepadEvent): void => {
        if (e.gamepad.index !== this.padIndex) return;
        this.padIndex = -1;
        this.raw.pad.connected = false;
        this.raw.pad.lx = this.raw.pad.ly = 0;
        if (this.raw.kind === "pad") this.cb.onFocusLost();
    };

    constructor(
        private readonly layer: HTMLElement,
        private readonly cb: DeviceCallbacks,
        kind: InputKind,
    ) {
        this.raw = emptyRaw(kind);
        window.addEventListener("keydown", this.onKeyDown);
        window.addEventListener("keyup", this.onKeyUp);
        window.addEventListener("blur", this.onBlur);
        window.addEventListener("pointermove", this.onMouseMove);
        window.addEventListener("gamepadconnected", this.onPadConnected);
        window.addEventListener("gamepaddisconnected", this.onPadDisconnected);
        layer.addEventListener("pointerdown", this.onDown);
        layer.addEventListener("pointermove", this.onMove);
        layer.addEventListener("pointerup", this.onUp);
        layer.addEventListener("pointercancel", this.onUp);
        layer.addEventListener("lostpointercapture", this.onUp);
        layer.addEventListener("contextmenu", this.onContext);
        this.measure();
    }

    /** Re-read the layer's position (call on resize; pointer positions are relative to it). */
    measure(): void {
        const r = this.layer.getBoundingClientRect();
        this.left = r.left;
        this.top = r.top;
    }

    clearActed(): void {
        this.acted = false;
        this.mouseTravel = 0;
    }

    private setKind(kind: InputKind): void {
        if (this.raw.kind === kind) return;
        this.raw.kind = kind;
        this.cb.onKind?.(kind);
    }

    private key(e: KeyboardEvent, down: boolean): void {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (down) {
            this.cb.onGesture?.();
            const action = keyAction(e.code, e.key);
            if (action) {
                // Never type into a focused field (none in the game, but be safe).
                if (e.repeat) return;
                e.preventDefault();
                if (action === "pause") {
                    this.clear();
                    this.cb.onPause();
                } else this.cb.onMute();
                return;
            }
        }
        const dir = codeToDir(e.code);
        if (!dir) return;
        if (!this.enabled) {
            if (!down) this.raw[dir] = false;
            return;
        }
        e.preventDefault(); // arrows never scroll the page
        this.raw[dir] = down;
        if (down) {
            this.acted = true;
            this.setKind("keys");
        }
    }

    private placeRing(show: boolean): void {
        const el = this.ring;
        if (!el) return;
        if (!show) {
            el.style.opacity = "0";
            return;
        }
        el.style.transform = `translate3d(${(this.ox - this.left - TOUCH_RING).toFixed(1)}px, ${(this.oy - this.top - TOUCH_RING).toFixed(1)}px, 0)`;
        el.style.opacity = "1";
    }

    /** Poll the gamepad (once per frame). Nothing happens until a gamepad has been connected. */
    poll(): void {
        if (!this.padSeen || this.disposed) return;
        const nav = typeof navigator !== "undefined" ? navigator : null;
        if (!nav || typeof nav.getGamepads !== "function") return;
        let pads: (Gamepad | null)[];
        try {
            pads = nav.getGamepads();
        } catch {
            return;
        }
        let gp: Gamepad | null = this.padIndex >= 0 ? (pads[this.padIndex] ?? null) : null;
        if (!gp || !gp.connected) {
            gp = null;
            for (let i = 0; i < pads.length; i++) {
                const p = pads[i];
                if (p && p.connected) {
                    gp = p;
                    break;
                }
            }
            this.padIndex = gp ? gp.index : -1;
        }
        const pad = this.raw.pad;
        if (!gp) {
            pad.connected = false;
            pad.lx = pad.ly = 0;
            return;
        }
        pad.connected = true;
        const lx = gp.axes[0] ?? 0;
        const ly = gp.axes[1] ?? 0;
        pad.lx = this.enabled ? lx : 0;
        pad.ly = this.enabled ? ly : 0;
        const start = !!gp.buttons[PAD_START]?.pressed;
        if (start && !this.padStart) {
            this.cb.onGesture?.();
            this.cb.onPause();
        }
        this.padStart = start;
        if (this.enabled && Math.sqrt(lx * lx + ly * ly) > PAD_DEADZONE + 0.15) {
            this.acted = true;
            this.setKind("pad");
        }
    }

    /** Release everything held (pause, blur, retry). */
    clear(): void {
        clearHeld(this.raw);
        if (this.touchId !== -1) {
            try {
                this.layer.releasePointerCapture(this.touchId);
            } catch {
                /* already released */
            }
        }
        this.touchId = -1;
        this.placeRing(false);
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        window.removeEventListener("keydown", this.onKeyDown);
        window.removeEventListener("keyup", this.onKeyUp);
        window.removeEventListener("blur", this.onBlur);
        window.removeEventListener("pointermove", this.onMouseMove);
        window.removeEventListener("gamepadconnected", this.onPadConnected);
        window.removeEventListener("gamepaddisconnected", this.onPadDisconnected);
        const l = this.layer;
        l.removeEventListener("pointerdown", this.onDown);
        l.removeEventListener("pointermove", this.onMove);
        l.removeEventListener("pointerup", this.onUp);
        l.removeEventListener("pointercancel", this.onUp);
        l.removeEventListener("lostpointercapture", this.onUp);
        l.removeEventListener("contextmenu", this.onContext);
        this.ring = null;
    }
}
