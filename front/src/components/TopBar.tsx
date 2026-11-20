// Cube-world top bar, styled like the /welcome splash: a diamond avatar with name + role on the
// left (opens the quick resume), and the Cube / Cards switch, Quick Resume / About this site /
// language on the right. Stays mounted in the same place in both modes (focus survives a switch).
import type { CSSProperties } from "react";
import { useLang } from "../context/LangContext";
import { useNarrow } from "../hooks/useNarrow";
import type { ViewMode } from "../cards/viewMode";
import InfoButton from "./InfoButton";
import LangButton from "./LangButton";
import ModeSwitch from "./ModeSwitch";
import { glassPanel, iconButton, pill, tokens } from "./ui/styles";

const stop = (e: { stopPropagation(): void }) => e.stopPropagation();

interface TopBarProps {
    narrow: boolean;
    onResume: () => void;
    onInfo: () => void;
    mode: ViewMode;
    onMode: (mode: ViewMode) => void;
    /** Cards are forced (no WebGL): no switch. */
    hideSwitch?: boolean;
    /** Pointer / focus on the Cube control: warm the 3D chunk. */
    onCubeIntent?: () => void;
}

function AvatarDiamond({ size }: { size: number }) {
    return (
        <span aria-hidden="true" style={{ width: size, height: size, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span
                style={{
                    width: size * 0.74,
                    height: size * 0.74,
                    transform: "rotate(45deg)",
                    overflow: "hidden",
                    borderRadius: 6,
                    border: `1.5px solid ${tokens.accent}`,
                    boxShadow: "0 0 16px rgba(59,130,246,0.55)",
                    background: "#0b1030",
                    position: "relative",
                }}
            >
                <img
                    // 128 px copy (4 KB): the tile shows at most ~48 CSS px; the 800 px original is 110 KB.
                    src="/profil/profilPick-128.jpg"
                    alt=""
                    decoding="async"
                    width={size}
                    height={size}
                    style={{ position: "absolute", left: "-21%", top: "-21%", width: "142%", height: "142%", objectFit: "cover", transform: "rotate(-45deg)" }}
                />
            </span>
        </span>
    );
}

export default function TopBar({ narrow, onResume, onInfo, mode, onMode, hideSwitch, onCubeIntent }: TopBarProps) {
    const { t } = useLang();
    // 721-999 px: icon-only segments, or the identity and the resume pill would overflow.
    const compact = useNarrow("(max-width: 999px)");
    // Phones up to 420 px (360-414 px are the common widths): four icon buttons only leave room for
    // the name with slightly smaller buttons and gaps (still well above the 24 px target minimum).
    const tiny = useNarrow("(max-width: 420px)") && narrow;
    const btn = narrow ? (tiny ? 36 : 42) : 36;

    const identity = (
        <button
            type="button"
            onClick={onResume}
            title={t.ui.quickResume}
            style={{ display: "flex", alignItems: "center", gap: tiny ? 6 : narrow ? 8 : 12, background: "none", border: "none", padding: 0, cursor: "pointer", minWidth: 0, flex: narrow ? 1 : undefined, textAlign: "left", fontFamily: tokens.font }}
        >
            <AvatarDiamond size={tiny ? 34 : narrow ? 38 : 46} />
            <span style={{ minWidth: 0 }}>
                <span
                    style={{
                        display: "block",
                        color: "#fff",
                        fontSize: tiny ? 14 : narrow ? 15 : 19,
                        fontWeight: 700,
                        letterSpacing: tiny ? 0.2 : narrow ? 0.4 : 1,
                        textShadow: "0 0 18px rgba(59,130,246,0.55)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                    }}
                >
                    Matys Grangaud
                </span>
                <span
                    style={{
                        display: "block",
                        color: tokens.accent,
                        fontSize: narrow ? 9.5 : 10.5,
                        fontWeight: 700,
                        letterSpacing: tiny ? 1.6 : narrow ? 2.5 : 3.5,
                        textTransform: "uppercase",
                        marginTop: 2,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                    }}
                >
                    {t.ui.role}
                </span>
            </span>
        </button>
    );

    const resumeIcon = (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
            <path d="M14 3v5h5" />
            <path d="M9 13h6M9 17h4" />
        </svg>
    );

    const actions = (
        <div style={{ display: "flex", alignItems: "center", gap: tiny ? 4 : 8, flexShrink: 0 }}>
            {narrow ? (
                <>
                    <button type="button" onClick={onResume} aria-label={t.ui.quickResume} title={t.ui.quickResume} style={{ ...iconButton(btn), color: tokens.accentSoft }}>
                        {resumeIcon}
                    </button>
                    {!hideSwitch && <ModeSwitch variant="toggle" size={btn} mode={mode} onMode={onMode} onCubeIntent={onCubeIntent} />}
                </>
            ) : (
                <>
                    {!hideSwitch && (
                        <>
                            <ModeSwitch variant={compact ? "icons" : "full"} mode={mode} onMode={onMode} onCubeIntent={onCubeIntent} />
                            <span aria-hidden="true" style={{ width: 1, height: 22, background: tokens.line, margin: "0 2px" }} />
                        </>
                    )}
                    <button type="button" onClick={onResume} style={pill}>
                        {resumeIcon}
                        {t.ui.quickResume}
                    </button>
                    <span aria-hidden="true" style={{ width: 1, height: 22, background: tokens.line, margin: "0 2px" }} />
                </>
            )}
            <InfoButton variant="icon" size={btn} label={t.ui.aboutSite} onOpen={onInfo} />
            <LangButton menuSide="right" variant="icon" size={btn} />
        </div>
    );

    if (narrow) {
        const bar: CSSProperties = {
            ...glassPanel,
            position: "absolute",
            zIndex: 10,
            top: "calc(8px + env(safe-area-inset-top, 0px))",
            left: "calc(8px + env(safe-area-inset-left, 0px))",
            right: "calc(8px + env(safe-area-inset-right, 0px))",
            padding: "6px 8px 6px 4px",
            display: "flex",
            alignItems: "center",
            gap: tiny ? 6 : 8,
        };
        return (
            <header onPointerDown={stop} style={bar}>
                {identity}
                {actions}
            </header>
        );
    }

    return (
        <header onPointerDown={stop} style={{ position: "absolute", zIndex: 10, top: 16, left: 16, right: 16, display: "flex", justifyContent: "space-between", alignItems: "flex-start", pointerEvents: "none" }}>
            <div style={{ ...glassPanel, padding: "8px 18px 8px 8px", pointerEvents: "auto" }}>{identity}</div>
            <div style={{ ...glassPanel, padding: 8, pointerEvents: "auto" }}>{actions}</div>
        </header>
    );
}
