import { useState } from "react";
import { useLang } from "../context/LangContext";
import { Lang } from "../i18n/translations";
import { iconButton } from "./ui/styles";

const LANGS: { code: Lang; fi: string; label: string }[] = [
    { code: "fr", fi: "fr", label: "Français" },
    { code: "en", fi: "gb", label: "English"  },
];

interface Props {
    menuSide?: "left" | "right";
    /** "icon": compact glass icon button matching the cube-world top bar. */
    variant?: "default" | "icon";
    size?: number;
}

const BTN: React.CSSProperties = {
    width: 48, height: 48, borderRadius: 8, border: "none", cursor: "pointer",
    background: "rgba(20,20,40,0.75)", backdropFilter: "blur(4px)",
    boxShadow: "0 2px 10px rgba(0,0,0,0.5)",
    fontSize: 22, display: "flex", alignItems: "center", justifyContent: "center",
    userSelect: "none",
};

export default function LangButton({ menuSide = "left", variant = "default", size = 36 }: Props) {
    const { lang, setLang, t } = useLang();
    const [open, setOpen]   = useState(false);
    const cur = LANGS.find(l => l.code === lang) ?? LANGS[0];
    const Flag = ({ fi }: { fi: string }) => <span className={`fi fi-${fi}`} style={{ fontSize: 18, borderRadius: 2 }} />;

    return (
        <div style={{ position: "relative" }}>
            <button
                type="button"
                style={variant === "icon" ? iconButton(size) : BTN}
                title={t.ui.language}
                aria-label={t.ui.language}
                aria-haspopup="menu"
                aria-expanded={open}
                onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); setOpen(o => !o); }}
            >
                <Flag fi={cur.fi} />
            </button>

            {open && (
                <div style={{
                    position: "absolute", top: (variant === "icon" ? size : 48) + 6, zIndex: 100,
                    ...(menuSide === "right" ? { right: 0 } : { left: 0 }),
                    background: "rgba(16,16,36,0.95)", backdropFilter: "blur(6px)",
                    borderRadius: 8, boxShadow: "0 4px 20px rgba(0,0,0,0.6)",
                    padding: "4px 0", minWidth: 140,
                }}>
                    {LANGS.map(l => (
                        <button key={l.code}
                            type="button"
                            onPointerDown={e => e.stopPropagation()}
                            onClick={e => { e.stopPropagation(); setLang(l.code); setOpen(false); }}
                            style={{
                                display: "flex", alignItems: "center", gap: 10,
                                width: "100%", background: l.code === lang ? "rgba(68,136,255,0.2)" : "transparent",
                                border: "none", cursor: "pointer", padding: "8px 14px",
                                color: "#ddd", fontSize: 14, fontFamily: "sans-serif",
                            }}
                        >
                            <Flag fi={l.fi} /> {l.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
