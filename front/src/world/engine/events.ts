// Engine -> React events and a tiny typed emitter.

import type { FaceId } from "../layout/faceFrames";
import type { PadLayout } from "../layout/worldLayout";
import type { ShipPhase } from "./shipState";

export type WorldEvent =
    | { type: "ready" }
    | { type: "padEnter"; pad: PadLayout }
    | { type: "padProgress"; id: string; progress: number }
    | { type: "faceChange"; from: FaceId; to: FaceId }
    /** The face presented to the camera changed (face-button / 1-6 rotation target, or the
     *  face most turned towards the viewer after a drag / arrow rotation). Fires once on the first frame. */
    | { type: "viewFace"; face: FaceId }
    | { type: "land"; face: FaceId; impact: number }
    /** A click could not be turned into a jump ("can't reach"); the little cube shakes. */
    | { type: "jumpFail"; reason: string }
    /** Spaceship boarding phase changed (see shipState.ts): "boarding" -> "boarded" (Launch / Exit
     *  available) -> "exiting" -> "none", or "boarded" -> "away" (launched) -> "boarded" (landed). */
    | { type: "ship"; phase: ShipPhase }
    | { type: "contextLost" }
    | { type: "fatal"; error: unknown };

export type WorldEventType = WorldEvent["type"];
export type WorldEventOf<K extends WorldEventType> = Extract<WorldEvent, { type: K }>;

export class Emitter {
    private readonly map = new Map<WorldEventType, Set<(e: WorldEvent) => void>>();

    on<K extends WorldEventType>(type: K, fn: (e: WorldEventOf<K>) => void): () => void {
        let set = this.map.get(type);
        if (!set) {
            set = new Set();
            this.map.set(type, set);
        }
        const f = fn as (e: WorldEvent) => void;
        set.add(f);
        return () => {
            set!.delete(f);
        };
    }

    emit(e: WorldEvent): void {
        const set = this.map.get(e.type);
        if (!set) return;
        for (const fn of [...set]) {
            try {
                fn(e);
            } catch (err) {
                console.error("[world] listener error", err);
            }
        }
    }

    clear(): void {
        this.map.clear();
    }
}
