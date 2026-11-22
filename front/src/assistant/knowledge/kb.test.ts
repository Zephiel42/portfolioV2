// Generates kb.generated.json from the real pages and checks its integrity.
// After editing page text, refresh it with:  npx vitest run -u src/assistant/knowledge
// (a plain `npm test` fails while the file is out of date, so the assistant never drifts).
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { PAGE_META } from "../../seo";
import { buildKnowledgeBase, LANGS } from "./generate";
import { NON_CITABLE } from "./sources";
import { extractChunks, htmlToLines, scrubPersonal } from "./extract";

const kb = buildKnowledgeBase();
const json = JSON.stringify(kb, null, 1) + "\n";

// Routes declared in App.tsx (read as text: importing App would pull the 3D scene).
const appSource = readFileSync(path.resolve(__dirname, "../../App.tsx"), "utf-8");
const appRoutes = new Set([...appSource.matchAll(/path="([^"]+)"/g)].map((m) => m[1]));

describe("knowledge base", () => {
    it("is up to date with the pages (run vitest -u to refresh)", async () => {
        await expect(json).toMatchFileSnapshot("./kb.generated.json");
    });

    it("only cites real routes", () => {
        for (const c of kb.chunks) {
            expect(PAGE_META[c.path], c.id).toBeDefined();
            expect(appRoutes.has(c.path), `${c.path} in App.tsx`).toBe(true);
            expect(NON_CITABLE.has(c.path)).toBe(false);
        }
    });

    it("covers every citable route in both languages, with titles", () => {
        const citable = Object.keys(PAGE_META).filter((r) => !NON_CITABLE.has(r));
        for (const route of citable) {
            for (const lang of LANGS) {
                expect(kb.chunks.some((c) => c.path === route && c.lang === lang), `${route} ${lang}`).toBe(true);
                expect(kb.pages[route]?.[lang], `title ${route} ${lang}`).toBeTruthy();
            }
        }
    });

    it("has non-empty, bounded chunks with unique ids", () => {
        const ids = new Set<string>();
        for (const c of kb.chunks) {
            expect(c.text.trim().length).toBeGreaterThan(20);
            expect(c.text.length).toBeLessThanOrEqual(1200);
            expect(ids.has(c.id), c.id).toBe(false);
            ids.add(c.id);
        }
        expect(kb.profile.length).toBeGreaterThan(100);
    });

    it("contains no e-mail address or URL", () => {
        expect(json).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
        expect(json).not.toMatch(/https?:\/\//);
        expect(json).not.toMatch(/linkedin\.com|github\.com/i);
    });

    it("stays within the size budget", () => {
        expect(Buffer.byteLength(json)).toBeLessThan(90_000);
    });

    it("drops the stale 'How it works' cards and the close-panel hints", () => {
        expect(json).not.toMatch(/Close panel|Fermer le panneau/);
        expect(kb.chunks.some((c) => c.path === "/info" && /How it works|Comment ça fonctionne/.test(c.heading))).toBe(false);
    });
});

describe("extract", () => {
    it("splits on headings, decodes entities and strips hints", () => {
        const html =
            "<div><h1>Title &amp; co</h1><p>Intro text that is long enough to stand on its own as a section.</p>" +
            "<h2>Part A</h2><ul><li>one item described with enough words to be kept as its own section of the page</li><li>two&#x27;s</li></ul><p>← Close panel</p>" +
            "<h2>Old</h2><p>stale content that must disappear completely from the output</p></div>";
        const { title, chunks } = extractChunks(html, { path: "/x", lang: "en", skipHeadings: ["old"] });
        expect(title).toBe("Title & co");
        // The short intro is folded into the next section.
        expect(chunks.map((c) => c.heading)).toEqual(["Part A"]);
        expect(chunks[0].text).toMatch(/^Intro text/);
        expect(chunks[0].text).toContain("- two's");
        expect(chunks.map((c) => c.text).join(" ")).not.toMatch(/stale|Close panel/);
    });

    it("scrubs e-mails and URLs", () => {
        expect(scrubPersonal("write to a.b@example.org or https://x.y/z or github.com/me now")).toBe("write to or or now");
        expect(htmlToLines("<p>a<br/>b</p>")).toEqual(["a", "b"]);
    });
});
