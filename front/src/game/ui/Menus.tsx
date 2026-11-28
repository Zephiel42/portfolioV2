// Voyage dialogs (focus-trapped, see Dialog.tsx):
//   PauseMenu     Resume, Restart, the sound toggle, Return to the cube
//   ResultScreen  "Voyage complete" with stars, or "Ship lost at 64 %"; the score and the best
//                 ("New best!"), the run's stats, then Fly again / Return to the cube

import { pill, tokens } from "../../components/ui/styles";
import type { Lang, Translations } from "../../i18n/translations";
import type { ResultView } from "../host/GameHost";
import { Dialog, primaryBtn, secondaryBtn } from "./Dialog";
import { fill, fmtCount, fmtNum, fmtPercent, fmtTime, starsText } from "./format";

const title = { margin: "0 0 14px", fontSize: 20, fontWeight: 900, letterSpacing: 3, textTransform: "uppercase" as const };
const col = { display: "flex", flexDirection: "column" as const, gap: 10, alignItems: "stretch" };
const soft = "rgba(214,224,255,0.78)";

interface PauseProps {
    t: Translations;
    muted: boolean;
    onResume(): void;
    onRestart(): void;
    onToggleSound(): void;
    onQuit(): void;
    /** Quit button text (default: Return to the cube). */
    quitLabel?: string;
}

export function PauseMenu({ t, muted, onResume, onRestart, onToggleSound, onQuit, quitLabel }: PauseProps) {
    const g = t.game;
    return (
        <Dialog label={g.paused} width={300}>
            <h2 style={title}>{g.paused}</h2>
            <div style={col}>
                <button type="button" className="cg-btn" data-autofocus style={primaryBtn} onClick={onResume} aria-keyshortcuts="Escape">
                    {g.resume}
                </button>
                <button type="button" className="cg-btn" style={secondaryBtn} onClick={onRestart}>
                    {g.restart}
                </button>
                <button
                    type="button"
                    className="cg-btn"
                    style={{ ...secondaryBtn, display: "flex", alignItems: "center", justifyContent: "space-between" }}
                    onClick={onToggleSound}
                    aria-pressed={!muted}
                    aria-keyshortcuts="M"
                >
                    <span>{g.sound}</span>
                    <span style={{ color: muted ? tokens.muted : tokens.accentSoft }}>{muted ? g.soundOff : g.soundOn}</span>
                </button>
                <button type="button" className="cg-btn" style={secondaryBtn} onClick={onQuit}>
                    {quitLabel ?? g.backToCube}
                </button>
            </div>
        </Dialog>
    );
}

function Star({ on, i }: { on: boolean; i: number }) {
    return (
        <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true" className={on ? "cg-star" : undefined} style={on ? { animationDelay: `${0.15 + i * 0.18}s` } : undefined}>
            <path
                d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8z"
                fill={on ? "#fde68a" : "rgba(255,255,255,0.08)"}
                stroke={on ? "#fbbf24" : "rgba(255,255,255,0.3)"}
                strokeWidth="1.2"
                strokeLinejoin="round"
                style={on ? { filter: "drop-shadow(0 0 6px rgba(251,191,36,0.6))" } : undefined}
            />
        </svg>
    );
}

interface ResultProps {
    t: Translations;
    lang: Lang;
    r: ResultView;
    onRetry(): void;
    onQuit(): void;
    quitLabel?: string;
}

export function ResultScreen({ t, lang, r, onRetry, onQuit, quitLabel }: ResultProps) {
    const g = t.game;
    const heading = r.complete ? g.complete : fill(g.lost, { p: fmtPercent(r.progress, lang) });
    const row = (k: string, v: string) => (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, fontSize: 13, padding: "5px 0", borderBottom: `1px solid ${tokens.line}` }}>
            <span style={{ color: soft }}>{k}</span>
            <span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{v}</span>
        </div>
    );
    return (
        <Dialog label={heading} width={350}>
            <h2 style={title}>{heading}</h2>
            {r.complete && (
                <div role="img" aria-label={starsText(g, r.stars)} style={{ display: "flex", justifyContent: "center", gap: 6, margin: "-4px 0 10px" }}>
                    {[0, 1, 2].map((i) => (
                        <Star key={i} i={i} on={i < r.stars} />
                    ))}
                </div>
            )}
            <div style={{ fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: soft }}>{g.score}</div>
            <div style={{ fontSize: 40, fontWeight: 900, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>{fmtNum(r.score, lang)}</div>
            <div style={{ margin: "8px 0 14px", display: "flex", justifyContent: "center", alignItems: "center", gap: 8, fontSize: 13, flexWrap: "wrap" }}>
                <span style={{ color: soft }}>
                    {g.best} <b style={{ color: tokens.ink, fontVariantNumeric: "tabular-nums" }}>{fmtNum(r.best, lang)}</b>
                </span>
                {r.newBest && <span style={{ ...pill, height: 26, cursor: "default", color: "#fde68a", borderColor: "rgba(251,191,36,0.7)", background: "rgba(251,191,36,0.15)" }}>{g.newBest}</span>}
            </div>
            <div style={{ textAlign: "left", marginBottom: 18 }}>
                {row(g.statCrystals, fmtCount(r.crystals, r.crystalsTotal, lang))}
                {row(g.statNearMisses, fmtNum(r.nearMisses, lang))}
                {row(g.statHits, fmtNum(r.hits, lang))}
                {row(g.statTime, fmtTime(r.time))}
            </div>
            <div style={col}>
                <button type="button" className="cg-btn" data-autofocus style={primaryBtn} onClick={onRetry}>
                    {g.flyAgain}
                </button>
                <button type="button" className="cg-btn" style={secondaryBtn} onClick={onQuit}>
                    {quitLabel ?? g.backToCube}
                </button>
            </div>
        </Dialog>
    );
}
