/**
 * Decides whether the visitor has already passed the /welcome splash.
 * Several sources are OR-ed so the site never loops /  <-> /welcome when
 * storage is blocked (private mode, disabled cookies, SSR).
 */
const STORAGE_KEY = "cw.welcomed";

let memFlag = false;

function readStorage(): boolean {
    try {
        return typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
        return false;
    }
}

function hasSkipParam(): boolean {
    try {
        return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("skip");
    } catch {
        return false;
    }
}

export function hasWelcomed(): boolean {
    return memFlag || readStorage() || hasSkipParam();
}

export function markWelcomed(): void {
    memFlag = true;
    try {
        if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
        /* storage blocked: the in-memory flag is enough for this session */
    }
}
