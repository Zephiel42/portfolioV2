// Assistant state machine + store, shared by the drawer views. Lives at module level so closing the
// drawer keeps the conversation and lets a model download continue.
import { useSyncExternalStore } from "react";
import { fallbackFor, MODELS, PROMPT_TOKEN_BUDGET, TOP_K, type ModelSize, type ModelSpec } from "./config";
import { detectCapability, specFor, type Capability } from "./engine/capabilities";
import { deleteModelFromCache, freeStorageBytes, isModelCached, isModelServed } from "./engine/cache";
import { engineClient } from "./engine/client";
import kbJson from "./knowledge/kb.generated.json";
import type { KnowledgeBase, Lang } from "./knowledge/types";
import { buildMessages, buildSystemPrompt, type Turn } from "./prompt";
import { buildIndex, detectLang, isAnswerable, retrieve, tokenize, type RetrievalIndex } from "./retrieval";
import { FALLBACK_PAGES, STRINGS } from "./ui/strings";

export const kb = kbJson as KnowledgeBase;
export const KNOWN_PATHS: ReadonlySet<string> = new Set(Object.keys(kb.pages));

export type Phase =
    | "checking" // detecting WebGPU, cache and server files
    | "unsupported" // no WebGPU / adapter / secure context
    | "unavailable" // the server does not host the model files
    | "idle" // ready to download: size warning + Start
    | "loading" // downloading / compiling
    | "ready"
    | "generating"
    | "error";

export type ErrorKind = "network" | "gpu-memory" | "storage" | "gpu" | "generic";

export interface UiMessage {
    id: number;
    role: "user" | "assistant";
    text: string;
    /** Pages retrieved for this answer (shown as "related pages" when the model cites none). */
    sources: string[];
    streaming?: boolean;
    interrupted?: boolean;
    /** Cut at the max_tokens limit. */
    truncated?: boolean;
    failed?: boolean;
    /** Fixed "not on this site" reply, produced without the model. */
    canned?: boolean;
}

export interface SessionState {
    phase: Phase;
    capability: Capability | null;
    spec: ModelSpec | null;
    cached: boolean;
    /** Re-checking the server/cache after a size switch or a delete; the current view stays mounted. */
    refreshing: boolean;
    freeBytes: number | null;
    progress: { value: number; text: string };
    error: { kind: ErrorKind; detail: string } | null;
    messages: UiMessage[];
    /** Decode speed of the last answer (tokens/s), for diagnostics. */
    lastTokensPerSecond: number | null;
}

const SIZE_KEY = "assistant.modelSize";

let state: SessionState = {
    phase: "checking",
    capability: null,
    spec: null,
    cached: false,
    refreshing: false,
    freeBytes: null,
    progress: { value: 0, text: "" },
    error: null,
    messages: [],
    lastTokensPerSecond: null,
};
const listeners = new Set<() => void>();

function set(patch: Partial<SessionState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
}

function updateMessage(id: number, patch: Partial<UiMessage> | ((m: UiMessage) => Partial<UiMessage>)) {
    set({
        messages: state.messages.map((m) => (m.id === id ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m)),
    });
}

export function classifyError(e: unknown): ErrorKind {
    const err = e as { name?: string; message?: string };
    const text = `${err?.name ?? ""} ${err?.message ?? String(e)}`;
    if (/QuotaExceeded|quota|storage/i.test(text)) return "storage";
    if (/DeviceLost|out of memory|OOM|allocat|buffer size|maxBufferSize|maxStorageBufferBindingSize/i.test(text)) return "gpu-memory";
    if (/ShaderF16|FeatureSupport|WebGPU/i.test(text)) return "gpu";
    if (/fetch|network|Failed to load|404|Cannot fetch|NetworkError|integrity/i.test(text)) return "network";
    return "generic";
}

const origin = () => location.origin;
let index: RetrievalIndex | null = null;
let systemPrompt: string | null = null;
let nextId = 1;
let initStarted = false;

function readSize(): ModelSize | null {
    try {
        const v = localStorage.getItem(SIZE_KEY);
        return v === "1.5B" || v === "0.5B" ? v : null;
    } catch {
        return null;
    }
}

/**
 * Re-checks whether `spec` is served / cached. `quiet` keeps the current view mounted (size radios,
 * delete link) instead of swapping it for "Checking…", so keyboard focus is not thrown out.
 */
async function refreshModelState(spec: ModelSpec, quiet = false) {
    set(quiet ? { spec, error: null, refreshing: true } : { phase: "checking", spec, error: null });
    if (engineClient.loadedModel === spec.id) {
        set({ phase: "ready", cached: true, refreshing: false });
        return;
    }
    const [served, cached, freeBytes] = await Promise.all([isModelServed(spec, origin()), isModelCached(spec, origin()), freeStorageBytes()]);
    // Another refresh (a quicker size switch) started meanwhile: its result wins.
    if (state.spec !== spec) return;
    // A model already in the browser cache works even if the server copy disappeared.
    set({ phase: served || cached ? "idle" : "unavailable", cached, freeBytes, refreshing: false });
}

async function init() {
    if (initStarted) return;
    initStarted = true;
    const capability = await detectCapability();
    set({ capability });
    if (!capability.ok) {
        set({ phase: "unsupported" });
        return;
    }
    await refreshModelState(specFor(capability, readSize() ?? capability.recommended));
}

async function selectSize(size: ModelSize) {
    const cap = state.capability;
    if (!cap?.ok || state.phase === "loading" || state.phase === "generating" || state.phase === "checking") return;
    try {
        localStorage.setItem(SIZE_KEY, size);
    } catch {}
    await refreshModelState(specFor(cap, size), true);
}

async function start() {
    const spec = state.spec;
    if (!spec || state.phase === "loading" || state.refreshing) return;
    set({ phase: "loading", error: null, progress: { value: 0, text: "" } });
    try {
        await engineClient.load(spec, (p) => {
            if (state.phase === "loading") set({ progress: { value: p.progress, text: p.text } });
        });
        set({ phase: "ready", cached: true });
    } catch (e) {
        if ((e as Error).name === "AbortError") return; // cancelled by the user
        const kind = classifyError(e);
        // No shader-f16 after all: switch to the f32 build of the same size for the retry.
        let next = spec;
        if (/ShaderF16|FeatureSupport/i.test(`${(e as Error).name} ${(e as Error).message}`)) {
            next = MODELS.find((m) => m.size === spec.size && !m.f16) ?? spec;
        }
        engineClient.dispose(); // a failed reload can leave the GPU device in a bad state
        set({ phase: "error", spec: next, error: { kind, detail: String((e as Error).message ?? e).slice(0, 300) } });
    }
}

function cancelLoad() {
    if (state.phase !== "loading" || !state.spec) return;
    engineClient.dispose();
    void refreshModelState(state.spec); // shards already fetched stay cached: the next Start resumes
}

async function switchToLighter() {
    const fb = state.spec && fallbackFor(state.spec);
    if (!fb) return;
    try {
        localStorage.setItem(SIZE_KEY, fb.size);
    } catch {}
    await refreshModelState(fb);
}

function turns(): Turn[] {
    const out: Turn[] = [];
    for (let i = 0; i + 1 < state.messages.length; i++) {
        const q = state.messages[i];
        const a = state.messages[i + 1];
        if (q.role === "user" && a.role === "assistant" && !a.failed && !a.canned) out.push({ question: q.text, answer: a.text });
    }
    return out;
}

async function ask(question: string, uiLang: Lang) {
    const q = question.trim();
    if (!q || state.phase !== "ready") return;
    index ??= buildIndex(kb.chunks);
    systemPrompt ??= buildSystemPrompt(kb);

    const replyLang = detectLang(q, uiLang);
    // A follow-up without content words ("tell me more") retrieves with the previous question.
    const previous = [...state.messages].reverse().find((m) => m.role === "user")?.text ?? "";
    // Without either ("who is he?"), the About page and the quick resume give the model something to cite.
    const query = tokenize(q).length > 0 ? q : previous ? `${previous} ${q}` : `about profile quick resume ${q}`;
    const retrieved = retrieve(index, query, { k: TOP_K, lang: replyLang });

    // The site does not cover what is asked: answer that directly instead of letting a small model
    // guess (and spend seconds of GPU on it).
    if (!isAnswerable(query, retrieved)) {
        const pages = [...new Set(retrieved.map((r) => r.chunk.path))];
        set({
            messages: [
                ...state.messages,
                { id: nextId++, role: "user", text: q, sources: [] },
                { id: nextId++, role: "assistant", text: STRINGS[replyLang].noInfo, sources: pages.length ? pages : FALLBACK_PAGES.slice(0, 2), canned: true },
            ],
        });
        return;
    }

    const messages = buildMessages({
        system: systemPrompt,
        history: turns(),
        question: q,
        chunks: retrieved.map((r) => r.chunk),
        replyLang,
        budget: PROMPT_TOKEN_BUDGET,
    });
    const sources = [...new Set(retrieved.map((r) => r.chunk.path))];

    const userMsg: UiMessage = { id: nextId++, role: "user", text: q, sources: [] };
    const botMsg: UiMessage = { id: nextId++, role: "assistant", text: "", sources, streaming: true };
    set({ phase: "generating", messages: [...state.messages, userMsg, botMsg] });

    // Batch token updates to one render per frame.
    let pendingText = "";
    let frame = 0;
    const flush = () => {
        frame = 0;
        if (!pendingText) return;
        const add = pendingText;
        pendingText = "";
        updateMessage(botMsg.id, (m) => ({ text: m.text + add }));
    };
    try {
        const { finishReason, usage } = await engineClient.chat(messages, (t) => {
            pendingText += t;
            if (!frame) frame = requestAnimationFrame(flush);
        });
        if (frame) cancelAnimationFrame(frame);
        flush();
        updateMessage(botMsg.id, { streaming: false, interrupted: finishReason === "abort", truncated: finishReason === "length" });
        if (usage?.decode_tokens_per_s) set({ lastTokensPerSecond: Math.round(usage.decode_tokens_per_s * 10) / 10 });
        set({ phase: "ready" });
    } catch (e) {
        if (frame) cancelAnimationFrame(frame);
        flush();
        const kind = classifyError(e);
        updateMessage(botMsg.id, { streaming: false, failed: true });
        if (kind === "gpu-memory" || kind === "gpu" || (e as Error).name === "WorkerError") {
            engineClient.dispose();
            set({ phase: "error", error: { kind, detail: String((e as Error).message ?? e).slice(0, 300) } });
        } else {
            set({ phase: "ready" });
        }
    }
}

function stop() {
    if (state.phase === "generating") engineClient.interrupt();
}

function clear() {
    if (state.phase === "generating") return;
    set({ messages: [] });
}

async function deleteModel() {
    if (state.phase === "generating" || state.phase === "loading") return;
    engineClient.dispose();
    await Promise.all(MODELS.map((m) => deleteModelFromCache(m, origin()).catch(() => undefined)));
    if (state.spec) await refreshModelState(state.spec, true);
}

async function retry() {
    if (!state.spec || !state.capability?.ok) return;
    await refreshModelState(state.spec);
    if (state.phase === "idle") await start();
}

export const session = {
    getState: () => state,
    subscribe(l: () => void) {
        listeners.add(l);
        return () => void listeners.delete(l);
    },
    init,
    selectSize,
    start,
    cancelLoad,
    switchToLighter,
    ask,
    stop,
    clear,
    deleteModel,
    retry,
};

export function useSession(): SessionState {
    return useSyncExternalStore(session.subscribe, session.getState, session.getState);
}
