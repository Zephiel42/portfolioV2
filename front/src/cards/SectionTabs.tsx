// Section nav of the card view: a WAI-ARIA tablist (roving tabindex, arrow / Home / End keys,
// automatic activation). Styled by CardMode's stylesheet (cm-tabs / cm-tab).
import { useRef, type CSSProperties, type KeyboardEvent } from "react";
import { useLang } from "../context/LangContext";
import Emblem from "../components/Emblem";
import { FACE_META, type FaceId } from "../world/layout/faceFrames";
import { FACE_EMBLEM } from "../world/render/emblems";
import { nextTabIndex } from "./cardModel";

export const tabId = (f: FaceId) => `cm-tab-${f}`;
export const PANEL_ID = "cm-panel";

interface Props {
    sections: readonly FaceId[];
    value: FaceId;
    onChange: (face: FaceId) => void;
    narrow: boolean;
}

export default function SectionTabs({ sections, value, onChange, narrow }: Props) {
    const { t } = useLang();
    const refs = useRef<(HTMLButtonElement | null)[]>([]);

    const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
        const j = nextTabIndex(i, e.key, sections.length);
        if (j === null) return;
        e.preventDefault();
        onChange(sections[j]);
        refs.current[j]?.focus();
    };

    return (
        <div role="tablist" aria-label={t.cards.sectionsLabel} className="cm-tabs">
            {sections.map((f, i) => {
                const selected = f === value;
                return (
                    <button
                        key={f}
                        ref={(el) => {
                            refs.current[i] = el;
                        }}
                        type="button"
                        role="tab"
                        id={tabId(f)}
                        aria-selected={selected}
                        aria-controls={PANEL_ID}
                        tabIndex={selected ? 0 : -1}
                        // Phones hide the unselected labels (still the accessible name): show them on hover.
                        title={narrow ? t.faces[f] : undefined}
                        className="cm-tab"
                        style={{ "--c": FACE_META[f].bg } as CSSProperties}
                        onClick={() => onChange(f)}
                        onKeyDown={(e) => onKeyDown(e, i)}
                    >
                        <span className="cm-tab-ico" aria-hidden="true">
                            <Emblem id={FACE_EMBLEM[f]} size={narrow ? 20 : 16} strokeWidth={2} />
                        </span>
                        <span className="cm-tab-label">{t.faces[f]}</span>
                    </button>
                );
            })}
        </div>
    );
}
