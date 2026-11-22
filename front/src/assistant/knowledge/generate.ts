// Knowledge-base generator. Run through vitest (kb.test.ts), which renders every content page in
// both languages and writes kb.generated.json. Never imported by the browser bundle.
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { LangProvider } from "../../context/LangContext";
import { generateLlmsFullTxt, PAGE_META } from "../../seo";
import { extractChunks, scrubPersonal } from "./extract";
import { FACT_SHEET_ROUTES, MANUAL_CHUNKS, PAGE_SOURCES } from "./sources";
import type { KbChunk, KnowledgeBase, Lang } from "./types";

export const LANGS: Lang[] = ["en", "fr"];

/** Renders a page the way prerender does, with the language forced through the LangContext key. */
export function renderPage(path: string, lang: Lang, component: ComponentType): string {
    const store: Record<string, string> = { portfolio_lang: lang };
    (globalThis as { localStorage?: unknown }).localStorage = {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => void (store[k] = v),
        removeItem: (k: string) => void delete store[k],
        clear: () => undefined,
        key: () => null,
        length: 0,
    };
    return renderToStaticMarkup(
        createElement(StaticRouter, { location: path }, createElement(LangProvider, null, createElement(component))),
    );
}

/** Splits the SEO fact sheet into sections; drops the contact block (it lives on /contact). */
export function factSheetSections(md: string): { profile: string; sections: { heading: string; text: string }[] } {
    const parts = md.split(/\n(?=#{2,3} )/);
    const head = parts.shift() ?? "";
    // Intro paragraphs only: the "- Email / LinkedIn / ..." list stops the profile.
    const profile = head
        .replace(/^# .*\n/, "")
        .split(/\n\s*\n/)
        .filter((p) => p.trim() && !/^- /.test(p.trim()))
        .join("\n\n")
        .replace(/\*\*/g, "")
        .trim();
    const sections = parts
        .map((p) => {
            const [first, ...rest] = p.split("\n");
            return { heading: first.replace(/^#+\s*/, "").trim(), text: rest.join("\n").replace(/\*\*/g, "").trim() };
        })
        .filter((s) => s.text.length > 0);
    return { profile: scrubPersonal(profile), sections: sections.map((s) => ({ ...s, text: scrubPersonal(s.text) })) };
}

export function buildKnowledgeBase(): KnowledgeBase {
    const pages: KnowledgeBase["pages"] = {};
    const chunks: KbChunk[] = [];

    for (const src of PAGE_SOURCES) {
        for (const lang of LANGS) {
            const html = renderPage(src.path, lang, src.component);
            const extracted = extractChunks(html, { path: src.path, lang, skipHeadings: src.skipHeadings });
            const title = src.title?.[lang] ?? extracted.title;
            (pages[src.path] ??= { en: "", fr: "" })[lang] = title;
            if (src.extract) chunks.push(...extracted.chunks.map((c) => ({ ...c, title })));
        }
    }

    for (const lang of LANGS) {
        MANUAL_CHUNKS[lang].forEach((m, i) => {
            chunks.push({ ...m, id: `${m.path}#${lang}-manual-${i}`, lang, title: pages[m.path]?.[lang] ?? m.heading });
        });
    }

    // English fact sheet: compact canonical facts, cited to the page each section belongs to.
    const { profile, sections } = factSheetSections(generateLlmsFullTxt());
    sections.forEach((s, i) => {
        const route = FACT_SHEET_ROUTES.find(([re]) => re.test(s.heading))?.[1];
        if (!route) return; // section headers without own content (e.g. "## Experience")
        chunks.push({ id: `${route}#en-facts-${i}`, path: route, lang: "en", title: pages[route]?.en ?? s.heading, heading: s.heading, text: s.text });
    });

    chunks.push(...overviewChunks(pages, chunks));

    return { profile, pages, chunks };
}

/** Section groups that get a one-line-per-page overview, so list questions get a list. */
const OVERVIEWS: { key: string; prefix: string; heading: Record<Lang, string> }[] = [
    { key: "projects", prefix: "/projects/", heading: { en: "Projects overview: all projects", fr: "Aperçu des projets : tous les projets" } },
    { key: "experience", prefix: "/experience/", heading: { en: "Experience overview: all internships", fr: "Aperçu de l'expérience : tous les stages" } },
    { key: "education", prefix: "/education/", heading: { en: "Education overview: degree and certifications", fr: "Aperçu de la formation : diplôme et certifications" } },
];

/**
 * Index chunks (one line per page, with its path so the model can cite each) for "what are his
 * projects / list his internships" questions. Cited to /quick-resume, the site's summary page.
 * English lines use the PAGE_META descriptions; French lines use the start of each page's French text.
 */
export function overviewChunks(pages: KnowledgeBase["pages"], chunks: KbChunk[]): KbChunk[] {
    const out: KbChunk[] = [];
    for (const o of OVERVIEWS) {
        const routes = Object.keys(PAGE_META).filter((r) => r.startsWith(o.prefix) && pages[r]);
        for (const lang of LANGS) {
            const lines = routes.map((r) => {
                const summary =
                    lang === "en"
                        ? PAGE_META[r].description
                        : (chunks.find((c) => c.path === r && c.lang === "fr")?.text ?? "").split("\n").slice(0, 2).join(" — ");
                const short = summary.length > 170 ? `${summary.slice(0, 167).trimEnd()}…` : summary;
                return `- ${pages[r][lang]} [${r}]: ${scrubPersonal(short)}`;
            });
            out.push({
                id: `/quick-resume#${lang}-overview-${o.key}`,
                path: "/quick-resume",
                lang,
                title: pages["/quick-resume"]?.[lang] ?? o.heading[lang],
                heading: o.heading[lang],
                text: lines.join("\n"),
            });
        }
    }
    return out;
}
