import { describe, expect, it } from "vitest";
import { normalizePath, parseCitations } from "../citations";

const known = new Set(["/projects/nlu", "/experience/suez", "/contact", "/about"]);

const text = (segments: ReturnType<typeof parseCitations>["segments"]) =>
    segments.map((s) => (s.type === "text" ? s.text : `{${s.path}}`)).join("");

describe("citations", () => {
    it("parses bracket citations and keeps order", () => {
        const r = parseCitations("He interned at SUEZ [/experience/suez] and built an NLU model [/projects/nlu].", known);
        expect(r.cited).toEqual(["/experience/suez", "/projects/nlu"]);
        expect(text(r.segments)).toBe("He interned at SUEZ {/experience/suez} and built an NLU model {/projects/nlu}.");
    });

    it("handles grouped, doubled and markdown-link citations", () => {
        expect(parseCitations("See [/about, /contact].", known).cited).toEqual(["/about", "/contact"]);
        expect(parseCitations("See [[/about]].", known).cited).toEqual(["/about"]);
        const md = parseCitations("Read [the NLU page](/projects/nlu).", known);
        expect(md.cited).toEqual(["/projects/nlu"]);
        expect(text(md.segments)).toBe("Read the NLU page{/projects/nlu}.");
    });

    it("drops unknown routes instead of rendering a dead link", () => {
        const r = parseCitations("He worked at Google [/experience/google].", known);
        expect(r.cited).toEqual([]);
        expect(text(r.segments)).toBe("He worked at Google.");
    });

    it("turns bare known paths into citations but leaves other slashes alone", () => {
        const r = parseCitations("Go to /contact, uses TCP/IP and Node.js/React, ratio 2/3.", known);
        expect(r.cited).toEqual(["/contact"]);
        expect(text(r.segments)).toBe("Go to {/contact}, uses TCP/IP and Node.js/React, ratio 2/3.");
    });

    it("never shows an e-mail address or URL; points to /contact instead", () => {
        const r = parseCitations("Write to someone@example.com or visit https://example.com/x now", known);
        expect(text(r.segments)).not.toMatch(/@|https?:/);
        expect(r.cited).toContain("/contact");
    });

    it("hides a half-typed citation while streaming", () => {
        expect(text(parseCitations("See the page [/proj", known, { streaming: true }).segments)).toBe("See the page ");
    });

    it("normalizes paths", () => {
        expect(normalizePath("/Projects/NLU/")).toBe("/projects/nlu");
        expect(normalizePath("https://site.test/about", "https://site.test")).toBe("/about");
        expect(normalizePath("about")).toBeNull();
        expect(normalizePath("/a b")).toBeNull();
    });
});
