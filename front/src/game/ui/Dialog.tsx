// Modal dialog shell shared by the Voyage's pause menu and result screen: role="dialog", aria-modal,
// focus trap (Tab cycles inside, and brings focus back in if a click on the backdrop dropped it),
// initial focus on the element marked data-autofocus. Taller than a short (landscape phone) screen,
// the panel scrolls instead of running off the edges.
// Escape is handled by the game's input layer (it toggles pause), not here.

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { glassPanel, tokens } from "../../components/ui/styles";

const backdrop: CSSProperties = {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "max(12px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) max(12px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px))",
    boxSizing: "border-box",
    background: "rgba(6,6,18,0.55)",
    pointerEvents: "auto",
    zIndex: 5,
};

export function Dialog({ label, children, width = 360 }: { label: string; children: ReactNode; width?: number }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const prev = document.activeElement as HTMLElement | null;
        const first = el.querySelector<HTMLElement>("[data-autofocus]") ?? el.querySelector<HTMLElement>("button");
        first?.focus({ preventScroll: true });
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Tab") return;
            const items = Array.from(el.querySelectorAll<HTMLElement>("button:not([disabled])"));
            if (!items.length) return;
            // Focus outside the dialog (e.g. on <body> after a click on the backdrop): -1 restarts the cycle.
            const i = items.indexOf(document.activeElement as HTMLElement);
            const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i >= items.length - 1 ? 0 : i + 1;
            e.preventDefault();
            items[next].focus();
        };
        // On the document, not the dialog: Tab must be caught even when focus has left the dialog.
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("keydown", onKey);
            if (prev && prev.isConnected) prev.focus({ preventScroll: true });
        };
    }, []);
    return (
        <div style={backdrop} onPointerDown={(e) => e.stopPropagation()}>
            <div
                ref={ref}
                role="dialog"
                aria-modal="true"
                aria-label={label}
                style={{ ...glassPanel, width, maxWidth: "100%", maxHeight: "100%", overflowY: "auto", overscrollBehavior: "contain", boxSizing: "border-box", padding: "22px 22px 20px", textAlign: "center", color: tokens.ink }}
            >
                {children}
            </div>
        </div>
    );
}

export const focusRing = `
.cg-btn:focus-visible { outline: 2px solid ${tokens.accentSoft}; outline-offset: 2px; }
.cg-btn:hover { filter: brightness(1.15); }
`;

export const primaryBtn: CSSProperties = {
    height: 44,
    padding: "0 22px",
    borderRadius: 999,
    border: `1px solid ${tokens.accent}`,
    background: "rgba(59,130,246,0.4)",
    color: "#fff",
    fontFamily: tokens.font,
    fontSize: 13,
    fontWeight: 800,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    cursor: "pointer",
    boxShadow: "0 0 20px rgba(59,130,246,0.45)",
};

export const secondaryBtn: CSSProperties = {
    ...primaryBtn,
    border: `1px solid ${tokens.line}`,
    background: "rgba(20,26,60,0.6)",
    color: tokens.ink,
    fontWeight: 700,
    boxShadow: "none",
};
