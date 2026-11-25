// In-game HUD: hull pips + power-up chips (top left), wave pill + boss bar (top centre), score /
// combo / best + pause button (top right), centre banners, controls hint, touch stick rings.
// Only text and colour carry values; numbers use tabular figures.

import { forwardRef, useEffect, useState, type CSSProperties } from "react";
import { alpha, glassPanel, iconButton, tokens } from "../../components/ui/styles";
import type { Lang, Translations } from "../../i18n/translations";
import type { HudSnapshot } from "../host/GameHost";
import type { PowerKind } from "../sim/types";
import { fill, fmtNum } from "./format";

export const POWER_HEX: Record<PowerKind, string> = { spread: "#a78bfa", rapid: "#fbbf24", shield: "#38bdf8", heal: "#4ade80" };

const label: CSSProperties = { fontSize: 10, letterSpacing: 1.8, textTransform: "uppercase", color: tokens.muted, fontWeight: 700 };
const num: CSSProperties = { fontVariantNumeric: "tabular-nums" };

function PowerIcon({ kind, size = 14 }: { kind: PowerKind; size?: number }) {
    const c = POWER_HEX[kind];
    const common = { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: c, strokeWidth: 1.8, strokeLinecap: "round" as const, "aria-hidden": true };
    switch (kind) {
        case "spread":
            return (
                <svg {...common}>
                    <path d="M8 14V3M8 14L3 5M8 14l5-9" />
                </svg>
            );
        case "rapid":
            return (
                <svg {...common}>
                    <path d="M9 1L4 9h4l-1 6 5-8H8l1-6z" />
                </svg>
            );
        case "shield":
            return (
                <svg {...common}>
                    <path d="M8 1.5l5 2v4c0 3.2-2.2 5.6-5 7-2.8-1.4-5-3.8-5-7v-4l5-2z" />
                </svg>
            );
        default:
            return (
                <svg {...common}>
                    <path d="M8 3v10M3 8h10" />
                </svg>
            );
    }
}

function Chip({ kind, frac, text }: { kind: PowerKind; frac: number; text: string }) {
    const c = POWER_HEX[kind];
    return (
        <div style={{ ...glassPanel, borderRadius: 10, padding: "5px 8px", display: "flex", flexDirection: "column", gap: 4, border: `1px solid ${alpha(c, 0.5)}`, minWidth: 104 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: c }}>
                <PowerIcon kind={kind} />
                <span>{text}</span>
            </div>
            <div style={{ height: 3, borderRadius: 2, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${Math.max(0, Math.min(1, frac)) * 100}%`, background: c, transition: "width 0.1s linear" }} />
            </div>
        </div>
    );
}

interface HudProps {
    s: HudSnapshot;
    t: Translations;
    lang: Lang;
    narrow: boolean;
    onPause(): void;
}

export function GameHUD({ s, t, lang, narrow, onPause }: HudProps) {
    const g = t.game;
    // Hull flashes red for a moment on every hit.
    const [flash, setFlash] = useState(false);
    useEffect(() => {
        if (s.hits === 0) return;
        setFlash(true);
        const id = setTimeout(() => setFlash(false), 260);
        return () => clearTimeout(id);
    }, [s.hits]);

    const gutter = narrow ? 16 : 20;
    const top = `calc(${narrow ? 10 : 16}px + env(safe-area-inset-top, 0px))`;
    const pauseSize = s.touch || narrow ? 44 : 36;
    const panel: CSSProperties = { ...glassPanel, borderRadius: 12, padding: narrow ? "6px 10px" : "8px 12px" };

    const pips = [];
    for (let i = 0; i < s.maxHp; i++) {
        const on = i < s.hp;
        pips.push(
            <span
                key={i}
                style={{
                    width: narrow ? 12 : 16,
                    height: 8,
                    borderRadius: 2,
                    background: on ? (flash ? "#ef4444" : tokens.accent) : "rgba(255,255,255,0.12)",
                    boxShadow: on ? `0 0 8px ${flash ? "#ef4444" : alpha(tokens.accent, 0.7)}` : undefined,
                    transition: "background 0.15s",
                }}
            />,
        );
    }

    return (
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", fontFamily: tokens.font, color: tokens.ink }}>
            {/* Top left: hull + power-ups */}
            <div style={{ position: "absolute", left: `calc(${gutter}px + env(safe-area-inset-left, 0px))`, top, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ ...panel, display: "flex", alignItems: "center", gap: 8, border: `1px solid ${flash ? "rgba(239,68,68,0.8)" : tokens.line}` }}>
                    {!narrow && <span style={label}>{g.hull}</span>}
                    <span role="img" aria-label={`${g.hull} ${s.hp}/${s.maxHp}`} style={{ display: "flex", gap: 3 }}>
                        {pips}
                    </span>
                </div>
                {s.spread > 0 && <Chip kind="spread" frac={s.spread} text={g.power.spread} />}
                {s.rapid > 0 && <Chip kind="rapid" frac={s.rapid} text={g.power.rapid} />}
                {s.shieldHits > 0 && <Chip kind="shield" frac={s.shieldLeft} text={`${g.power.shield} · ${fill(g.shieldHits, { n: s.shieldHits })}`} />}
            </div>

            {/* Top centre: wave + boss */}
            <div style={{ position: "absolute", left: "50%", top, transform: "translateX(-50%)", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: narrow ? "34vw" : "auto" }}>
                <div style={{ ...panel, borderRadius: 999, padding: narrow ? "6px 12px" : "7px 16px", fontSize: narrow ? 11 : 12, fontWeight: 800, letterSpacing: 2, textTransform: "uppercase", whiteSpace: "nowrap", ...num }}>
                    {fill(g.wave, { n: s.wave })}
                </div>
                {s.boss && (
                    <div style={{ ...panel, width: narrow ? "60vw" : "min(360px, 60vw)", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 5 }}>
                        <span style={{ ...label, color: s.boss.kind === "hive" ? "#facc15" : "#fca5a5" }}>{g.bosses[s.boss.kind]}</span>
                        <div
                            role="progressbar"
                            aria-label={g.bosses[s.boss.kind]}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(s.boss.frac * 100)}
                            style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}
                        >
                            <div style={{ height: "100%", width: `${s.boss.frac * 100}%`, background: s.boss.kind === "hive" ? "#facc15" : "#ef4444", opacity: s.boss.entering ? 0.5 : 1, transition: "width 0.12s" }} />
                        </div>
                    </div>
                )}
            </div>

            {/* Top right: score, combo, best, pause */}
            <div style={{ position: "absolute", right: `calc(${gutter}px + env(safe-area-inset-right, 0px))`, top, display: "flex", gap: 8, alignItems: "flex-start" }}>
                <div style={{ ...panel, textAlign: "right", minWidth: narrow ? 0 : 120 }}>
                    {!narrow && <div style={label}>{g.score}</div>}
                    <div style={{ fontSize: narrow ? 18 : 22, fontWeight: 800, lineHeight: 1.15, ...num }}>{fmtNum(s.score, lang)}</div>
                    {s.combo > 0 && (
                        <div style={{ marginTop: 2 }}>
                            <div style={{ fontSize: 12, fontWeight: 800, color: s.mult > 1 ? "#fbbf24" : tokens.accentSoft, ...num }} aria-label={`${g.combo} ${s.combo}`}>
                                ×{s.mult.toLocaleString(lang === "fr" ? "fr-FR" : "en-US")} · {s.combo}
                            </div>
                            <div style={{ height: 2, marginTop: 3, background: "rgba(255,255,255,0.1)" }}>
                                <div style={{ height: "100%", width: `${s.comboLeft * 100}%`, background: "#fbbf24", marginLeft: "auto" }} />
                            </div>
                        </div>
                    )}
                    <div style={{ fontSize: 11, color: tokens.muted, marginTop: 3, ...num }}>
                        {g.best} {fmtNum(Math.max(s.best, 0), lang)}
                    </div>
                </div>
                <button
                    type="button"
                    className="cg-btn"
                    aria-label={g.pause}
                    onClick={onPause}
                    style={{ ...iconButton(pauseSize), ...glassPanel, borderRadius: 10, pointerEvents: "auto" }}
                >
                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                        <rect x="3" y="2" width="3.5" height="12" rx="1" fill={tokens.ink} />
                        <rect x="9.5" y="2" width="3.5" height="12" rx="1" fill={tokens.ink} />
                    </svg>
                </button>
            </div>

            <Banner s={s} t={t} lang={lang} />
        </div>
    );
}

function Banner({ s, t, lang }: { s: HudSnapshot; t: Translations; lang: Lang }) {
    const b = s.banner;
    if (!b) return null;
    const g = t.game;
    let main = "";
    let sub = "";
    let color: string = tokens.ink;
    if (b.kind === "wave") {
        main = fill(g.wave, { n: b.n });
        if (b.boss) {
            sub = `${g.bossIncoming}: ${g.bosses[b.boss]}`;
            color = "#fca5a5";
        }
    } else if (b.kind === "cleared") {
        main = g.waveCleared;
        sub = `+${fmtNum(b.bonus, lang)}${b.flawless ? ` · ${g.flawless}` : ""}`;
        color = "#86efac";
    } else {
        main = g.power[b.power];
        color = POWER_HEX[b.power];
    }
    const small = b.kind === "power";
    return (
        <div aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, top: small ? "62%" : "30%", display: "flex", justifyContent: "center", padding: "0 16px" }}>
            <div key={b.id} className="cg-banner" style={{ textAlign: "center", textShadow: "0 0 18px rgba(0,0,0,0.8)" }}>
                <div style={{ fontSize: small ? 16 : 30, fontWeight: 900, letterSpacing: small ? 2 : 5, textTransform: "uppercase", color }}>{main}</div>
                {sub && <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: 2, marginTop: 6, color: tokens.accentSoft, ...num }}>{sub}</div>}
            </div>
        </div>
    );
}

/** Controls hint: glass panel at the bottom centre for the first 3 s of a launch. */
export function ControlsHint({ s, t, visible }: { s: HudSnapshot; t: Translations; visible: boolean }) {
    const text = s.kind === "touch" ? t.game.hintTouch : s.kind === "pad" ? t.game.hintPad : t.game.hintKeys;
    return (
        <div style={{ position: "absolute", left: 16, right: 16, bottom: "calc(24px + env(safe-area-inset-bottom, 0px))", display: "flex", justifyContent: "center", pointerEvents: "none" }}>
            <div className="cg-fade" style={{ ...glassPanel, padding: "10px 18px", fontSize: 13, maxWidth: 640, textAlign: "center", opacity: visible ? 1 : 0, border: `1px solid ${alpha(tokens.accent, 0.45)}` }}>
                {text}
            </div>
        </div>
    );
}

/** Touch stick rings (positioned by the input devices, without React). */
export const StickRing = forwardRef<HTMLDivElement, { knobRef: (el: HTMLDivElement | null) => void }>(function StickRing({ knobRef }, ref) {
    return (
        <div
            ref={ref}
            aria-hidden="true"
            style={{ position: "absolute", left: 0, top: 0, width: 112, height: 112, borderRadius: "50%", border: `2px solid ${alpha(tokens.accentSoft, 0.45)}`, background: "rgba(59,130,246,0.08)", display: "none", pointerEvents: "none" }}
        >
            <div
                ref={knobRef}
                style={{ position: "absolute", left: 34, top: 34, width: 44, height: 44, borderRadius: "50%", background: alpha(tokens.accentSoft, 0.35), border: `1px solid ${alpha(tokens.accentSoft, 0.8)}` }}
            />
        </div>
    );
});
