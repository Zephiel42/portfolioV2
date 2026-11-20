import { iconButton } from "./ui/styles";

interface Props {
    onOpen: () => void;
    /** "icon": compact glass icon button matching the cube-world top bar. */
    variant?: "default" | "icon";
    size?: number;
    label?: string;
}

const DEFAULT_STYLE: React.CSSProperties = {
    width: 48, height: 48, borderRadius: 8, border: "1px solid rgba(255,255,255,0.12)",
    cursor: "pointer", background: "rgba(20,20,40,0.75)", backdropFilter: "blur(4px)",
    boxShadow: "0 2px 10px rgba(0,0,0,0.5)", display: "flex", alignItems: "center",
    justifyContent: "center", userSelect: "none", color: "rgba(255,255,255,0.7)",
    fontFamily: "Georgia, serif", fontSize: 18, fontStyle: "italic", fontWeight: 700,
};

export default function InfoButton({ onOpen, variant = "default", size = 36, label = "Info" }: Props) {
    return (
        <button
            type="button"
            style={variant === "icon" ? iconButton(size) : DEFAULT_STYLE}
            title={label}
            aria-label={label}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); onOpen(); }}
        >
            {variant === "icon" ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 11v5.5" />
                    <path d="M12 7.6h.01" />
                </svg>
            ) : "i"}
        </button>
    );
}
