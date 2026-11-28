// Voyage HUD: minimal glass over the scene, using the site's tokens.
//   top bar     one flex row inside the safe area (16 px gutters, never wider than the screen):
//     left      shield pips (+ the magnet's timer, in the same glass pill)
//     right     crystal count, mute and pause buttons (44 px on touch / compact layouts; on the
//               narrowest screens the mute button folds into the pause menu, pause stays)
//   top centre  slim voyage progress bar: six sector ticks, the ship marker, the sector name on a
//               translucent pill (below 900 px wide or on short screens: a second row under the top
//               row, never wider than the screen minus its gutters; below 420 px the label is short:
//               "S3 · Belt")
//   upper third sector banner, pickup toast, controls hint (in the two-row layout: never above the
//               end of the progress row, so they cannot cover it on landscape phones)
//   edges       a red flash on every hit
// Nothing is drawn over the ship's area (centre and bottom of the screen). Values are carried by
// text as well as colour; numbers use tabular figures. Animations are CSS (SpaceGame's stylesheet),
// with prefers-reduced-motion variants.

import type { CSSProperties, ReactNode } from "react";
import { alpha, glassPanel, iconButton, tokens } from "../../components/ui/styles";
import type { Lang, Translations } from "../../i18n/translations";
import type { HudSnapshot } from "../host/GameHost";
import { fill, fmtCount, fmtNum, fmtPercent, ringDash, sectorTitle } from "./format";

export const COLORS = {
    shield: "#38bdf8",
    crystal: "#a5f3fc",
    magnet: "#c084fc",
    hit: "#ef4444",
} as const;

const label: CSSProperties = { fontSize: 10, letterSpacing: 1.8, textTransform: "uppercase", color: tokens.muted, fontWeight: 700 };
/**
 * Secondary text in the top bar's pills (the "Shields" word, the crystal total): large and light
 * enough to read over a bright nebula (the muted 10 px tone sank into it).
 */
const pillText = "#b8c0d8";
const pillLabel: CSSProperties = { ...label, fontSize: 11.5, letterSpacing: 1.2, color: pillText };
const num: CSSProperties = { fontVariantNumeric: "tabular-nums" };

interface HudProps {
    s: HudSnapshot;
    t: Translations;
    lang: Lang;
    /** Phone-sized layout (narrow or short screen). */
    compact: boolean;
    /** Narrow phones (< 420 px): the short sector label. */
    slim?: boolean;
    /** The narrowest screens: no mute button in the bar (sound stays in the pause menu and on M). */
    tiny?: boolean;
    /** The progress bar on its own row under the top row (compact layouts and screens < 900 px). */
    twoRow?: boolean;
    onPause(): void;
    onMute(): void;
}

function ShieldPip({ on, size }: { on: boolean; size: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className={on ? undefined : "cg-pip-off"}>
            <path
                d="M8 1.2l5.6 2.1v4.2c0 3.4-2.4 5.9-5.6 7.3C4.8 13.4 2.4 10.9 2.4 7.5V3.3L8 1.2z"
                fill={on ? alpha(COLORS.shield, 0.85) : "rgba(255,255,255,0.06)"}
                stroke={on ? "#e0f2fe" : "rgba(255,255,255,0.28)"}
                strokeWidth="1.2"
                style={on ? { filter: `drop-shadow(0 0 4px ${alpha(COLORS.shield, 0.8)})` } : undefined}
            />
        </svg>
    );
}

/** The magnet's timer. Compact: the ring alone (with its word it wrapped onto the progress row). */
function MagnetRing({ frac, text, panel, iconOnly }: { frac: number; text: string; panel: CSSProperties; iconOnly: boolean }) {
    const r = 9;
    const [dash, off] = ringDash(frac, r);
    return (
        <div style={{ ...panel, gap: 6, border: `1px solid ${alpha(COLORS.magnet, 0.55)}` }} title={text}>
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5" />
                <circle
                    cx="12"
                    cy="12"
                    r={r}
                    fill="none"
                    stroke={COLORS.magnet}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={dash}
                    strokeDashoffset={off}
                    transform="rotate(-90 12 12)"
                    className="cg-ring"
                />
                <path d="M8.5 8v4a3.5 3.5 0 007 0V8" fill="none" stroke={COLORS.magnet} strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            {!iconOnly && <span style={{ ...label, color: "#ead5ff" }}>{text}</span>}
        </div>
    );
}

function Crystal({ size = 14 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 1l5 5-5 9-5-9 5-5z" fill={alpha(COLORS.crystal, 0.35)} stroke={COLORS.crystal} strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M3 6h10M8 1v14" stroke={alpha(COLORS.crystal, 0.5)} strokeWidth="0.8" />
        </svg>
    );
}

/** A HUD icon button. Its label says what a press does (no aria-pressed: with a changing label it contradicted it). */
function HudButton({ size, label: text, onClick, children }: { size: number; label: string; onClick(): void; children: ReactNode }) {
    return (
        <button
            type="button"
            className="cg-btn"
            aria-label={text}
            title={text}
            onClick={onClick}
            style={{ ...iconButton(size), ...glassPanel, borderRadius: 12, pointerEvents: "auto", touchAction: "manipulation" }}
        >
            {children}
        </button>
    );
}

function Progress({ s, t, lang, width, slim }: { s: HudSnapshot; t: Translations; lang: Lang; width: string; slim: boolean }) {
    const g = t.game;
    const name = g.sectors[s.sector];
    // The visible label (the progress bar's aria-valuetext always has the full name).
    const shown = slim ? g.sectorsShort[s.sector] : name;
    const tag = fill(slim ? g.sectorShort : g.sector, { n: s.index + 1 });
    const pct = Math.floor(s.progress * 100);
    return (
        <div style={{ width, display: "flex", flexDirection: "column", alignItems: "stretch", gap: 6 }}>
            <div
                role="progressbar"
                aria-label={g.progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-valuetext={`${fmtPercent(s.progress, lang)} · ${sectorTitle(g.sector, s.index, name)}`}
                style={{ position: "relative", height: 14 }}
            >
                <div style={{ position: "absolute", left: 0, right: 0, top: 5, height: 4, borderRadius: 2, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
                    <div className="cg-bar" style={{ height: "100%", width: `${s.progress * 100}%`, background: `linear-gradient(90deg, ${alpha(tokens.accent, 0.7)}, ${tokens.accentSoft})` }} />
                </div>
                {s.ticks.map((k, i) =>
                    i === 0 ? null : (
                        <span
                            key={i}
                            aria-hidden="true"
                            style={{ position: "absolute", left: `${k * 100}%`, top: 3, width: 2, height: 8, marginLeft: -1, borderRadius: 1, background: i <= s.index ? tokens.accentSoft : "rgba(255,255,255,0.35)" }}
                        />
                    ),
                )}
                {/* Arrival gate at the far end. */}
                <span aria-hidden="true" style={{ position: "absolute", right: -3, top: 1, width: 12, height: 12, boxSizing: "border-box", borderRadius: "50%", border: `2px solid ${s.progress >= 1 ? "#fde68a" : "rgba(255,255,255,0.45)"}` }} />
                {/* Ship marker. */}
                <svg className="cg-marker" aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" style={{ position: "absolute", top: 0, left: `${s.progress * 100}%`, marginLeft: -7, filter: `drop-shadow(0 0 4px ${alpha(tokens.accent, 0.9)})` }}>
                    <path d="M13 7L2 1.5 4.5 7 2 12.5z" fill="#fff" />
                </svg>
            </div>
            {/* Sector name on a translucent pill: readable over bright nebulae and stars. */}
            <div style={{ display: "flex", justifyContent: "center", minWidth: 0 }}>
                <div
                    aria-hidden="true"
                    style={{
                        ...label,
                        fontSize: 12.5,
                        letterSpacing: 1.6,
                        color: "rgba(255,255,255,0.88)",
                        textShadow: "0 1px 3px rgba(0,0,0,0.9)",
                        background: "rgba(6,8,20,0.5)",
                        borderRadius: 999,
                        padding: "3px 12px",
                        maxWidth: "100%",
                        boxSizing: "border-box",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                    }}
                >
                    <span style={{ color: "rgba(214,222,255,0.75)" }}>{tag}</span> · {shown}
                </div>
            </div>
        </div>
    );
}

export function GameHUD({ s, t, lang, compact, slim = false, tiny = false, twoRow = compact, onPause, onMute }: HudProps) {
    const g = t.game;
    const gutter = 16;
    const top = `calc(${compact ? 10 : 16}px + env(safe-area-inset-top, 0px))`;
    const btn = s.touch || compact ? 44 : 40;
    // A more opaque glass than the site's panels: the pills sit over bright, busy skies.
    const panel: CSSProperties = { ...glassPanel, background: "rgba(8,11,26,0.72)", borderRadius: 12, padding: compact ? "0 10px" : "0 12px", height: btn, boxSizing: "border-box", display: "flex", alignItems: "center", gap: 8 };
    const pips: ReactNode[] = [];
    for (let i = 0; i < s.maxShields; i++) pips.push(<ShieldPip key={i} on={i < s.shields} size={compact ? 16 : 18} />);
    const lowShield = s.shields === 1;

    const shields = (
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flexWrap: "nowrap" }}>
            <div style={{ ...panel, border: `1px solid ${lowShield ? alpha(COLORS.hit, 0.7) : tokens.line}` }}>
                {!compact && <span style={pillLabel}>{g.shields}</span>}
                <span role="img" aria-label={`${g.shields}: ${fill(g.shieldsOf, { n: s.shields, max: s.maxShields })}`} style={{ display: "flex", gap: 3 }} className={lowShield ? "cg-low" : undefined}>
                    {pips}
                </span>
            </div>
            {s.magnet > 0 && <MagnetRing frac={s.magnet} text={g.magnet} panel={panel} iconOnly={compact} />}
        </div>
    );

    const right = (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
            <div style={panel} role="img" aria-label={`${g.crystals}: ${fmtCount(s.crystals, s.crystalsTotal, lang)}`}>
                <Crystal />
                <span style={{ fontSize: compact ? 15 : 17, fontWeight: 800, ...num }}>{fmtNum(s.crystals, lang)}</span>
                {!compact && <span style={{ fontSize: 12.5, fontWeight: 600, color: pillText, ...num }}>/ {fmtNum(s.crystalsTotal, lang)}</span>}
            </div>
            {!tiny && (
                <HudButton size={btn} label={s.muted ? g.unmute : g.mute} onClick={onMute}>
                    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke={tokens.ink} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M2.5 7h3l4-3.5v11l-4-3.5h-3z" fill={alpha(tokens.ink, 0.15)} />
                        {s.muted ? <path d="M12.5 6.5l4 5M16.5 6.5l-4 5" /> : <path d="M12.5 6.2a4 4 0 010 5.6M14.6 4.2a7 7 0 010 9.6" />}
                    </svg>
                </HudButton>
            )}
            <HudButton size={btn} label={g.pause} onClick={onPause}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                    <rect x="3" y="2" width="3.5" height="12" rx="1" fill={tokens.ink} />
                    <rect x="9.5" y="2" width="3.5" height="12" rx="1" fill={tokens.ink} />
                </svg>
            </HudButton>
        </div>
    );

    const sideL = `calc(${gutter}px + env(safe-area-inset-left, 0px))`;
    const sideR = `calc(${gutter}px + env(safe-area-inset-right, 0px))`;

    return (
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", fontFamily: tokens.font, color: tokens.ink }}>
            {s.hitId > 0 && <div key={s.hitId} className="cg-flash" aria-hidden="true" />}

            {/* One row between the gutters: it can never run off the screen's edge. */}
            <div
                style={{
                    position: "absolute",
                    left: sideL,
                    right: sideR,
                    top,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 8,
                    maxWidth: "100%",
                    boxSizing: "border-box",
                }}
            >
                {shields}
                {right}
            </div>
            {twoRow ? (
                <div style={{ position: "absolute", left: sideL, right: sideR, top: `calc(${btn + 18}px + env(safe-area-inset-top, 0px))`, display: "flex", justifyContent: "center" }}>
                    <Progress s={s} t={t} lang={lang} width="min(100%, 420px)" slim={slim} />
                </div>
            ) : (
                <div style={{ position: "absolute", left: "50%", top: `calc(22px + env(safe-area-inset-top, 0px))`, transform: "translateX(-50%)" }}>
                    <Progress s={s} t={t} lang={lang} width="clamp(160px, calc(100vw - 640px), 400px)" slim={false} />
                </div>
            )}

            <SectorBannerView s={s} t={t} compact={compact} top={twoRow ? `max(21%, calc(${btn + 66}px + env(safe-area-inset-top, 0px)))` : "17%"} />
            <ToastView s={s} t={t} top={twoRow ? `max(31%, calc(${btn + 122}px + env(safe-area-inset-top, 0px)))` : "29%"} />
        </div>
    );
}

function SectorBannerView({ s, t, compact, top }: { s: HudSnapshot; t: Translations; compact: boolean; top: string }) {
    const b = s.banner;
    if (!b) return null;
    const g = t.game;
    return (
        <div aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, top, display: "flex", justifyContent: "center", padding: "0 16px" }}>
            <div key={b.id} className="cg-banner" style={{ textAlign: "center", textShadow: "0 0 18px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.9)" }}>
                <div style={{ ...label, color: tokens.accentSoft, letterSpacing: 4, fontSize: 11 }}>{fill(g.sector, { n: b.index + 1 })}</div>
                <div style={{ fontSize: compact ? 24 : 32, fontWeight: 900, letterSpacing: compact ? 3 : 5, textTransform: "uppercase", marginTop: 4 }}>{g.sectors[b.sector]}</div>
            </div>
        </div>
    );
}

function ToastView({ s, t, top }: { s: HudSnapshot; t: Translations; top: string }) {
    const x = s.toast;
    if (!x) return null;
    const g = t.game;
    const text = x.kind === "shield" ? g.toastShield : x.kind === "shieldFull" ? g.toastShieldFull : g.toastMagnet;
    const c = x.kind === "magnet" ? COLORS.magnet : COLORS.shield;
    return (
        <div aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, top, display: "flex", justifyContent: "center", padding: "0 16px" }}>
            <div key={x.id} className="cg-toast" style={{ ...glassPanel, borderRadius: 999, padding: "7px 16px", fontSize: 13, fontWeight: 800, letterSpacing: 1.6, textTransform: "uppercase", color: c, border: `1px solid ${alpha(c, 0.6)}`, boxShadow: `0 0 18px ${alpha(c, 0.35)}` }}>
                {text}
            </div>
        </div>
    );
}

/** Controls hint for the start of a voyage (upper third: never over the ship). */
export function ControlsHint({ s, t, visible, compact }: { s: HudSnapshot; t: Translations; visible: boolean; compact: boolean }) {
    const g = t.game;
    const text = s.kind === "touch" ? g.hintTouch : s.kind === "pad" ? g.hintPad : g.hintMouse;
    return (
        <div aria-hidden={!visible} style={{ position: "absolute", left: 16, right: 16, top: compact ? "max(38%, calc(166px + env(safe-area-inset-top, 0px)))" : "36%", display: "flex", justifyContent: "center", pointerEvents: "none" }}>
            <div className="cg-fade" style={{ ...glassPanel, padding: "10px 18px", maxWidth: 520, textAlign: "center", opacity: visible ? 1 : 0, border: `1px solid ${alpha(tokens.accent, 0.45)}` }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{text}</div>
                <div style={{ fontSize: 12, color: tokens.muted, marginTop: 3 }}>{g.hintGoal}</div>
            </div>
        </div>
    );
}

/** The soft ring placed under a finger's starting point (moved by the input devices, not React). */
export function TouchRing({ ringRef }: { ringRef: (el: HTMLDivElement | null) => void }) {
    return (
        <div
            ref={ringRef}
            aria-hidden="true"
            className="cg-touch"
            style={{ position: "absolute", left: 0, top: 0, width: 60, height: 60, borderRadius: "50%", border: `1.5px solid ${alpha(tokens.accentSoft, 0.55)}`, background: `radial-gradient(circle, ${alpha(tokens.accent, 0.18)} 0%, transparent 70%)`, opacity: 0, pointerEvents: "none" }}
        />
    );
}
