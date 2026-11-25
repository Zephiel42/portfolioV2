// Lazy root of the space shooter (loaded by pages/Home.tsx with React.lazy, only on boarding / Launch).
// Mounts the full-screen game overlay above the cube canvas, creates the GameHost (which takes over
// the cube world's renderer through the bridge: one WebGL context), and renders the React HUD from
// the host's store. onDone fires once the ship has landed back on the cube.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLang } from "../../context/LangContext";
import { useNarrow } from "../../hooks/useNarrow";
import type { GameBridge } from "../../world/engine/takeover";
import { GameHost, type GameDebug, type HudSnapshot } from "../host/GameHost";
import { focusRing } from "./Dialog";
import { fill, fmtNum } from "./format";
import { ControlsHint, GameHUD, StickRing } from "./GameHUD";
import { GameOver, PauseMenu } from "./Menus";

export interface SpaceGameProps {
    bridge: GameBridge;
    /** Debug options (?launch=arena, ?wave=N, ?demo=S). */
    debug?: GameDebug;
    onDone(): void;
}

const noopSubscribe = () => () => {};
const EMPTY = null as HudSnapshot | null;
const getEmpty = () => EMPTY;

const CSS = `
${focusRing}
@keyframes cg-pop { from { opacity: 0; transform: scale(0.85); } 12% { opacity: 1; transform: scale(1.04); } 20% { transform: scale(1); } to { opacity: 1; } }
.cg-banner { animation: cg-pop 1.4s ease-out both; }
.cg-fade { transition: opacity 0.3s; }
@media (prefers-reduced-motion: reduce) {
  .cg-banner { animation: none; }
  .cg-fade { transition: none; }
}
`;

const srOnly = { position: "absolute" as const, width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", margin: -1, whiteSpace: "nowrap" as const };

export default function SpaceGame({ bridge, debug, onDone }: SpaceGameProps) {
    const { t, lang } = useLang();
    const narrow = useNarrow("(max-width: 640px)");
    const layerRef = useRef<HTMLDivElement>(null);
    const warpRef = useRef<HTMLDivElement>(null);
    const moveRing = useRef<HTMLDivElement>(null);
    const aimRing = useRef<HTMLDivElement>(null);
    const knobs = useRef<{ move: HTMLDivElement | null; aim: HTMLDivElement | null }>({ move: null, aim: null });
    const [host, setHost] = useState<GameHost | null>(null);
    const doneRef = useRef(onDone);
    doneRef.current = onDone;

    useEffect(() => {
        const layer = layerRef.current;
        if (!layer) return;
        const h = new GameHost({ bridge, layer, warp: warpRef.current, debug, onDone: () => doneRef.current() });
        h.rings = { move: moveRing.current, moveKnob: knobs.current.move, aim: aimRing.current, aimKnob: knobs.current.aim };
        if (!h.start()) {
            h.dispose();
            doneRef.current();
            return;
        }
        setHost(h);
        layer.focus({ preventScroll: true });
        return () => {
            h.dispose();
            setHost(null);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- debug options are fixed per launch
    }, [bridge]);

    const s = useSyncExternalStore(host?.subscribe ?? noopSubscribe, host?.getSnapshot ?? getEmpty, getEmpty);

    // Live region: wave starts, boss, power-ups, game over (never per kill).
    const a = s?.announce;
    let announce = "";
    if (a) {
        if (a.kind === "wave") announce = fill(t.game.announceWave, { n: a.n });
        else if (a.kind === "boss") announce = `${t.game.bossIncoming}: ${t.game.bosses[a.boss]}`;
        else if (a.kind === "power") announce = t.game.power[a.power];
        else announce = fill(t.game.announceGameOver, { score: fmtNum(a.score, lang), wave: a.wave }) + (a.newBest ? ` ${t.game.newBest}` : "");
    }

    const inArena = !!s && (s.state === "playing" || s.state === "paused" || s.state === "dying" || s.state === "over");

    return (
        <div role="application" aria-label={t.game.label} style={{ position: "absolute", inset: 0, zIndex: 30, overflow: "hidden" }}>
            <style>{CSS}</style>
            {/* Input layer: pointer input for the ship; keeps the cube canvas below from seeing it. */}
            <div
                ref={layerRef}
                tabIndex={-1}
                style={{ position: "absolute", inset: 0, touchAction: "none", outline: "none", cursor: inArena && s?.kind !== "touch" ? "crosshair" : "default", userSelect: "none", WebkitUserSelect: "none" }}
            />
            <StickRing ref={moveRing} knobRef={(el) => (knobs.current.move = el)} />
            <StickRing ref={aimRing} knobRef={(el) => (knobs.current.aim = el)} />

            {s && inArena && host && (
                <>
                    <GameHUD s={s} t={t} lang={lang} narrow={narrow} onPause={() => host.pause()} />
                    <ControlsHint s={s} t={t} visible={s.hint && s.state === "playing"} />
                    {s.state === "paused" && <PauseMenu t={t} onResume={() => host.resume()} onQuit={() => host.quit()} />}
                    {s.state === "over" && s.over && <GameOver t={t} lang={lang} stats={s.over} onRetry={() => host.retry()} onQuit={() => host.quit()} />}
                </>
            )}

            <div
                ref={warpRef}
                aria-hidden="true"
                style={{ position: "absolute", inset: 0, opacity: 0, pointerEvents: "none", background: "radial-gradient(circle at 50% 50%, #3b82f6 0%, #1e3a8a 35%, #060612 75%)" }}
            />
            <div aria-live="polite" style={srOnly}>
                {announce}
            </div>
        </div>
    );
}
