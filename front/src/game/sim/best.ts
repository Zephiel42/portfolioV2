// Best score: localStorage "cubeworld.shooter.best.v1" = JSON {score, wave, at}. Every access is
// wrapped in try/catch; when storage is blocked or throws, an in-memory value is used instead.

export const BEST_KEY = "cubeworld.shooter.best.v1";

export interface BestRecord {
    score: number;
    wave: number;
    /** Epoch ms when it was set. */
    at: number;
}

let memory: BestRecord | null = null;

function storage(): Storage | null {
    try {
        return typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
        return null;
    }
}

function valid(v: unknown): v is BestRecord {
    const r = v as BestRecord;
    return !!r && typeof r === "object" && Number.isFinite(r.score) && r.score >= 0 && Number.isFinite(r.wave) && Number.isFinite(r.at);
}

/** Stored best (or the in-memory fallback). Corrupt values are ignored. */
export function loadBest(): BestRecord | null {
    let stored: BestRecord | null = null;
    try {
        const raw = storage()?.getItem(BEST_KEY);
        if (raw) {
            const v: unknown = JSON.parse(raw);
            if (valid(v)) stored = { score: Math.floor(v.score), wave: Math.floor(v.wave), at: v.at };
        }
    } catch {
        /* blocked storage or corrupt JSON */
    }
    if (memory && (!stored || memory.score > stored.score)) return { ...memory };
    return stored;
}

/** Save if `score` beats the best. Returns true when it is a new best. Never throws. */
export function saveBest(score: number, wave: number, at: number = Date.now()): boolean {
    if (!Number.isFinite(score) || score <= 0) return false;
    const cur = loadBest();
    if (cur && cur.score >= score) return false;
    const rec: BestRecord = { score: Math.floor(score), wave: Math.floor(wave), at };
    memory = rec;
    try {
        storage()?.setItem(BEST_KEY, JSON.stringify(rec));
    } catch {
        /* keep the in-memory value */
    }
    return true;
}

/** Tests only: forget the in-memory fallback. */
export function _resetBestMemory(): void {
    memory = null;
}
