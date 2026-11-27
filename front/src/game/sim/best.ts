// Best voyage: localStorage "cubeworld.voyage.best.v1" = JSON {score, stars, progress, at}. Each
// figure is the best ever on its own (best score, best stars, furthest progress); `at` is when the
// best score was set. Every access is wrapped in try/catch; when storage is blocked or throws, an
// in-memory value is used instead, so nothing here ever throws.

import type { VoyageResult } from "./types";

export const BEST_KEY = "cubeworld.voyage.best.v1";

export interface BestRecord {
    score: number;
    /** 0..3 */
    stars: number;
    /** 0..1 along the voyage. */
    progress: number;
    /** Epoch ms when the best score was set. */
    at: number;
}

let memory: BestRecord | null = null;

function storage(): Storage | null {
    try {
        return typeof localStorage !== "undefined" && localStorage ? localStorage : null;
    } catch {
        return null;
    }
}

function parse(v: unknown): BestRecord | null {
    if (!v || typeof v !== "object") return null;
    const r = v as Record<string, unknown>;
    const { score, stars, progress, at } = r;
    if (typeof score !== "number" || !Number.isFinite(score) || score < 0) return null;
    if (typeof stars !== "number" || !Number.isFinite(stars) || stars < 0 || stars > 3) return null;
    if (typeof progress !== "number" || !Number.isFinite(progress) || progress < 0 || progress > 1) return null;
    if (typeof at !== "number" || !Number.isFinite(at)) return null;
    return { score: Math.floor(score), stars: Math.floor(stars), progress, at };
}

const better = (a: BestRecord | null, b: BestRecord | null): BestRecord | null => {
    if (!a) return b;
    if (!b) return a;
    return {
        score: Math.max(a.score, b.score),
        stars: Math.max(a.stars, b.stars),
        progress: Math.max(a.progress, b.progress),
        at: a.score >= b.score ? a.at : b.at,
    };
};

/** Stored best (merged with the in-memory fallback). Corrupt values are ignored. */
export function loadBest(): BestRecord | null {
    let stored: BestRecord | null = null;
    try {
        const raw = storage()?.getItem(BEST_KEY);
        if (raw) stored = parse(JSON.parse(raw));
    } catch {
        /* blocked storage or corrupt JSON */
    }
    const b = better(stored, memory);
    return b ? { ...b } : null;
}

/**
 * Record a finished run. newBest is true when its score beats the previous best score (a first run
 * with a positive score included). Stars and progress are kept at their best independently.
 */
export function saveBest(result: VoyageResult, at: number = Date.now()): { newBest: boolean; best: BestRecord | null } {
    const prev = loadBest();
    const score = Number.isFinite(result.score) ? Math.max(0, Math.floor(result.score)) : 0;
    const stars = Number.isFinite(result.stars) ? Math.min(3, Math.max(0, Math.floor(result.stars))) : 0;
    const progress = Number.isFinite(result.progress) ? Math.min(1, Math.max(0, result.progress)) : 0;
    const newBest = score > (prev?.score ?? 0);
    const rec = better(prev, { score, stars, progress, at: Number.isFinite(at) ? at : 0 })!;
    if (prev && !newBest && rec.stars === prev.stars && rec.progress === prev.progress) return { newBest, best: prev };
    if (!prev && score <= 0 && stars <= 0 && progress <= 0) return { newBest, best: null };
    memory = rec;
    try {
        storage()?.setItem(BEST_KEY, JSON.stringify(rec));
    } catch {
        /* keep the in-memory value */
    }
    return { newBest, best: { ...rec } };
}

/** Tests only: forget the in-memory fallback. */
export function _resetBestMemory(): void {
    memory = null;
}
