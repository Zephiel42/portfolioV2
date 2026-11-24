import { describe, expect, it } from "vitest";
import { PAGE_META } from "../../seo";
import { FACE_IDS } from "../../world/layout/faceFrames";
import { FACE_LAYOUT } from "../../world/layout/worldLayout";
import { CARD_ORDER, CARD_SECTIONS, cardMeta, isPlainClick, nextTabIndex, parseSection, sectionCards } from "../cardModel";

const sorted = <T,>(a: readonly T[]) => [...a].sort();

describe("sections", () => {
    it("CARD_SECTIONS is a permutation of the cube faces, Profile first and Game last", () => {
        expect(sorted(CARD_SECTIONS)).toEqual(sorted(FACE_IDS));
        expect(CARD_SECTIONS[0]).toBe("front");
        expect(CARD_SECTIONS[CARD_SECTIONS.length - 1]).toBe("back");
    });
    it("every page appears once, and every card is a real page", () => {
        const paths = CARD_SECTIONS.flatMap((f) => sectionCards(f).map((p) => p.path));
        expect(paths).toHaveLength(18);
        expect(new Set(paths).size).toBe(18);
        for (const p of paths) expect(PAGE_META[p], p).toBeDefined();
    });
    it("the game section has no page cards", () => {
        expect(sectionCards("back")).toEqual([]);
        expect(FACE_LAYOUT.back.game).toBe(true);
    });
    it("every CARD_ORDER entry is a permutation of its face's pages", () => {
        for (const [face, order] of Object.entries(CARD_ORDER)) {
            const pads = FACE_LAYOUT[face as keyof typeof FACE_LAYOUT].pads.map((p) => p.path);
            expect(sorted(order ?? []), face).toEqual(sorted(pads));
            expect(sectionCards(face as keyof typeof FACE_LAYOUT).map((p) => p.path)).toEqual(order);
        }
    });
    it("faces without an order keep the cube layout order", () => {
        expect(sectionCards("front")).toEqual(FACE_LAYOUT.front.pads);
    });
});

describe("parseSection", () => {
    it("accepts slugs and face ids", () => {
        expect(parseSection("projects")).toBe("right");
        expect(parseSection("right")).toBe("right");
        expect(parseSection("Game")).toBe("back");
        expect(parseSection("profile")).toBe("front");
        expect(parseSection("skills")).toBe("bottom");
    });
    it("rejects the rest", () => {
        expect(parseSection("nope")).toBeNull();
        expect(parseSection(null)).toBeNull();
        expect(parseSection("")).toBeNull();
    });
});

describe("cardMeta", () => {
    it("keeps dates and scores", () => {
        expect(cardMeta("2021 – 2026")).toBe("2021 – 2026");
        expect(cardMeta("980 / 990")).toBe("980 / 990");
    });
    it("drops wordy subtitles", () => {
        expect(cardMeta("about me")).toBeUndefined();
        expect(cardMeta("games · tennis")).toBeUndefined();
        expect(cardMeta(undefined)).toBeUndefined();
    });
});

describe("nextTabIndex", () => {
    it("wraps in both directions", () => {
        expect(nextTabIndex(5, "ArrowRight", 6)).toBe(0);
        expect(nextTabIndex(0, "ArrowLeft", 6)).toBe(5);
        expect(nextTabIndex(2, "ArrowDown", 6)).toBe(3);
        expect(nextTabIndex(2, "ArrowUp", 6)).toBe(1);
    });
    it("Home and End", () => {
        expect(nextTabIndex(3, "Home", 6)).toBe(0);
        expect(nextTabIndex(3, "End", 6)).toBe(5);
    });
    it("other keys are not handled", () => {
        expect(nextTabIndex(3, "Enter", 6)).toBeNull();
        expect(nextTabIndex(3, "a", 6)).toBeNull();
        expect(nextTabIndex(0, "ArrowRight", 0)).toBeNull();
    });
});

describe("isPlainClick", () => {
    const base = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
    it("a plain left click opens the panel", () => {
        expect(isPlainClick(base)).toBe(true);
    });
    it("middle click, modifiers and handled events keep the browser default", () => {
        expect(isPlainClick({ ...base, button: 1 })).toBe(false);
        expect(isPlainClick({ ...base, ctrlKey: true })).toBe(false);
        expect(isPlainClick({ ...base, metaKey: true })).toBe(false);
        expect(isPlainClick({ ...base, shiftKey: true })).toBe(false);
        expect(isPlainClick({ ...base, altKey: true })).toBe(false);
        expect(isPlainClick({ ...base, defaultPrevented: true })).toBe(false);
    });
});
