// React boundary of the cube world. The ONLY importer of WorldEngine.
// - The engine is created once per mount in useEffect([]) (StrictMode safe: dispose + recreate).
// - Callbacks live in refs, so changing their identity never rebuilds the renderer.
// - A lost WebGL context remounts the inner component through a React key (max 3 times).

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from "react";
import type { Lang } from "../../i18n/translations";
import { WorldEngine } from "../engine/WorldEngine";
import type { FaceId } from "../layout/faceFrames";
import type { PadLayout } from "../layout/worldLayout";
import type { ShipPhase } from "../engine/shipState";
import type { GameBridge } from "../engine/takeover";

export type { ShipPhase, GameBridge };

export interface WorldCanvasHandle {
    /** Turn the big cube so `face` is shown (three-quarter view). */
    rotateToFace(face: FaceId): void;
    /** Little cube hops in place. */
    hop(): void;
    /** Focus the canvas (keyboard control). */
    focus(): void;
    /** Multiply the camera zoom (factor < 1 zooms in). */
    zoomBy(factor: number): void;
    /** Little cube jumps onto the spaceship's boarding pad (boards at once if already on it). */
    boardShip(): void;
    /** Leave the spaceship (cube slides back out onto the pad). */
    exitShip(): void;
    /** "boarded" -> "away" (take-off hand-off for the space arena). False when not boarded. */
    launchShip(): boolean;
    /** Arena over, ship back on its deck: "away" -> "boarded". */
    shipLanded(): void;
    /** Debug (?launch): board the ship at once. */
    boardInstantly(): void;
    /** Hooks for the space arena, bound to the current engine (after a context-loss remount they do nothing). */
    getGameBridge(): GameBridge;
}

export interface WorldCanvasProps {
    lang: Lang;
    /** Pause simulation and rendering (e.g. while a panel is open). Unpausing re-arms pads. */
    paused?: boolean;
    onPadEnter?: (pad: PadLayout) => void;
    /** The little cube moved to another face. Not fired for the initial face (also after a context-loss remount). */
    onFaceChange?: (face: FaceId, from: FaceId) => void;
    /** The face shown to the viewer changed (rotation target or most camera-facing face). Fires on the
     *  first frame of every engine (incl. after a context-loss remount): use it to drive face UI. */
    onViewFace?: (face: FaceId) => void;
    onReady?: () => void;
    /** WebGL unavailable, a crash in the loop, or the context was lost too often. */
    onFatal?: (error: unknown) => void;
    /** "Can't reach" feedback (the cube already shakes). */
    onJumpFail?: (reason: string) => void;
    onPadProgress?: (id: string, progress: number) => void;
    /** Spaceship boarding phase. A fresh engine (context-loss remount) starts at "none" without an event:
     *  reset ship UI in onReady. */
    onShip?: (phase: ShipPhase) => void;
    className?: string;
    style?: CSSProperties;
}

const MAX_CONTEXT_RESTORES = 3;

const WorldCanvas = forwardRef<WorldCanvasHandle, WorldCanvasProps>(function WorldCanvas(props, ref) {
    const [generation, setGeneration] = useState(0);
    const restores = useRef(0);
    const fatalRef = useRef(props.onFatal);
    fatalRef.current = props.onFatal;

    const onContextLost = () => {
        if (restores.current >= MAX_CONTEXT_RESTORES) {
            fatalRef.current?.(new Error("WebGL context lost"));
            return;
        }
        restores.current++;
        setGeneration((g) => g + 1);
    };

    return <WorldCanvasInner key={generation} {...props} ref={ref} onContextLost={onContextLost} />;
});

export default WorldCanvas;

interface InnerProps extends WorldCanvasProps {
    onContextLost: () => void;
}

const WorldCanvasInner = forwardRef<WorldCanvasHandle, InnerProps>(function WorldCanvasInner(props, ref) {
    const { lang, paused = false, className, style } = props;
    const mountRef = useRef<HTMLDivElement>(null);
    const engineRef = useRef<WorldEngine | null>(null);
    const cb = useRef(props);
    cb.current = props;
    const langRef = useRef(lang);
    langRef.current = lang;
    const pausedRef = useRef(paused);
    pausedRef.current = paused;

    useEffect(() => {
        const mount = mountRef.current;
        if (!mount) return;
        let engine: WorldEngine;
        try {
            engine = new WorldEngine(mount, { lang: langRef.current });
        } catch (error) {
            cb.current.onFatal?.(error);
            return;
        }
        engineRef.current = engine;
        const offs = [
            engine.on("ready", () => cb.current.onReady?.()),
            engine.on("padEnter", (e) => cb.current.onPadEnter?.(e.pad)),
            engine.on("padProgress", (e) => cb.current.onPadProgress?.(e.id, e.progress)),
            engine.on("faceChange", (e) => cb.current.onFaceChange?.(e.to, e.from)),
            engine.on("viewFace", (e) => cb.current.onViewFace?.(e.face)),
            engine.on("jumpFail", (e) => cb.current.onJumpFail?.(e.reason)),
            engine.on("ship", (e) => cb.current.onShip?.(e.phase)),
            engine.on("fatal", (e) => cb.current.onFatal?.(e.error)),
            engine.on("contextLost", () => cb.current.onContextLost()),
        ];
        engine.setPaused(pausedRef.current);
        return () => {
            for (const off of offs) off();
            engineRef.current = null;
            engine.dispose();
        };
    }, []);

    useEffect(() => {
        engineRef.current?.setLabels(lang);
    }, [lang]);

    useEffect(() => {
        engineRef.current?.setPaused(paused);
    }, [paused]);

    useImperativeHandle(
        ref,
        () => ({
            rotateToFace: (face) => engineRef.current?.rotateToFace(face),
            hop: () => engineRef.current?.hop(),
            focus: () => engineRef.current?.focus(),
            zoomBy: (factor) => engineRef.current?.zoomBy(factor),
            boardShip: () => engineRef.current?.boardShip(),
            exitShip: () => engineRef.current?.exitShip(),
            launchShip: () => engineRef.current?.launchShip() ?? false,
            shipLanded: () => engineRef.current?.shipLanded(),
            boardInstantly: () => engineRef.current?.boardInstantly(),
            getGameBridge: () => {
                const engine = engineRef.current;
                return {
                    installTakeover: (t) => {
                        if (!engine || engineRef.current !== engine) return false;
                        engine.setTakeover(t);
                        return true;
                    },
                    shipLanded: () => {
                        if (engine && engineRef.current === engine) engine.shipLanded();
                    },
                };
            },
        }),
        [],
    );

    return (
        <div
            ref={mountRef}
            className={className}
            style={{ position: "absolute", inset: 0, overflow: "hidden", ...style }}
        />
    );
});
