// Pad dwell trigger with re-arm latch. Pure module.
// A pad fires once the body has stood grounded on it (planar distance < r, slow) for PAD_DWELL.
// It re-arms only after the body leaves 1.3 r (or changes face).

import type { FaceId } from "../layout/faceFrames";
import { PAD_DWELL, PAD_MAX_SPEED, PAD_REARM_FACTOR } from "./constants";

export interface PadDesc {
    face: FaceId;
    u: number;
    v: number;
    r: number;
    id: string;
}

export interface PadBodyState {
    face: FaceId;
    /** Centroid in the face frame. */
    u: number;
    v: number;
    /** Centroid height above the face surface (pads only count at ground level). */
    h: number;
    grounded: boolean;
    speed: number;
}

export type PadEvent = { type: "padProgress"; id: string; progress: number } | { type: "padEnter"; id: string };

export interface PadTriggerOptions {
    dwell?: number;
    maxSpeed?: number;
    rearmFactor?: number;
    /** Max centroid height above the face for the body to count as standing on a pad. */
    maxHeight?: number;
}

interface PadState {
    pad: PadDesc;
    progress: number;
    armed: boolean;
}

export class PadTrigger {
    private readonly states: PadState[];
    private readonly dwell: number;
    private readonly maxSpeed: number;
    private readonly rearm: number;
    private readonly maxHeight: number;

    constructor(pads: readonly PadDesc[], opts: PadTriggerOptions = {}) {
        this.states = pads.map((pad) => ({ pad, progress: 0, armed: true }));
        this.dwell = opts.dwell ?? PAD_DWELL;
        this.maxSpeed = opts.maxSpeed ?? PAD_MAX_SPEED;
        this.rearm = opts.rearmFactor ?? PAD_REARM_FACTOR;
        this.maxHeight = opts.maxHeight ?? 0.6;
    }

    /** Progress 0..1 of a pad (0 if unknown). */
    progress(id: string): number {
        const s = this.states.find((x) => x.pad.id === id);
        return s ? s.progress / this.dwell : 0;
    }

    isArmed(id: string): boolean {
        return this.states.find((x) => x.pad.id === id)?.armed ?? false;
    }

    /** Clear progress; optionally disarm every pad the body currently overlaps (e.g. after closing a panel). */
    reset(body?: PadBodyState): void {
        for (const s of this.states) {
            s.progress = 0;
            s.armed = body ? !(body.face === s.pad.face && this.planar(s.pad, body) < s.pad.r * this.rearm) : true;
        }
    }

    update(dt: number, body: PadBodyState): PadEvent[] {
        const out: PadEvent[] = [];
        for (const s of this.states) {
            const { pad } = s;
            const sameFace = body.face === pad.face;
            const d = sameFace ? this.planar(pad, body) : Infinity;
            if (!s.armed) {
                if (d > pad.r * this.rearm) s.armed = true;
                else continue;
            }
            const on = sameFace && d < pad.r && body.grounded && body.h < this.maxHeight && body.speed < this.maxSpeed;
            const before = s.progress;
            if (on) {
                s.progress = Math.min(this.dwell, s.progress + dt);
                if (s.progress >= this.dwell - 1e-9) {
                    s.progress = 0;
                    s.armed = false;
                    out.push({ type: "padProgress", id: pad.id, progress: 1 });
                    out.push({ type: "padEnter", id: pad.id });
                    out.push({ type: "padProgress", id: pad.id, progress: 0 });
                    continue;
                }
            } else {
                s.progress = 0;
            }
            if (s.progress !== before) out.push({ type: "padProgress", id: pad.id, progress: s.progress / this.dwell });
        }
        return out;
    }

    private planar(pad: PadDesc, b: PadBodyState): number {
        return Math.hypot(b.u - pad.u, b.v - pad.v);
    }
}
