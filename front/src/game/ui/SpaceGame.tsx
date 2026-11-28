// Lazy root of "Voyage", the space flight game (loaded by pages/Home.tsx with React.lazy, only on
// boarding / Launch). Mounts the full-screen game overlay above the cube canvas, creates the
// GameHost (which takes over the cube world's renderer through the bridge: one WebGL context), and
// renders the React HUD, the menus and the aria-live announcements from the host's store.
// onDone fires once the ship has landed back on the cube.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLang } from "../../context/LangContext";
import { useNarrow } from "../../hooks/useNarrow";
import type { Lang, Translations } from "../../i18n/translations";
import type { GameBridge } from "../../world/engine/takeover";
import { inVoyage } from "../host/flow";
import { GameHost, type Announcement, type GameDebug, type HudSnapshot } from "../host/GameHost";
import { focusRing } from "./Dialog";
import { fill, fmtNum, fmtPercent, starsText } from "./format";
import { COLORS, ControlsHint, GameHUD, TouchRing } from "./GameHUD";
import { PauseMenu, ResultScreen } from "./Menus";

export interface SpaceGameProps {
    bridge: GameBridge;
    /** Debug options (?launch=arena, &sector=N, &demo=S, &autopilot, &seed=N, &quality=). */
    debug?: GameDebug;
    /** Launched from the card view (no cube take-off / landing: see GameHostOptions.solo). */
    solo?: boolean;
    onDone(): void;
}

const noopSubscribe = () => () => {};
const EMPTY = null as HudSnapshot | null;
const getEmpty = () => EMPTY;

const CSS = `
${focusRing}
@keyframes cg-banner { 0% { opacity: 0; transform: translateY(-10px) scale(0.97); } 12% { opacity: 1; transform: none; } 78% { opacity: 1; } 100% { opacity: 0; } }
@keyframes cg-toast { 0% { opacity: 0; transform: translateY(8px); } 14% { opacity: 1; transform: none; } 80% { opacity: 1; } 100% { opacity: 0; } }
@keyframes cg-fadeonly { 0% { opacity: 0; } 12% { opacity: 1; } 80% { opacity: 1; } 100% { opacity: 0; } }
@keyframes cg-flash { 0% { opacity: 0; } 12% { opacity: 1; } 100% { opacity: 0; } }
@keyframes cg-flash-soft { 0% { opacity: 0; } 20% { opacity: 0.5; } 100% { opacity: 0; } }
@keyframes cg-star { 0% { opacity: 0; transform: scale(0.4) rotate(-25deg); } 70% { opacity: 1; transform: scale(1.15); } 100% { opacity: 1; transform: none; } }
@keyframes cg-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
.cg-banner { animation: cg-banner 2.8s ease-out both; }
.cg-toast { animation: cg-toast 1.5s ease-out both; }
.cg-fade { transition: opacity 0.35s; }
.cg-bar, .cg-marker { transition: width 0.12s linear, left 0.12s linear; }
.cg-ring { transition: stroke-dashoffset 0.12s linear; }
.cg-touch { transition: opacity 0.2s; }
.cg-star { animation: cg-star 0.45s ease-out both; transform-origin: 50% 50%; }
.cg-low { animation: cg-pulse 1.1s ease-in-out infinite; }
.cg-flash { position: absolute; inset: 0; pointer-events: none; opacity: 0; box-shadow: inset 0 0 90px 20px ${COLORS.hit}b3; animation: cg-flash 0.55s ease-out both; }
@media (prefers-reduced-motion: reduce) {
  .cg-banner, .cg-toast { animation-name: cg-fadeonly; }
  .cg-fade, .cg-touch, .cg-bar, .cg-marker, .cg-ring { transition: none; }
  .cg-star { animation: none; }
  .cg-low { animation: none; }
  .cg-flash { animation-name: cg-flash-soft; animation-duration: 0.8s; }
}
`;

const srOnly = { position: "absolute" as const, width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", margin: -1, whiteSpace: "nowrap" as const };

/** The live-region text for an announcement ("" for none). */
function announcement(a: Announcement | null | undefined, t: Translations, lang: Lang): string {
    if (!a) return "";
    const g = t.game;
    let text: string;
    switch (a.kind) {
        case "sector":
            text = fill(g.announceSector, { n: a.index + 1, name: g.sectors[a.sector] });
            break;
        case "hit":
            text = a.shields === 1 ? g.announceLastShield : fill(g.announceHit, { n: a.shields, max: a.max });
            break;
        case "shield":
            text = a.full ? g.announceShieldFull : fill(g.announceShield, { n: a.shields, max: a.max });
            break;
        case "magnet":
            text = g.announceMagnet;
            break;
        default: {
            const r = a.result;
            text = r.complete
                ? fill(g.announceComplete, { stars: starsText(g, r.stars), score: fmtNum(r.score, lang) })
                : fill(g.announceLost, { p: fmtPercent(r.progress, lang), score: fmtNum(r.score, lang) });
            if (r.newBest) text += ` ${g.newBest}`;
        }
    }
    // Two identical messages in a row (two magnets) must still be read: vary an invisible suffix.
    return a.id % 2 ? text : `${text} `;
}

export default function SpaceGame({ bridge, debug, solo = false, onDone }: SpaceGameProps) {
    const { t, lang } = useLang();
    const quitLabel = solo ? t.game.backToCards : undefined;
    const narrow = useNarrow("(max-width: 640px)");
    const short = useNarrow("(max-height: 480px)");
    const tiny = useNarrow("(max-width: 359px)");
    const slim = useNarrow("(max-width: 419px)");
    const compact = narrow || short;
    // Between phones and desktops (tablets, small windows) the centred bar would shrink to ~160 px.
    const mid = useNarrow("(max-width: 899px)");
    const layerRef = useRef<HTMLDivElement>(null);
    const warpRef = useRef<HTMLDivElement>(null);
    const ringRef = useRef<HTMLDivElement | null>(null);
    const [host, setHost] = useState<GameHost | null>(null);
    const doneRef = useRef(onDone);
    doneRef.current = onDone;

    useEffect(() => {
        const layer = layerRef.current;
        if (!layer) return;
        const h = new GameHost({ bridge, layer, warp: warpRef.current, debug, solo, onDone: () => doneRef.current() });
        h.touchRing = ringRef.current;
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
    const shown = !!s && !!host && inVoyage(s.state);
    const flying = !!s && (s.state === "intro" || s.state === "playing");

    // Back to the game after a dialog: the layer holds the focus while flying.
    useEffect(() => {
        if (flying) layerRef.current?.focus({ preventScroll: true });
    }, [flying]);

    return (
        <div role="application" aria-label={t.game.label} style={{ position: "absolute", inset: 0, zIndex: 30, overflow: "hidden" }}>
            <style>{CSS}</style>
            {/* Input layer: pointer input for the ship; keeps the cube canvas below from seeing it. */}
            <div
                ref={layerRef}
                tabIndex={-1}
                style={{
                    position: "absolute",
                    inset: 0,
                    touchAction: "none",
                    outline: "none",
                    cursor: flying && s?.kind === "mouse" ? "crosshair" : "default",
                    userSelect: "none",
                    WebkitUserSelect: "none",
                    WebkitTapHighlightColor: "transparent",
                }}
            />
            <TouchRing ringRef={(el) => (ringRef.current = el)} />

            {shown && s && host && (
                <>
                    <GameHUD s={s} t={t} lang={lang} compact={compact} slim={slim} tiny={tiny} twoRow={compact || mid} onPause={() => host.pause()} onMute={() => host.toggleMute()} />
                    <ControlsHint s={s} t={t} compact={compact} visible={s.hint && flying && !s.autopilot} />
                    {s.state === "paused" && (
                        <PauseMenu t={t} muted={s.muted} onResume={() => host.resume()} onRestart={() => host.retry()} onToggleSound={() => host.toggleMute()} onQuit={() => host.quit()} quitLabel={quitLabel} />
                    )}
                    {s.state === "over" && s.result && <ResultScreen t={t} lang={lang} r={s.result} onRetry={() => host.retry()} onQuit={() => host.quit()} quitLabel={quitLabel} />}
                </>
            )}

            <div
                ref={warpRef}
                aria-hidden="true"
                style={{ position: "absolute", inset: 0, opacity: 0, pointerEvents: "none", background: "radial-gradient(circle at 50% 50%, #e0f2fe 0%, #3b82f6 22%, #1e1b4b 55%, #060612 85%)" }}
            />
            <div aria-live="polite" aria-atomic="true" style={srOnly}>
                {announcement(s?.announce, t, lang)}
            </div>
        </div>
    );
}
