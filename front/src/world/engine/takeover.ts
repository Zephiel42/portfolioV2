// Seam between the cube world engine and the lazily loaded space game, "Voyage" (src/game/).
// Type-only: importing it never pulls three.js or the game into a chunk.
//
// While a takeover is installed (WorldEngine.setTakeover), the engine keeps its renderer, loop,
// background and DPR governor, but stops cube input, physics and its own rendering: every frame it
// calls takeover.frame(dt, ctx), and the takeover draws either the cube world (take-off / landing,
// through ctx.renderWorld) or its own scene (the voyage draws its own sky and clears the screen itself,
// so it skips ctx.renderBackground). One WebGL context in total.

import type * as THREE from "three";

export interface ShipModel {
    /** Ship centred on its own origin, nose to -z, up +y (unit scale: about 2.3 u long). */
    readonly group: THREE.Object3D;
    /** Engine flames 0..1. */
    setThrust(k: number): void;
}

export interface TakeoverCtx {
    readonly renderer: THREE.WebGLRenderer;
    /** CSS px of the canvas. */
    readonly width: number;
    readonly height: number;
    readonly reducedMotion: boolean;
    /** Starting quality (from the device). */
    readonly quality: "high" | "low";
    /**
     * Live performance step from the frame-rate governor: `msaa` false drops MSAA, `low` true switches
     * to the low pipeline. Changes while flying when frames are too slow.
     */
    readonly perf: { readonly msaa: boolean; readonly low: boolean };
    /** Coarse pointer device. */
    readonly touch: boolean;
    /** The cube is still turning to show the game face. */
    readonly orienting: boolean;
    /** Clear, draw the starfield (shared with the cube world), clear depth. */
    renderBackground(dt: number): void;
    /** Draw the cube world with its own camera (after renderBackground). */
    renderWorld(): void;
    /**
     * Pose the cube's spaceship for take-off / landing: `lift` (u) along the game face normal, the
     * world camera follows it (`follow` 0..1: look at the ship and pull back 20 %), flames `thrust` 0..1.
     */
    setShipFlight(lift: number, follow: number, thrust: number): void;
    /** A copy of the cube's spaceship for the voyage (shares geometry and materials; do not dispose them). */
    createShipModel(): ShipModel | null;
}

export interface EngineTakeover {
    frame(dt: number, ctx: TakeoverCtx): void;
    resize(width: number, height: number): void;
}

/** What the game gets from the cube world (WorldCanvasHandle.getGameBridge()). */
export interface GameBridge {
    /** Install (or remove with null) the takeover. False when the engine is gone. */
    installTakeover(t: EngineTakeover | null): boolean;
    /** The ship is back on its deck: "away" -> "boarded". */
    shipLanded(): void;
}
