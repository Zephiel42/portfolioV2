// HUD for the cube world: the viewed face (emblem, name, one-line hint), its pads (open the
// panel) and a mini cube map to turn the cube. Collapsible (remembered per browser).
// On the game face the pad list is replaced by the spaceship card (Board / boarding status); the
// Launch / Exit buttons live in ShipControls (always visible while aboard, even with the HUD collapsed).
// Also exports FaceList: a visually hidden nav of real <a href> links (crawlers, screen readers).
import { useEffect, useState, type CSSProperties } from "react";
import { useLang } from "../context/LangContext";
import { padLabel, padSub } from "../cards/cardModel";
import { FACE_IDS, FACE_META, type FaceId } from "../world/layout/faceFrames";
import { FACE_LAYOUT, type PadLayout } from "../world/layout/worldLayout";
import type { ShipPhase } from "../world/engine/shipState";
import { FACE_EMBLEM } from "../world/render/emblems";
import CubeMap from "./CubeMap";
import Emblem from "./Emblem";
import { alpha, glassPanel, iconButton, tokens } from "./ui/styles";

export { glassPanel, padLabel };

const stop = (e: { stopPropagation(): void }) => e.stopPropagation();

const COLLAPSE_KEY = "cw.hudCollapsed";
function readCollapsed(fallback: boolean): boolean {
    try {
        const v = localStorage.getItem(COLLAPSE_KEY);
        if (v === "1") return true;
        if (v === "0") return false;
    } catch {}
    return fallback;
}

/** Emblem inside a glowing diamond (the welcome page motif). */
export function EmblemDiamond({ face, size = 40 }: { face: FaceId; size?: number }) {
    const c = FACE_META[face].bg;
    return (
        <span
            aria-hidden="true"
            style={{
                width: size,
                height: size,
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                position: "relative",
            }}
        >
            <span
                style={{
                    position: "absolute",
                    inset: size * 0.15,
                    transform: "rotate(45deg)",
                    border: `1.5px solid ${alpha(c, 0.9)}`,
                    background: alpha(c, 0.16),
                    boxShadow: `0 0 14px ${alpha(c, 0.45)}`,
                    borderRadius: 4,
                }}
            />
            <span style={{ position: "relative", color: "#fff" }}>
                <Emblem id={FACE_EMBLEM[face]} size={Math.round(size * 0.42)} strokeWidth={2} />
            </span>
        </span>
    );
}

interface FaceHudProps {
    /** Face shown to the viewer. */
    face: FaceId;
    /** Face the little cube stands on. */
    cubeFace: FaceId;
    narrow: boolean;
    onPad: (pad: PadLayout) => void;
    onFace: (face: FaceId) => void;
    /** Spaceship boarding phase (game face card). */
    ship: ShipPhase;
    /** Jump onto the spaceship's boarding pad. */
    onBoard: () => void;
}

export default function FaceHud({ face, cubeFace, narrow, onPad, onFace, ship, onBoard }: FaceHudProps) {
    const { t } = useLang();
    // Phones and short windows start collapsed (the cube needs the room).
    const [collapsed, setCollapsed] = useState(() =>
        readCollapsed(narrow || (typeof window !== "undefined" && window.innerHeight < 720)),
    );
    useEffect(() => {
        try {
            localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
        } catch {}
    }, [collapsed]);

    const layout = FACE_LAYOUT[face];
    const pads = layout.pads;
    const accent = FACE_META[face].bg;
    const bodyId = "face-hud-body";

    const container: CSSProperties = {
        ...glassPanel,
        position: "absolute",
        zIndex: 10,
        padding: narrow ? "8px 10px" : "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: narrow ? 8 : 12,
        borderColor: alpha(accent, 0.35),
        boxShadow: `0 8px 32px rgba(0,0,0,0.45), 0 0 24px ${alpha(accent, 0.12)}`,
        transition: "border-color 0.25s, box-shadow 0.25s",
        ...(narrow
            ? {
                  left: "calc(8px + env(safe-area-inset-left, 0px))",
                  right: "calc(8px + env(safe-area-inset-right, 0px))",
                  bottom: "calc(8px + env(safe-area-inset-bottom, 0px))",
              }
            : { left: 16, bottom: 16, width: 304 }),
    };

    return (
        <nav aria-label={t.faces[face]} onPointerDown={stop} style={container}>
            {/* Header: emblem, name, hint, collapse toggle */}
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <EmblemDiamond face={face} size={narrow ? 36 : 42} />
                <div aria-live="polite" style={{ flex: 1, minWidth: 0 }}>
                    <div
                        style={{
                            color: "#fff",
                            fontSize: narrow ? 14 : 16,
                            fontWeight: 800,
                            letterSpacing: 3,
                            textTransform: "uppercase",
                            textShadow: `0 0 14px ${alpha(accent, 0.6)}`,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                        }}
                    >
                        {t.faces[face]}
                    </div>
                    <div style={{ color: tokens.muted, fontSize: 11.5, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {t.faceHints[face]}
                    </div>
                </div>
                <button
                    type="button"
                    aria-expanded={!collapsed}
                    aria-controls={bodyId}
                    aria-label={collapsed ? t.ui.expand : t.ui.collapse}
                    title={collapsed ? t.ui.expand : t.ui.collapse}
                    onClick={() => setCollapsed((c) => !c)}
                    style={iconButton(narrow ? 40 : 30)}
                >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: collapsed ? "rotate(180deg)" : undefined, transition: "transform 0.2s" }}>
                        <path d="M6 9l6 6 6-6" />
                    </svg>
                </button>
            </div>

            {!collapsed && (
                <div id={bodyId} style={{ display: "flex", flexDirection: "column", gap: narrow ? 8 : 12 }}>
                    {layout.game ? (
                        <ShipCard accent={accent} ship={ship} narrow={narrow} onBoard={onBoard} />
                    ) : (
                        <div
                            style={
                                narrow
                                    ? { display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2, scrollbarWidth: "none" }
                                    : { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }
                            }
                        >
                            {pads.map((pad) => (
                                <PadChip key={pad.id} pad={pad} label={padLabel(t, pad)} sub={padSub(t, pad)} narrow={narrow} onClick={() => onPad(pad)} />
                            ))}
                        </div>
                    )}

                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: narrow ? "space-between" : "center",
                            gap: 12,
                            paddingTop: narrow ? 0 : 10,
                            borderTop: narrow ? undefined : `1px solid ${tokens.line}`,
                        }}
                    >
                        <CubeMap viewFace={face} cubeFace={cubeFace} onFace={onFace} tile={narrow ? 26 : 30} />
                        {!narrow && (
                            <span style={{ color: tokens.muted, fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase", lineHeight: 1.6 }}>
                                <kbd style={kbd}>1</kbd>–<kbd style={kbd}>6</kbd>
                            </span>
                        )}
                    </div>
                </div>
            )}
        </nav>
    );
}

function ShipCard({ accent, ship, narrow, onBoard }: { accent: string; ship: ShipPhase; narrow: boolean; onBoard: () => void }) {
    const { t } = useLang();
    const status =
        ship === "boarding" ? t.ui.shipBoarding : ship === "exiting" ? t.ui.shipExiting : ship === "none" ? t.ui.shipHint : t.ui.shipAboard;
    return (
        <div
            style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: narrow ? "8px 10px" : "10px 12px",
                borderRadius: 10,
                border: `1px dashed ${alpha(accent, 0.6)}`,
                background: alpha(accent, 0.08),
                color: tokens.ink,
            }}
        >
            <Emblem id="game" size={18} color={accent} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 1.35, fontWeight: 600 }}>{status}</span>
            {ship === "none" && (
                <button
                    type="button"
                    onClick={onBoard}
                    style={{
                        flexShrink: 0,
                        minHeight: narrow ? 40 : 32,
                        padding: "0 14px",
                        borderRadius: 999,
                        border: `1px solid ${alpha(accent, 0.9)}`,
                        background: alpha(accent, 0.25),
                        color: "#fff",
                        fontFamily: tokens.font,
                        fontSize: 11,
                        fontWeight: 800,
                        letterSpacing: 1.6,
                        textTransform: "uppercase",
                        cursor: "pointer",
                        boxShadow: `0 0 14px ${alpha(accent, 0.35)}`,
                    }}
                >
                    {t.ui.shipBoard}
                </button>
            )}
        </div>
    );
}

const kbd: CSSProperties = {
    fontFamily: "inherit",
    fontSize: 10,
    padding: "1px 5px",
    borderRadius: 4,
    border: `1px solid ${tokens.line}`,
    background: "rgba(255,255,255,0.04)",
    color: tokens.ink,
};

function PadChip({ pad, label, sub, narrow, onClick }: { pad: PadLayout; label: string; sub?: string; narrow: boolean; onClick: () => void }) {
    const [hover, setHover] = useState(false);
    return (
        <button
            type="button"
            onClick={onClick}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onFocus={() => setHover(true)}
            onBlur={() => setHover(false)}
            style={{
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                gap: 8,
                minWidth: 0,
                background: hover ? alpha(pad.color, 0.22) : "rgba(255,255,255,0.035)",
                border: `1px solid ${hover ? alpha(pad.color, 0.85) : "rgba(255,255,255,0.08)"}`,
                color: tokens.ink,
                borderRadius: 9,
                padding: narrow ? "9px 11px" : "7px 9px",
                cursor: "pointer",
                textAlign: "left",
                fontFamily: tokens.font,
                transition: "background 0.15s, border-color 0.15s",
            }}
        >
            <span
                aria-hidden="true"
                style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0, background: pad.color, boxShadow: `0 0 8px ${pad.color}` }}
            />
            <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 12.5, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
                {!narrow && sub && (
                    <span style={{ display: "block", fontSize: 10, color: tokens.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</span>
                )}
            </span>
        </button>
    );
}

const visuallyHidden: CSSProperties = {
    position: "absolute",
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    border: 0,
};

/**
 * All pads as real links, grouped by face, visually hidden (crawlers; screen readers in cube mode).
 * `ariaHidden` in card mode: the cards are the same links, so screen readers skip this copy.
 * (With no WebGL the card view replaces the old visible fallback grid.)
 */
export function FaceList({ ariaHidden = false }: { ariaHidden?: boolean }) {
    const { t } = useLang();
    // Hidden copy: keep it out of the tab order.
    return (
        <nav aria-label="Portfolio" aria-hidden={ariaHidden || undefined} style={visuallyHidden}>
            {FACE_IDS.filter((f) => FACE_LAYOUT[f].pads.length > 0).map((f) => (
                <section key={f}>
                    <h2>{t.faces[f]}</h2>
                    <ul>
                        {FACE_LAYOUT[f].pads.map((pad) => (
                            <li key={pad.id}>
                                <a href={pad.path} tabIndex={-1}>
                                    {padLabel(t, pad)}
                                </a>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
            <ul>
                <li>
                    <a href="/quick-resume" tabIndex={-1}>
                        {t.ui.quickResume}
                    </a>
                </li>
                <li>
                    <a href="/info" tabIndex={-1}>
                        {t.ui.aboutSite}
                    </a>
                </li>
            </ul>
        </nav>
    );
}
