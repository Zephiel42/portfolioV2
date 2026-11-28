// Floating Launch / Exit controls, shown while the little cube is aboard the spaceship.
// Rendered by Home outside the (collapsible) FaceHud, so they are always reachable, on phones too.
// Escape also exits (handled in Home); the announcement lives in Home's ship status region.
import { useState, type CSSProperties } from "react";
import { useLang } from "../context/LangContext";
import { FACE_META } from "../world/layout/faceFrames";
import { alpha, glassPanel, tokens } from "./ui/styles";

const stop = (e: { stopPropagation(): void }) => e.stopPropagation();
const ACCENT = FACE_META.back.bg;

interface Props {
    narrow: boolean;
    onLaunch: () => void;
    onExit: () => void;
    /** Placement (Home's hint lane slot). */
    style?: CSSProperties;
    /** The game chunk is still loading ("Preparing launch…"). */
    busy?: boolean;
    /** The game chunk failed to load: Launch becomes "Try again". */
    error?: boolean;
}

export const rocketIcon = (size = 16) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2c3 2.5 4.5 6 4.5 10v4h-9v-4c0-4 1.5-7.5 4.5-10z" />
        <circle cx="12" cy="10" r="1.6" />
        <path d="M7.5 13L5 16v3l2.5-1.5M16.5 13l2.5 3v3l-2.5-1.5M10 19.5l2 2.5 2-2.5" />
    </svg>
);

export default function ShipControls({ narrow, onLaunch, onExit, style, busy = false, error = false }: Props) {
    const { t } = useLang();
    const [hot, setHot] = useState(false);
    const h = narrow ? 44 : 40;

    const launch: CSSProperties = {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: narrow ? 6 : 8,
        height: h,
        padding: narrow ? "0 14px" : "0 20px",
        flex: narrow ? "1 1 auto" : undefined,
        minWidth: 0,
        whiteSpace: "nowrap",
        borderRadius: 999,
        border: `1px solid ${alpha(ACCENT, 0.95)}`,
        background: hot ? alpha(ACCENT, 0.55) : alpha(ACCENT, 0.38),
        color: "#fff",
        fontFamily: tokens.font,
        fontSize: narrow ? 12 : 13,
        fontWeight: 800,
        letterSpacing: narrow ? 1.2 : 2,
        textTransform: "uppercase",
        cursor: "pointer",
        boxShadow: `0 0 ${hot ? 30 : 20}px ${alpha(ACCENT, 0.6)}`,
        transition: "background 0.15s, box-shadow 0.15s",
    };
    const exit: CSSProperties = {
        height: h,
        padding: narrow ? "0 12px" : "0 16px",
        flex: "0 0 auto",
        whiteSpace: "nowrap",
        borderRadius: 999,
        border: `1px solid ${tokens.line}`,
        background: "rgba(20,26,60,0.6)",
        color: tokens.ink,
        fontFamily: tokens.font,
        fontSize: narrow ? 11 : 12,
        fontWeight: 700,
        letterSpacing: narrow ? 1 : 1.4,
        textTransform: "uppercase",
        cursor: "pointer",
    };

    return (
        <div onPointerDown={stop} style={{ position: "absolute", zIndex: 15, display: "flex", justifyContent: "center", ...style }}>
            <div
                role="group"
                aria-label={t.ui.shipAboard}
                style={{
                    ...glassPanel,
                    display: "flex",
                    alignItems: "center",
                    gap: narrow ? 6 : 10,
                    padding: narrow ? 5 : "6px 6px 6px 16px",
                    width: narrow ? "min(100%, 360px)" : undefined,
                    borderRadius: 999,
                    border: `1px solid ${alpha(ACCENT, 0.55)}`,
                    boxShadow: `0 8px 32px rgba(0,0,0,0.45), 0 0 26px ${alpha(ACCENT, 0.25)}`,
                    maxWidth: "100%",
                    boxSizing: "border-box",
                }}
            >
                {!narrow && (
                    <span aria-hidden="true" style={{ color: tokens.muted, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", whiteSpace: "nowrap" }}>
                        {busy ? t.game.loading : error ? t.game.loadError : t.ui.shipAboard}
                    </span>
                )}
                <button
                    type="button"
                    onClick={onLaunch}
                    disabled={busy}
                    aria-busy={busy || undefined}
                    onMouseEnter={() => setHot(true)}
                    onMouseLeave={() => setHot(false)}
                    onFocus={() => setHot(true)}
                    onBlur={() => setHot(false)}
                    style={launch}
                >
                    {rocketIcon(narrow ? 18 : 16)}
                    {busy ? t.game.loading : error ? t.game.retryLoad : t.ui.shipLaunch}
                </button>
                <button type="button" onClick={onExit} aria-keyshortcuts="Escape" style={exit}>
                    {t.ui.shipExit}
                </button>
            </div>
        </div>
    );
}
