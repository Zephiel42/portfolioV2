// The only assistant module in the home chunk: a button that lazy-loads the drawer on first open.
// It imports nothing from the assistant itself, so neither the drawer nor web-llm ships with the page.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useNarrow } from "../../hooks/useNarrow";
import { useLang } from "../../context/LangContext";
import { glassPanel, iconButton, pill, tokens } from "../../components/ui/styles";

const loadDrawer = () => import("../index");
const ChatDrawer = lazy(loadDrawer);

const stop = (e: { stopPropagation(): void }) => e.stopPropagation();

/** The drawer becomes a bottom sheet on phones and on short (landscape) screens. */
const SHEET_QUERY = "(max-width: 760px), (max-height: 500px)";
const SHORT_QUERY = "(max-height: 500px)";

export interface ChatOpenState {
    open: boolean;
    /** Modal bottom sheet: the rest of the cube UI must be inert. */
    sheet: boolean;
}

interface Props {
    narrow: boolean;
    /** Opens a site page in the embedded panel (Home's openPanel). */
    onCite: (label: string, path: string) => void;
    /** True while the embedded panel is open on top: Escape belongs to the panel then. */
    panelOpen: boolean;
    /** Lets Home inert / hide what the drawer covers. */
    onOpenChange?: (state: ChatOpenState) => void;
    /** Home view: "cube" leaves room for the zoom buttons; "cards" (no zoom) sits in the corner. */
    placement?: "cube" | "cards";
}

export const chatIcon = (size = 18) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
        <path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01" strokeWidth="2.6" />
    </svg>
);

export default function ChatLauncher({ narrow, onCite, panelOpen, onOpenChange, placement = "cube" }: Props) {
    const { t } = useLang();
    // The drawer unmounts when closed; its state (conversation, download) lives in the session store.
    const [open, setOpen] = useState(false);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const sheet = useNarrow(SHEET_QUERY) || narrow;
    const short = useNarrow(SHORT_QUERY);

    useEffect(() => {
        onOpenChange?.({ open, sheet });
    }, [open, sheet, onOpenChange]);

    const openDrawer = () => setOpen(true);
    const close = useCallback(() => {
        setOpen(false);
        requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
    }, []);

    // Warm the drawer chunk (not the model) when the user shows intent.
    const prefetch = () => void loadDrawer().catch(() => undefined);

    // Desktop: bottom-right, above the zoom buttons (cube) or in the corner (cards). Phone: right edge
    // under the top bar (the face HUD / the card tab bar owns the bottom edge).
    const position: CSSProperties = narrow
        ? { top: "calc(70px + env(safe-area-inset-top, 0px))", right: "calc(8px + env(safe-area-inset-right, 0px))" }
        : placement === "cards"
          ? { right: 16, bottom: 16 }
          : { right: 16, bottom: 16 + 36 + 6 + 36 + 12 };

    const button: CSSProperties = narrow
        ? { ...iconButton(44), ...glassPanel, borderRadius: 12, color: tokens.accentSoft, border: "1px solid rgba(59,130,246,0.5)" }
        : { ...pill, ...glassPanel, borderRadius: 999, height: 40, border: "1px solid rgba(59,130,246,0.5)", color: tokens.accentSoft, boxShadow: "0 0 22px rgba(59,130,246,0.25)" };

    return (
        <>
            {/* Hidden while the drawer is open: it sits under the drawer / sheet, which has its own close button. */}
            <div onPointerDown={stop} style={{ position: "absolute", zIndex: 10, ...position, visibility: open ? "hidden" : undefined }}>
                <button
                    ref={buttonRef}
                    type="button"
                    onClick={() => (open ? close() : openDrawer())}
                    onPointerEnter={prefetch}
                    onFocus={prefetch}
                    // Icon-only on phones: needs a name. On desktop the visible "Ask AI" is the name
                    // (voice control matches what is shown); the longer hint stays in the tooltip.
                    aria-label={narrow ? t.assistant.short : undefined}
                    title={t.assistant.open}
                    aria-expanded={open}
                    aria-haspopup="dialog"
                    style={{ ...button, cursor: "pointer", fontFamily: tokens.font }}
                >
                    {chatIcon(narrow ? 20 : 16)}
                    {!narrow && <span>{t.assistant.short}</span>}
                </button>
            </div>
            {open && (
                <Suspense fallback={null}>
                    <ChatDrawer sheet={sheet} short={short} onClose={close} onCite={onCite} suspended={panelOpen} />
                </Suspense>
            )}
        </>
    );
}
