// Seam for the space background. Rendered first with its own camera, then depth is cleared
// and the world is drawn on top. A future SpaceBackground (fBm planets, asteroids, nebula)
// implements the same interface.

import type * as THREE from "three";

export interface BackgroundUpdateContext {
    /** Pointer position in normalised device coords (-1..1), (0,0) when unknown. */
    pointer: { x: number; y: number };
    reducedMotion: boolean;
}

export interface BackgroundInitOptions {
    quality: "high" | "low";
    reducedMotion: boolean;
}

export interface BackgroundLayer {
    readonly scene: THREE.Scene;
    readonly camera: THREE.Camera;
    init(renderer: THREE.WebGLRenderer, opts: BackgroundInitOptions): void;
    /** dt and t in seconds. Must not depend on the big cube's rotation. */
    update(dt: number, t: number, ctx: BackgroundUpdateContext): void;
    resize(width: number, height: number): void;
    /** Whether update() animates (false = can skip frames when nothing else moves). */
    readonly animated: boolean;
    dispose(): void;
}
