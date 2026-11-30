// Single place where the WebGL renderer is created (swap point for WebGPU later).
// Starting quality: device hints (cores, memory, touch) and the graphics chip's name (gpu.ts): a
// software renderer or an old integrated chip starts on the low pipeline (a software renderer also at
// pixel ratio 1). Pixel ratio cap 2 (1.5 on touch). While drawing, a frame-rate governor
// (governor.ts) steps down MSAA, the pixel ratio and the voyage's quality when frames are slow.

import * as THREE from "three";
import { buildLadder, FrameGovernor, type PerfStep } from "./governor";
import { classifyGpu, gpuName, type GpuClass } from "./gpu";

export type Quality = "high" | "low";

export interface RendererOptions {
    /** Coarse pointer / touch device. */
    touch: boolean;
    /** Force a quality level (default: detected). */
    quality?: Quality;
    /** Log the detected chip and every governor step to the console (?debug=perf). */
    log?: boolean;
}

export interface RendererHandle {
    readonly renderer: THREE.WebGLRenderer;
    readonly canvas: HTMLCanvasElement;
    /** Starting quality (the cube world's shadows and starfield follow it; fixed). */
    readonly quality: Quality;
    /** What the graphics chip looks like (gpu.ts). */
    readonly gpu: GpuClass;
    /** Current device pixel ratio used. */
    readonly dpr: number;
    /** Current governor step: MSAA and the voyage's live quality. */
    readonly perf: PerfStep;
    setSize(width: number, height: number): void;
    /** Feed one frame interval (ms). May change the pixel ratio and `perf`. */
    sampleFrame(ms: number): void;
    dispose(): void;
}

export function detectQuality(touch: boolean, gpu: GpuClass = "ok"): Quality {
    if (typeof navigator === "undefined") return "low";
    if (gpu !== "ok") return "low";
    const cores = navigator.hardwareConcurrency ?? 4;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    if (touch && (cores <= 4 || mem <= 4)) return "low";
    if (cores <= 2 || mem <= 2) return "low";
    return "high";
}

export function createRenderer(canvas: HTMLCanvasElement, opts: RendererOptions): RendererHandle {
    const deviceDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

    // Throws when WebGL is unavailable; the caller reports it as fatal.
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: deviceDpr < 2,
        alpha: false,
        powerPreference: "high-performance",
        stencil: false,
    });
    const name = gpuName(renderer.getContext());
    const gpu = classifyGpu(name);
    const quality = opts.quality ?? detectQuality(opts.touch, gpu);
    const cap = gpu === "software" ? 1 : opts.touch ? 1.5 : 2;
    const governor = new FrameGovernor(buildLadder({ maxDpr: Math.min(deviceDpr, cap), high: quality === "high", msaa: !opts.touch }));
    let dpr = governor.step.dpr;
    const describe = () => {
        const s = governor.step;
        return `step ${governor.index + 1}/${governor.ladder.length}: pixel ratio ${s.dpr}, MSAA ${s.msaa ? "on" : "off"}, voyage ${s.low ? "low" : "high"}`;
    };
    if (opts.log) console.info(`[perf] GPU "${name || "unknown"}" (${gpu}), starting quality ${quality}; ${describe()}`);

    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.autoClear = false;
    renderer.setClearColor(0x060612, 1);
    renderer.shadowMap.enabled = quality === "high";
    // PCFSoftShadowMap is deprecated (three falls back to PCF with a console warning).
    renderer.shadowMap.type = THREE.PCFShadowMap;

    let w = 1;
    let h = 1;

    const handle: RendererHandle = {
        renderer,
        canvas,
        quality,
        gpu,
        get dpr() {
            return dpr;
        },
        get perf() {
            return governor.step;
        },
        setSize(width: number, height: number) {
            w = Math.max(1, Math.floor(width));
            h = Math.max(1, Math.floor(height));
            renderer.setSize(w, h, false);
        },
        sampleFrame(ms: number) {
            if (!governor.sample(ms)) return;
            if (opts.log) console.info(`[perf] frames too slow/fast, ${describe()}`);
            const next = governor.step.dpr;
            if (next !== dpr) {
                dpr = next;
                renderer.setPixelRatio(dpr);
                renderer.setSize(w, h, false);
            }
        },
        dispose() {
            renderer.dispose();
        },
    };
    return handle;
}
