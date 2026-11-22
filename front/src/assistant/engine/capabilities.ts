// What this browser/device can run, decided on the main thread before anything is downloaded.
import { modelFor, type ModelSize, type ModelSpec } from "../config";

// Minimal WebGPU typing (the project does not pull in @webgpu/types globally).
interface GpuAdapterLike {
    features: { has(name: string): boolean };
    info?: { vendor?: string; architecture?: string; description?: string };
}
interface GpuLike {
    requestAdapter(opts?: { powerPreference?: "high-performance" | "low-power" }): Promise<GpuAdapterLike | null>;
}

export type Capability =
    | { ok: true; f16: boolean; recommended: ModelSize; gpu: string }
    | { ok: false; reason: "insecure" | "no-webgpu" | "no-adapter" };

/** Small devices (touch-first or <= 4 GB RAM reported) get the 0.5B model by default. */
export function recommendedSize(env: { coarsePointer: boolean; deviceMemoryGB?: number }): ModelSize {
    if (env.coarsePointer) return "0.5B";
    if (env.deviceMemoryGB !== undefined && env.deviceMemoryGB <= 4) return "0.5B";
    return "1.5B";
}

export async function detectCapability(): Promise<Capability> {
    if (typeof window === "undefined") return { ok: false, reason: "no-webgpu" };
    // The Cache API and WebGPU both require a secure context (https or localhost).
    if (!window.isSecureContext) return { ok: false, reason: "insecure" };
    const gpu = (navigator as Navigator & { gpu?: GpuLike }).gpu;
    if (!gpu) return { ok: false, reason: "no-webgpu" };
    let adapter: GpuAdapterLike | null = null;
    try {
        // Same request as web-llm's, so the feature check matches the adapter it will use.
        adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
    } catch {
        adapter = null;
    }
    if (!adapter) return { ok: false, reason: "no-adapter" };
    const f16 = adapter.features.has("shader-f16");
    const recommended = recommendedSize({
        coarsePointer: !!window.matchMedia?.("(pointer: coarse)").matches,
        deviceMemoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    });
    const info = adapter.info;
    const gpuName = [info?.vendor, info?.architecture || info?.description].filter(Boolean).join(" ");
    return { ok: true, f16, recommended, gpu: gpuName };
}

export function specFor(cap: Extract<Capability, { ok: true }>, size: ModelSize): ModelSpec {
    return modelFor(size, cap.f16);
}
