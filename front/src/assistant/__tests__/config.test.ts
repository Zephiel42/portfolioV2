import { describe, expect, it } from "vitest";
import { modelVersion, prebuiltAppConfig } from "@mlc-ai/web-llm";
import { buildAppConfig, fallbackFor, MODELS, modelFor, WEBLLM_LIB_VERSION } from "../config";
import { recommendedSize } from "../engine/capabilities";

describe("model configuration", () => {
    it("matches the model library family of the installed web-llm", () => {
        expect(modelVersion).toBe(`${WEBLLM_LIB_VERSION}/base`);
        for (const m of MODELS) {
            const prebuilt = prebuiltAppConfig.model_list.find((r) => r.model_id === m.id);
            expect(prebuilt, m.id).toBeDefined();
            expect(prebuilt!.model_lib.endsWith(`/${WEBLLM_LIB_VERSION}/base/${m.lib}`), m.id).toBe(true);
        }
    });

    it("builds a self-hosted AppConfig (absolute same-origin URLs, pinned revisions)", () => {
        const cfg = buildAppConfig("https://example.test");
        expect(cfg.cacheBackend).toBe("cache");
        for (const r of cfg.model_list) {
            expect(r.model).toMatch(/^https:\/\/example\.test\/llm\/[^/]+\/resolve\/[0-9a-f]{40}\/$/);
            expect(r.model_lib).toMatch(/^https:\/\/example\.test\/llm\/libs\/v0_2_87\/.+\.wasm$/);
            expect(r.integrity?.model_lib).toMatch(/^sha256-/);
            expect(r.overrides?.context_window_size).toBe(4096);
        }
        expect(JSON.stringify(cfg)).not.toMatch(/huggingface|github/);
    });

    it("requires shader-f16 exactly for the f16 builds", () => {
        const cfg = buildAppConfig("https://example.test");
        for (const m of MODELS) {
            const r = cfg.model_list.find((x) => x.model_id === m.id)!;
            expect(r.required_features?.includes("shader-f16") ?? false).toBe(m.f16);
        }
    });

    it("picks sizes and fallbacks", () => {
        expect(modelFor("1.5B", true).id).toBe("Qwen2.5-1.5B-Instruct-q4f16_1-MLC");
        expect(modelFor("0.5B", false).id).toBe("Qwen2.5-0.5B-Instruct-q4f32_1-MLC");
        expect(fallbackFor(modelFor("1.5B", false))?.id).toBe("Qwen2.5-0.5B-Instruct-q4f32_1-MLC");
        expect(fallbackFor(modelFor("0.5B", true))).toBeNull();
        expect(recommendedSize({ coarsePointer: true })).toBe("0.5B");
        expect(recommendedSize({ coarsePointer: false, deviceMemoryGB: 4 })).toBe("0.5B");
        expect(recommendedSize({ coarsePointer: false, deviceMemoryGB: 8 })).toBe("1.5B");
        expect(recommendedSize({ coarsePointer: false })).toBe("1.5B");
    });
});
