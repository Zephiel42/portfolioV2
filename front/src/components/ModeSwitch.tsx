// Cube / Cards switch of the home top bar.
// - "full": a labelled segmented control (two aria-pressed buttons in a group);
// - "icons": the same with icon-only segments (compact desktop);
// - "toggle": one icon button showing the target mode (phones).
// Hovering or focusing the Cube control warms the 3D chunk (onCubeIntent).
import { useState, type CSSProperties } from "react";
import { useLang } from "../context/LangContext";
import type { ViewMode } from "../cards/viewMode";
import { iconButton, tokens } from "./ui/styles";

export const CubeIcon = ({ size = 16 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M12 3 20 7.5v9L12 21 4 16.5v-9z" />
        <path d="M4 7.5 12 12l8-4.5" />
        <path d="M12 12v9" />
    </svg>
);

export const CardsIcon = ({ size = 16 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <rect x="4" y="4" width="7" height="7" rx="1.5" />
        <rect x="13" y="4" width="7" height="7" rx="1.5" />
        <rect x="4" y="13" width="7" height="7" rx="1.5" />
        <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </svg>
);

interface Props {
    mode: ViewMode;
    onMode: (mode: ViewMode) => void;
    variant: "full" | "icons" | "toggle";
    /** Warm the 3D chunk (pointer or focus on the Cube control). */
    onCubeIntent?: () => void;
    /** Toggle variant: button size. */
    size?: number;
}

export default function ModeSwitch({ mode, onMode, variant, onCubeIntent, size = 42 }: Props) {
    const { t } = useLang();

    if (variant === "toggle") {
        const target: ViewMode = mode === "cube" ? "cards" : "cube";
        const label = target === "cards" ? t.cards.toCards : t.cards.toCube;
        const intent = target === "cube" ? onCubeIntent : undefined;
        return (
            <button
                type="button"
                onClick={() => onMode(target)}
                onPointerEnter={intent}
                onFocus={intent}
                aria-label={label}
                title={label}
                style={{ ...iconButton(size), color: tokens.accentSoft }}
            >
                {target === "cards" ? <CardsIcon size={18} /> : <CubeIcon size={18} />}
            </button>
        );
    }

    const iconsOnly = variant === "icons";
    return (
        <div
            role="group"
            aria-label={t.cards.viewLabel}
            style={{
                display: "flex",
                alignItems: "center",
                gap: 2,
                height: 36,
                padding: 2,
                boxSizing: "border-box",
                borderRadius: 10,
                border: `1px solid ${tokens.line}`,
                background: "rgba(20,26,60,0.6)",
            }}
        >
            <Segment
                pressed={mode === "cube"}
                label={t.cards.modeCube}
                iconOnly={iconsOnly}
                icon={<CubeIcon />}
                onClick={() => onMode("cube")}
                onIntent={onCubeIntent}
            />
            <Segment
                pressed={mode === "cards"}
                label={t.cards.modeCards}
                iconOnly={iconsOnly}
                icon={<CardsIcon />}
                onClick={() => onMode("cards")}
            />
        </div>
    );
}

function Segment({ pressed, label, iconOnly, icon, onClick, onIntent }: {
    pressed: boolean;
    label: string;
    iconOnly: boolean;
    icon: JSX.Element;
    onClick: () => void;
    onIntent?: () => void;
}) {
    const [hover, setHover] = useState(false);
    const style: CSSProperties = {
        height: 30,
        minWidth: iconOnly ? 32 : undefined,
        padding: iconOnly ? 0 : "0 12px",
        boxSizing: "border-box",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
        borderRadius: 8,
        border: `1px solid ${pressed ? "rgba(59,130,246,0.6)" : "transparent"}`,
        background: pressed ? "rgba(59,130,246,0.22)" : hover ? "rgba(255,255,255,0.05)" : "transparent",
        color: pressed ? "#fff" : tokens.accentSoft,
        fontFamily: tokens.font,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: 1.6,
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        cursor: pressed ? "default" : "pointer",
        transition: "background 0.15s, border-color 0.15s, color 0.15s",
    };
    return (
        <button
            type="button"
            aria-pressed={pressed}
            aria-label={iconOnly ? label : undefined}
            title={iconOnly ? label : undefined}
            onClick={onClick}
            onPointerEnter={() => {
                setHover(true);
                onIntent?.();
            }}
            onPointerLeave={() => setHover(false)}
            onFocus={onIntent}
            style={style}
        >
            {icon}
            {!iconOnly && <span>{label}</span>}
        </button>
    );
}
