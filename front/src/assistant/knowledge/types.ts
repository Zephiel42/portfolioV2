export type Lang = "en" | "fr";

/** One retrievable piece of site content. `path` is always a real site route. */
export interface KbChunk {
    id: string;
    path: string;
    lang: Lang;
    /** Page title (h1) in the chunk's language. */
    title: string;
    /** Section heading inside the page ("" for the intro). */
    heading: string;
    text: string;
}

export interface KnowledgeBase {
    /** Short English profile (always in the system prompt). */
    profile: string;
    /** Page titles per route and language (used for citation chips and the route index). */
    pages: Record<string, Record<Lang, string>>;
    chunks: KbChunk[];
}
