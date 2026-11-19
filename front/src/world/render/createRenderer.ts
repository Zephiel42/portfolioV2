// Single place where the WebGL renderer is created (swap point for WebGPU later).
// DPR policy: cap 2 (1.5 on touch); a frame-time governor lowers / raises it.

import * as THREE from "three";

export type Quality = "high" | "low";

export interface RendererOptions {
    /** Coarse pointer / touch device. */
    touch: boolean;
    /** Force a quality level (default: detected). */
    quality?: Quality;
}

export interface RendererHandle {
    readonly renderer: THREE.WebGLRenderer;
    readonly canvas: HTMLCanvasElement;
    readonly quality: Quality;
    /** Current device pixel ratio used. */
    readonly dpr: number;
    setSize(width: number, height: number): void;
    /** Feed one rendered frame's duration (ms). May change the pixel ratio. */
    sampleFrame(ms: number): void;
    dispose(): void;
}

const DPR_STEP = 0.25;
const DPR_MIN = 0.75;
/** Governor window (frames) and thresholds (average ms per frame). */
const WINDOW = 90;
const SLOW_MS = 21;
const FAST_MS = 13;

export function detectQuality(touch: boolean): Quality {
    if (typeof navigator === "undefined") return "low";
    const cores = navigator.hardwareConcurrency ?? 4;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    if (touch && (cores <= 4 || mem <= 4)) return "low";
    if (cores <= 2 || mem <= 2) return "low";
    return "high";
}

export function createRenderer(canvas: HTMLCanvasElement, opts: RendererOptions): RendererHandle {
    const quality = opts.quality ?? detectQuality(opts.touch);
    const cap = opts.touch ? 1.5 : 2;
    const deviceDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const maxDpr = Math.min(deviceDpr, cap);
    let dpr = maxDpr;

    // Throws when WebGL is unavailable; the caller reports it as fatal.
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: deviceDpr < 2,
        alpha: false,
        powerPreference: "high-performance",
        stencil: false,
    });
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.autoClear = false;
    renderer.setClearColor(0x060612, 1);
    renderer.shadowMap.enabled = quality === "high";
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    let w = 1;
    let h = 1;
    let sum = 0;
    let count = 0;
    let fastWindows = 0;

    const handle: RendererHandle = {
        renderer,
        canvas,
        quality,
        get dpr() {
            return dpr;
        },
        setSize(width: number, height: number) {
            w = Math.max(1, Math.floor(width));
            h = Math.max(1, Math.floor(height));
            renderer.setSize(w, h, false);
        },
        sampleFrame(ms: number) {
            if (!(ms > 0) || ms > 250) return; // ignore stalls (tab switches, GC)
            sum += ms;
            count++;
            if (count < WINDOW) return;
            const avg = sum / count;
            sum = 0;
            count = 0;
            let next = dpr;
            if (avg > SLOW_MS) {
                next = Math.max(DPR_MIN, dpr - DPR_STEP);
                fastWindows = 0;
            } else if (avg < FAST_MS) {
                // Raise slowly: two consecutive fast windows.
                if (++fastWindows >= 2) {
                    next = Math.min(maxDpr, dpr + DPR_STEP);
                    fastWindows = 0;
                }
            } else {
                fastWindows = 0;
            }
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
