// Pure gesture reducer: pointer events -> click | drag | pinch actions. No DOM.
//
// A press becomes a drag after moving DRAG_PX_MOUSE (mouse/pen) or DRAG_PX_TOUCH (touch) px,
// or when it moves at all after HOLD_MS; otherwise its release is a click, provided it is released
// within TAP_MS (slow, deliberate touch taps still count; only movement turns a press into a drag). A second pointer starts a pinch; after a
// pinch nothing fires until every pointer is up.

export const DRAG_PX_MOUSE = 6;
export const DRAG_PX_TOUCH = 10;
export const HOLD_MS = 220;
/** A stationary press released within this time is a click (longer presses do nothing). */
export const TAP_MS = 600;

export type PointerKind = "mouse" | "touch" | "pen";

export type GestureInput =
    | { type: "down"; id: number; x: number; y: number; t: number; pointerType: PointerKind; button?: number }
    | { type: "move"; id: number; x: number; y: number; t: number }
    | { type: "up"; id: number; x: number; y: number; t: number }
    | { type: "cancel"; id: number; t: number };

export type GestureAction =
    | { type: "press"; x: number; y: number; pointerType: PointerKind }
    | { type: "click"; x: number; y: number; pointerType: PointerKind }
    | { type: "dragStart"; x: number; y: number; pointerType: PointerKind }
    | { type: "drag"; dx: number; dy: number; x: number; y: number; t: number }
    | { type: "dragEnd"; t: number }
    | { type: "pinchStart" }
    | { type: "pinch"; scale: number }
    | { type: "pinchEnd" };

interface Ptr {
    readonly id: number;
    readonly x: number;
    readonly y: number;
    readonly sx: number;
    readonly sy: number;
    readonly t0: number;
}

export interface GestureState {
    readonly phase: "idle" | "pending" | "drag" | "pinch" | "done";
    readonly pointerType: PointerKind;
    readonly pointers: readonly Ptr[];
    /** Last pinch distance (px). */
    readonly pinchDist: number;
}

export const initialGestureState: GestureState = { phase: "idle", pointerType: "mouse", pointers: [], pinchDist: 0 };

export interface GestureResult {
    state: GestureState;
    actions: GestureAction[];
}

const dist2 = (a: Ptr) => Math.hypot(a.x - a.sx, a.y - a.sy);
const span = (p: readonly Ptr[]) => (p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0);
const thresholdFor = (k: PointerKind) => (k === "touch" ? DRAG_PX_TOUCH : DRAG_PX_MOUSE);

export function reduceGesture(state: GestureState, ev: GestureInput): GestureResult {
    const actions: GestureAction[] = [];
    switch (ev.type) {
        case "down": {
            if (ev.pointerType === "mouse" && ev.button !== undefined && ev.button !== 0) return { state, actions };
            const p: Ptr = { id: ev.id, x: ev.x, y: ev.y, sx: ev.x, sy: ev.y, t0: ev.t };
            const pointers = [...state.pointers.filter((q) => q.id !== ev.id), p];
            if (pointers.length === 1) {
                actions.push({ type: "press", x: ev.x, y: ev.y, pointerType: ev.pointerType });
                return { state: { phase: "pending", pointerType: ev.pointerType, pointers, pinchDist: 0 }, actions };
            }
            if (pointers.length === 2) {
                if (state.phase === "drag") actions.push({ type: "dragEnd", t: ev.t });
                actions.push({ type: "pinchStart" });
                return { state: { ...state, phase: "pinch", pointers, pinchDist: span(pointers) }, actions };
            }
            return { state: { ...state, pointers }, actions };
        }
        case "move": {
            const i = state.pointers.findIndex((q) => q.id === ev.id);
            if (i < 0) return { state, actions };
            const old = state.pointers[i];
            const p: Ptr = { ...old, x: ev.x, y: ev.y };
            const pointers = state.pointers.map((q, k) => (k === i ? p : q));
            if (state.phase === "pending") {
                if (dist2(p) >= thresholdFor(state.pointerType) || ev.t - p.t0 >= HOLD_MS) {
                    actions.push({ type: "dragStart", x: p.sx, y: p.sy, pointerType: state.pointerType });
                    actions.push({ type: "drag", dx: ev.x - p.sx, dy: ev.y - p.sy, x: ev.x, y: ev.y, t: ev.t });
                    return { state: { ...state, phase: "drag", pointers }, actions };
                }
                return { state: { ...state, pointers }, actions };
            }
            if (state.phase === "drag") {
                actions.push({ type: "drag", dx: ev.x - old.x, dy: ev.y - old.y, x: ev.x, y: ev.y, t: ev.t });
                return { state: { ...state, pointers }, actions };
            }
            if (state.phase === "pinch") {
                const d = span(pointers);
                if (state.pinchDist > 0 && d > 0) actions.push({ type: "pinch", scale: d / state.pinchDist });
                return { state: { ...state, pointers, pinchDist: d > 0 ? d : state.pinchDist }, actions };
            }
            return { state: { ...state, pointers }, actions };
        }
        case "up":
        case "cancel": {
            const i = state.pointers.findIndex((q) => q.id === ev.id);
            if (i < 0) return { state, actions };
            const p = state.pointers[i];
            const pointers = state.pointers.filter((q) => q.id !== ev.id);
            let phase = state.phase;
            if (state.phase === "pending") {
                if (ev.type === "up") {
                    const moved = Math.hypot(ev.x - p.sx, ev.y - p.sy);
                    if (moved < thresholdFor(state.pointerType) && ev.t - p.t0 < TAP_MS) {
                        actions.push({ type: "click", x: ev.x, y: ev.y, pointerType: state.pointerType });
                    }
                }
                phase = "done";
            } else if (state.phase === "drag") {
                actions.push({ type: "dragEnd", t: ev.t });
                phase = "done";
            } else if (state.phase === "pinch") {
                actions.push({ type: "pinchEnd" });
                phase = "done";
            }
            if (pointers.length === 0) phase = "idle";
            return { state: { ...state, phase, pointers, pinchDist: 0 }, actions };
        }
    }
}

/** Convenience: true when a pending press has been held long enough to become a drag (for timers). */
export function holdExpired(state: GestureState, t: number): boolean {
    return state.phase === "pending" && state.pointers.length === 1 && t - state.pointers[0].t0 >= HOLD_MS;
}
