import { describe, expect, it } from "vitest";
import { translations, type Lang } from "../../i18n/translations";
import { CARD_SECTIONS, cardMeta, padSub, sectionCards } from "../cardModel";

const LANGS: Lang[] = ["en", "fr"];
const pads = CARD_SECTIONS.flatMap((f) => sectionCards(f));

describe.each(LANGS)("card view strings (%s)", (lang) => {
    const t = translations[lang];

    it("every cards.* string is non-empty", () => {
        for (const [k, v] of Object.entries(t.cards)) {
            if (k === "desc") continue;
            expect(typeof v, k).toBe("string");
            expect((v as string).trim().length, k).toBeGreaterThan(0);
        }
    });

    it("the phone switch cue has exactly one {icon} slot", () => {
        expect(t.cards.switchCue.split("{icon}")).toHaveLength(2);
    });

    it("has a one-line description (<= 90 characters) for every page, and no extra keys", () => {
        const paths = pads.map((p) => p.path).sort();
        expect(Object.keys(t.cards.desc).sort()).toEqual(paths);
        for (const p of paths) {
            const d = t.cards.desc[p];
            expect(d?.trim().length, p).toBeGreaterThan(0);
            expect([...d].length, `${p}: ${d}`).toBeLessThanOrEqual(90);
        }
    });

    it("every dated pad shows its date / score chip", () => {
        for (const pad of pads) {
            if (!pad.subtitle || !/\d/.test(pad.subtitle)) continue;
            expect(cardMeta(padSub(t, pad)), pad.path).toBeDefined();
        }
    });

    it("section names and hints exist", () => {
        for (const f of CARD_SECTIONS) {
            expect(t.faces[f].length, f).toBeGreaterThan(0);
            expect(t.faceHints[f].length, f).toBeGreaterThan(0);
        }
    });
});

describe("English card subtitles", () => {
    it("are not left in French", () => {
        const subs = pads.map((p) => padSub(translations.en, p) ?? "");
        for (const s of subs) expect(s, s).not.toMatch(/\b(Mai|Sept|Juin|Juil)\b/);
    });
});
