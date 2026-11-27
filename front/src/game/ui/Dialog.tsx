// Modal dialog shell shared by the Voyage's pause menu and result screen: role="dialog", aria-modal,
// focus trap (Tab cycles inside), initial focus on the element marked data-autofocus.
// Escape is handled by the game's input layer (it toggles pause), not here.

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { glassPanel, tokens } from "../../components/ui/styles";

const backdrop: CSSProperties = {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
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
            const i = items.indexOf(document.activeElement as HTMLElement);
            const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i >= items.length - 1 ? 0 : i + 1;
            e.preventDefault();
            items[next].focus();
        };
        el.addEventListener("keydown", onKey);
        return () => {
            el.removeEventListener("keydown", onKey);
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
                style={{ ...glassPanel, width, maxWidth: "100%", boxSizing: "border-box", padding: "22px 22px 20px", textAlign: "center", color: tokens.ink }}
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
