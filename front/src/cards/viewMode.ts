// Home view mode (3D cube or simple cards): parsing, persistence and the initial choice.
// No React: safe in the entry chunk (HomeGate / Welcome use it to decide what to prefetch). The only
// DOM access is the memoised WebGL probe, injectable for tests.
import { hasWebGL } from "./webgl";

export type ViewMode = "cube" | "cards";

/** localStorage key of the visitor's last explicit choice. */
export const MODE_KEY = "cw.viewMode";

/** "cards" / "cube" (any case, trimmed) -> ViewMode; anything else -> null. */
export function parseMode(v: string | null | undefined): ViewMode | null {
    const s = v?.trim().toLowerCase();
    return s === "cube" || s === "cards" ? s : null;
}

type Reader = Pick<Storage, "getItem">;
type Writer = Pick<Storage, "setItem">;

function browserStorage(): Storage | undefined {
    try {
        return typeof window !== "undefined" ? window.localStorage : undefined;
    } catch {
        return undefined; // access itself can throw (blocked site data)
    }
}

export function readStoredMode(storage?: Reader): ViewMode | null {
    try {
        const s = storage ?? browserStorage();
        return s ? parseMode(s.getItem(MODE_KEY)) : null;
    } catch {
        return null;
    }
}

export function writeStoredMode(mode: ViewMode, storage?: Writer): void {
    try {
        (storage ?? browserStorage())?.setItem(MODE_KEY, mode);
    } catch {
        /* storage blocked: the choice lasts for this page view only */
    }
}

export interface InitialModeInput {
    /** ?mode= URL override (never persisted). */
    param: ViewMode | null;
    /** Last explicit choice. */
    stored: ViewMode | null;
    /** ?launch debug entry (boards the ship at once): needs the cube. */
    launch: boolean;
    /** WebGL probe; only called when the cube is the candidate. */
    webgl: () => boolean;
}

/** `forced`: the cube was wanted but WebGL is unavailable (cards shown, switch hidden). */
export function resolveInitialMode({ param, stored, launch, webgl }: InitialModeInput): { mode: ViewMode; forced: boolean } {
    const candidate: ViewMode = launch ? "cube" : (param ?? stored ?? "cube");
    if (candidate === "cube" && !webgl()) return { mode: "cards", forced: true };
    return { mode: candidate, forced: false };
}

/**
 * Will this visit of "/" most likely start in the cube? Used to prefetch the 3D chunk (three.js) in
 * parallel with Home, and to skip it for card-mode visitors and for devices without WebGL (cards
 * forced). The WebGL probe only runs when the cube is the candidate.
 */
export function likelyCube(search: string, storage?: Reader, webgl: () => boolean = hasWebGL): boolean {
    const q = new URLSearchParams(search);
    const candidate = q.has("launch") ? "cube" : (parseMode(q.get("mode")) ?? readStoredMode(storage) ?? "cube");
    return candidate === "cube" && webgl();
}
