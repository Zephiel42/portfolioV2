import { describe, expect, it } from "vitest";
import { translations } from "../../../i18n/translations";
import { fill, fmtCount, fmtNum, fmtPercent, fmtTime, ringDash, sectorTitle } from "../format";

const strip = (s: string) => s.replace(/[  ]/g, " ");

describe("HUD formatting", () => {
    it("numbers per locale", () => {
        expect(fmtNum(1234.4, "en")).toBe("1,234");
        expect(strip(fmtNum(1234, "fr"))).toBe("1 234");
        expect(fmtNum(NaN, "en")).toBe("0");
        expect(fmtCount(12, 342, "en")).toBe("12 / 342");
    });
    it("percent rounds down and clamps", () => {
        expect(fmtPercent(0.64, "en")).toBe("64%");
        expect(fmtPercent(0.999, "en")).toBe("99%");
        expect(fmtPercent(1, "en")).toBe("100%");
        expect(fmtPercent(1.7, "en")).toBe("100%");
        expect(fmtPercent(-1, "en")).toBe("0%");
        // French puts a no-break space before the sign (never a breaking one).
        const fr = fmtPercent(0.64, "fr");
        expect(strip(fr)).toBe("64 %");
        expect(fr).not.toContain(" ");
    });
    it("time as m:ss", () => {
        expect(fmtTime(0)).toBe("0:00");
        expect(fmtTime(65.9)).toBe("1:05");
        expect(fmtTime(180)).toBe("3:00");
        expect(fmtTime(-3)).toBe("0:00");
    });
    it("placeholders and sector titles", () => {
        expect(fill("Ship lost at {p}", { p: "64%" })).toBe("Ship lost at 64%");
        expect(fill("{a} {b}", { a: 1 })).toBe("1 {b}");
        const g = translations.en.game;
        expect(sectorTitle(g.sector, 2, g.sectors.belt)).toBe("Sector 3 · Asteroid belt");
        expect(sectorTitle(translations.fr.game.sector, 0, translations.fr.game.sectors.departure)).toBe("Secteur 1 · Départ");
    });
    it("magnet ring dash", () => {
        const [c, full] = ringDash(1, 10);
        expect(c).toBeCloseTo(2 * Math.PI * 10, 9);
        expect(full).toBeCloseTo(0, 9);
        expect(ringDash(0.25, 10)[1]).toBeCloseTo(c * 0.75, 9);
        expect(ringDash(NaN, 10)[1]).toBeCloseTo(c, 9);
    });
    it("EN and FR game strings have the same keys and placeholders", () => {
        const en = translations.en.game as unknown as Record<string, unknown>;
        const fr = translations.fr.game as unknown as Record<string, unknown>;
        expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
        const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
        for (const k of Object.keys(en)) {
            if (typeof en[k] === "string") expect(holes(fr[k] as string), k).toEqual(holes(en[k] as string));
        }
        // French typography: no plain space before : ; ? !
        for (const k of Object.keys(fr)) {
            if (typeof fr[k] === "string") expect(fr[k] as string, k).not.toMatch(/ [:;?!]/);
        }
    });
});
