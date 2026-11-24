// Card view model: the cube's sections and pages as plain data (pure, no DOM, no three.js).
import type { Translations } from "../i18n/translations";
import type { FaceId } from "../world/layout/faceFrames";
import { FACE_LAYOUT, type PadLayout } from "../world/layout/worldLayout";
import { FACE_EMBLEM } from "../world/render/emblems";

/** Section order of the card view: Profile, Experience, Projects, Education, Skills, Game. */
export const CARD_SECTIONS: readonly FaceId[] = ["front", "left", "right", "top", "bottom", "back"];

/** Face id ("right") or section slug ("projects", the face's emblem id) -> FaceId. */
export function parseSection(v: string | null | undefined): FaceId | null {
    const s = v?.trim().toLowerCase();
    if (!s) return null;
    for (const f of CARD_SECTIONS) if (f === s || FACE_EMBLEM[f] === s) return f;
    return null;
}

/** Card order where it differs from the cube's pad layout: most recent first. */
export const CARD_ORDER: Partial<Record<FaceId, readonly string[]>> = {
    left: ["/experience/suez", "/experience/visc", "/experience/pyralis"],
    right: ["/projects/eco-app", "/projects/portfolio", "/projects/game-3d", "/projects/cybersec", "/projects/nlu", "/projects/dominion"],
};

/** Pages of a section, in card order (the game section has none: it gets the game card). */
export function sectionCards(face: FaceId): readonly PadLayout[] {
    const pads = FACE_LAYOUT[face].pads;
    const order = CARD_ORDER[face];
    if (!order) return pads;
    const rank = (p: PadLayout) => {
        const i = order.indexOf(p.path);
        return i < 0 ? order.length : i;
    };
    return [...pads].sort((a, b) => rank(a) - rank(b));
}

export const padLabel = (t: Translations, pad: Pick<PadLayout, "label">): string => t.labels[pad.label] ?? pad.label;

export const padSub = (t: Translations, pad: Pick<PadLayout, "subtitle">): string | undefined =>
    pad.subtitle ? (t.subtitles[pad.subtitle] ?? pad.subtitle) : undefined;

/** Only dates and scores are worth a chip on a card ("about me", "links"... repeat the title). */
export const cardMeta = (sub?: string): string | undefined => (sub && /\d/.test(sub) ? sub : undefined);

/** WAI-ARIA tabs keyboard model: the index a key moves to, or null when the key is not handled. */
export function nextTabIndex(i: number, key: string, n: number): number | null {
    if (n <= 0) return null;
    switch (key) {
        case "ArrowRight":
        case "ArrowDown":
            return (i + 1) % n;
        case "ArrowLeft":
        case "ArrowUp":
            return (i - 1 + n) % n;
        case "Home":
            return 0;
        case "End":
            return n - 1;
        default:
            return null;
    }
}

/** A plain left click (no modifier): open in the panel. Anything else keeps the link's default (new tab...). */
export function isPlainClick(e: {
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    defaultPrevented: boolean;
}): boolean {
    return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.defaultPrevented;
}
