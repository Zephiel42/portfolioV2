// Assistant configuration: which models exist, where they are served from, how big they are.
// Everything is self-hosted under /llm/ on the site's own origin (see README.md and
// front/scripts/fetch-llm.mjs, which downloads exactly these artifacts).
//
// Keep this file free of runtime imports from @mlc-ai/web-llm: it is used by the main-thread
// chunk, which must stay small. Only `import type` is allowed here.
import type { AppConfig, ModelRecord } from "@mlc-ai/web-llm";
import pinned from "./models.json";

/** Model library family of the pinned @mlc-ai/web-llm (0.2.89 uses v0_2_87 "base"). */
export const WEBLLM_LIB_VERSION = pinned.webllmLibVersion;

/** URL prefix (same origin) where models and libraries are served. */
export const LLM_BASE_PATH = "/llm";

export type ModelSize = "1.5B" | "0.5B";

export interface ModelSpec {
    id: string;
    size: ModelSize;
    /** Needs the WebGPU "shader-f16" feature. */
    f16: boolean;
    /** Hugging Face commit the weights were taken from (also part of the served path: immutable URLs). */
    sha: string;
    /** Model library (compiled WebGPU kernels) file name in binary-mlc-llm-libs. */
    lib: string;
    /** SRI hash of the model library. */
    libSri: string;
    /** Download size in bytes (weights + tokenizer + configs + library). */
    downloadBytes: number;
    /** VRAM estimate from web-llm's prebuilt config (context 4096). */
    vramMB: number;
}

// Pinned artifacts (shared with scripts/fetch-llm.mjs). Sizes: weights from the Hugging Face tree
// API at the pinned commit, plus the wasm library.
export const MODELS: readonly ModelSpec[] = pinned.models.map((m) => ({
    id: m.id,
    size: m.size as ModelSize,
    f16: m.f16,
    sha: m.sha,
    lib: m.lib,
    libSri: m.libSri,
    downloadBytes: m.weightsBytes + m.libBytes,
    vramMB: m.vramMB,
}));

/** Context window the engine is configured with (the libraries are compiled for this class). */
export const CONTEXT_WINDOW = 4096;

/** Generation settings: low temperature, short answers, penalties against the loops small models fall into. */
export const GENERATION = {
    temperature: 0.2,
    top_p: 0.9,
    max_tokens: 320,
    repetition_penalty: 1.1,
    frequency_penalty: 0.3,
} as const;

/** Budget for the prompt (system + context + history + question), in estimated tokens. */
export const PROMPT_TOKEN_BUDGET = CONTEXT_WINDOW - GENERATION.max_tokens - 196;

/** Number of knowledge chunks injected per question. */
export const TOP_K = 4;

export function findModel(id: string): ModelSpec | undefined {
    return MODELS.find((m) => m.id === id);
}

export function modelFor(size: ModelSize, f16: boolean): ModelSpec {
    return MODELS.find((m) => m.size === size && m.f16 === f16)!;
}

/** The other size, used as the fallback when the preferred model fails to load. */
export function fallbackFor(spec: ModelSpec): ModelSpec | null {
    return spec.size === "1.5B" ? modelFor("0.5B", spec.f16) : null;
}

export function modelUrl(origin: string, spec: ModelSpec): string {
    // web-llm appends "resolve/main/" unless the URL already contains /resolve/<rev>/.
    return `${origin}${LLM_BASE_PATH}/${spec.id}/resolve/${spec.sha}/`;
}

/**
 * Library builds are pinned by `libsRepoCommit`: its prefix is part of the path, so a new build gets
 * a new URL (the files are served `immutable` and web-llm caches them by URL).
 */
export const LIBS_DIR = pinned.libsRepoCommit.slice(0, 10);

export function modelLibUrl(origin: string, spec: ModelSpec): string {
    return `${origin}${LLM_BASE_PATH}/libs/${WEBLLM_LIB_VERSION}/${LIBS_DIR}/${spec.lib}`;
}

export function toModelRecord(origin: string, spec: ModelSpec): ModelRecord {
    return {
        model: modelUrl(origin, spec),
        model_id: spec.id,
        model_lib: modelLibUrl(origin, spec),
        vram_required_MB: spec.vramMB,
        low_resource_required: true,
        overrides: { context_window_size: CONTEXT_WINDOW },
        ...(spec.f16 ? { required_features: ["shader-f16"] } : {}),
        integrity: { model_lib: spec.libSri, onFailure: "error" },
    };
}

/** Self-hosted AppConfig. Always pass it: without it web-llm falls back to Hugging Face URLs. */
export function buildAppConfig(origin: string): AppConfig {
    return { model_list: MODELS.map((m) => toModelRecord(origin, m)), cacheBackend: "cache" };
}

/** Download / storage size in the UI language: "882 MB" / "882 Mo", "52.3 GB" / "52,3 Go". */
export function formatMB(bytes: number, lang: "en" | "fr"): string {
    const locale = lang === "fr" ? "fr-FR" : "en-US";
    const [mb, gb] = lang === "fr" ? ["Mo", "Go"] : ["MB", "GB"];
    if (bytes >= 1e9) return `${(bytes / 1e9).toLocaleString(locale, { maximumFractionDigits: 1 })} ${gb}`;
    return `${Math.round(bytes / 1e6).toLocaleString(locale)} ${mb}`;
}
