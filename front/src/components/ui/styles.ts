// Shared look of the cube-world UI (HUD, top bar, zoom), matching the /welcome splash:
// dark navy glass, blue #3b82f6 glow, spaced uppercase labels.
import type { CSSProperties } from "react";

export const tokens = {
    accent: "#3b82f6",
    accentSoft: "#8ab8ff",
    ink: "#e8eeff",
    muted: "rgba(200,215,255,0.55)",
    line: "rgba(68,136,255,0.22)",
    glass: "rgba(8,10,26,0.72)",
    font: "system-ui, 'Segoe UI', Roboto, sans-serif",
} as const;

export const glassPanel: CSSProperties = {
    background: tokens.glass,
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    border: `1px solid ${tokens.line}`,
    borderRadius: 14,
    boxShadow: "0 8px 32px rgba(0,0,0,0.45), 0 0 22px rgba(59,130,246,0.08)",
    fontFamily: tokens.font,
    color: tokens.ink,
};

/** Square icon button (36 px desktop, 44 px touch). */
export const iconButton = (size = 36): CSSProperties => ({
    width: size,
    height: size,
    flexShrink: 0,
    borderRadius: 10,
    border: `1px solid ${tokens.line}`,
    background: "rgba(20,26,60,0.6)",
    color: tokens.ink,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 0,
    userSelect: "none",
    transition: "background 0.15s, border-color 0.15s, box-shadow 0.15s",
});

export const pill: CSSProperties = {
    background: "rgba(59,130,246,0.14)",
    border: "1px solid rgba(59,130,246,0.5)",
    color: tokens.accentSoft,
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    padding: "0 14px",
    height: 36,
    borderRadius: 999,
    cursor: "pointer",
    whiteSpace: "nowrap",
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    fontFamily: tokens.font,
};

/** Hex colour + alpha (0..1) -> #rrggbbaa. */
export const alpha = (hex: string, a: number): string =>
    `${hex}${Math.round(Math.max(0, Math.min(1, a)) * 255)
        .toString(16)
        .padStart(2, "0")}`;
