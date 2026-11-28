// Client-side retrieval over the knowledge base: BM25 with FR/EN normalisation (accent folding,
// stopwords, light stemming) and a small bilingual synonym table. Pure functions, no model needed.
import type { KbChunk, Lang } from "./knowledge/types";

const STOPWORDS = new Set(
    (
        // English
        "a an and are as at be been but by can could did do does doing for from had has have he her here him his how " +
        "i if in into is it its just me my of on or our she so than that the their them then there these they this " +
        "those to too us was we were what when where which who whom why will with would you your about tell know " +
        "please any some more much very also all " +
        // English question framing (says nothing about the topic)
        "like likes love use used using make made get got give describe explain long many does s located based " +
        "list summarize summarise summary overview main master masters mastered " +
        // French (accents already folded)
        "a au aux avec ce ces cet cette comme dans de des du elle en est et etait il ils je la le les leur lui ma mais " +
        "me mes moi mon ne nos notre nous on ou par pas pour qu que quel quelle quelles quels qui sa se ses son sur ta te " +
        "tes toi ton tu un une vos votre vous y ete etre avoir fait faire peux peut est-ce quoi comment combien pourquoi " +
        "parle parler dis dire sais plus tres aussi tout tous toutes sont ont avait etaient " +
        // French question framing
        "aime aimes utilise utilisees utilises utilisee temps duree dure decris decrire explique expliquer trouve situe " +
        "chez liste lister resumer principal principale principaux principales " +
        "maitrise maitrises maitriser maitrisee maitrisees " +
        // The subject of every page: carries no information for ranking.
        " matys grangaud"
    ).split(/\s+/),
);

/** Lower-case, strip accents, map a few symbols (C++, C#) to words. */
export function normalize(text: string): string {
    return text
        .toLowerCase()
        .replace(/c\+\+/g, " cpp ")
        .replace(/c#/g, " csharp ")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/['’]/g, " ");
}

/** Very light stemming shared by both languages: plurals and a few common endings. */
export function stem(token: string): string {
    if (token.length <= 3) return token;
    if (token.endsWith("ies") && token.length > 4) return token.slice(0, -3) + "y";
    if (token.endsWith("aux") && token.length > 4) return token.slice(0, -3) + "al";
    if (/[^s]s$/.test(token) || /[^x]x$/.test(token)) return token.slice(0, -1);
    return token;
}

export function tokenize(text: string): string[] {
    const out: string[] = [];
    for (const raw of normalize(text).split(/[^a-z0-9]+/)) {
        if (!raw || STOPWORDS.has(raw)) continue;
        if (raw.length < 2 && raw !== "c") continue;
        out.push(stem(raw));
    }
    return out;
}

// Groups of equivalent terms (EN/FR). A query term pulls in the rest of its group at a lower weight.
const SYNONYM_GROUPS: string[][] = [
    ["internship", "intern", "stage", "stagiaire", "experience", "job", "work", "worked", "travail", "emploi", "poste", "role", "position", "mission"],
    ["education", "formation", "study", "studied", "etude", "etudie", "etudier", "school", "ecole", "diplome", "degree", "university", "universite", "polytech"],
    ["skill", "competence", "techno", "technology", "technologie", "stack", "tool", "outil", "framework", "library", "librairie", "bibliotheque", "langage", "programming", "programmation"],
    ["project", "projet", "built", "construit", "realisation"],
    ["language", "langue", "speak", "parle", "english", "anglais", "french", "francais", "japanese", "japonais", "german", "allemand", "toeic"],
    ["hobby", "hobbie", "loisir", "passion", "free", "sport", "interest", "interet"],
    ["contact", "email", "mail", "reach", "joindre", "contacter", "linkedin", "github", "hire", "recruter", "embaucher", "available", "disponible", "opportunity", "opportunite"],
    ["ai", "ia", "llm", "intelligence", "artificielle", "artificial", "nlp", "nlu", "rag"],
    ["think", "pense", "opinion", "view", "avis", "regard"],
    ["security", "securite", "cyber", "cybersecurite", "cybersecurity", "pentest", "hacking", "audit"],
    ["game", "jeu", "gaming", "multiplayer", "multijoueur"],
    ["reading", "lecture", "book", "livre", "read", "lire"],
    ["sweden", "suede", "norrkoping", "visc"],
    ["site", "portfolio", "website", "cube", "navigate", "naviguer"],
    ["soft", "savoir", "qualite", "quality", "teamwork", "equipe", "team"],
];

const SYNONYMS = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
    const stems = [...new Set(group.map(stem))];
    for (const s of stems) SYNONYMS.set(s, [...(SYNONYMS.get(s) ?? []), ...stems.filter((x) => x !== s)]);
}

export function expandQuery(tokens: string[]): Map<string, number> {
    const weights = new Map<string, number>();
    for (const t of tokens) weights.set(t, Math.max(weights.get(t) ?? 0, 1));
    for (const t of tokens) {
        for (const syn of SYNONYMS.get(t) ?? []) weights.set(syn, Math.max(weights.get(syn) ?? 0, 0.5));
    }
    return weights;
}

const FR_HINTS = new Set("le la les des du une est et que qui quoi quel quelle quels comment pourquoi ou avec pour sur dans il elle son ses ce cette tu vous je ai fait a-t-il est-ce".split(" "));
const EN_HINTS = new Set("the is are what which who how why does did do has have his he with for about in on of and you your can tell".split(" "));

/** Guesses the language of a message from function words; `fallback` when unclear. */
export function detectLang(text: string, fallback: Lang): Lang {
    let fr = 0;
    let en = 0;
    for (const w of normalize(text).split(/[^a-z-]+/)) {
        if (FR_HINTS.has(w)) fr++;
        if (EN_HINTS.has(w)) en++;
    }
    if (/[àâçéèêëîïôûùœ]/i.test(text)) fr += 1;
    if (fr === en) return fallback;
    return fr > en ? "fr" : "en";
}

interface Doc {
    chunk: KbChunk;
    tf: Map<string, number>;
    len: number;
}

export interface RetrievalIndex {
    docs: Doc[];
    df: Map<string, number>;
    avgLen: number;
}

export interface ScoredChunk {
    chunk: KbChunk;
    score: number;
}

const isOverview = (c: KbChunk) => c.id.includes("-overview-");
const chunkAbout = (c: KbChunk) => `${c.path.replace(/[/-]/g, " ")} ${c.title} ${c.heading}`;

export function buildIndex(chunks: KbChunk[]): RetrievalIndex {
    const df = new Map<string, number>();
    const docs = chunks.map((chunk) => {
        // Title, heading and route words ("projects", "experience"...) count twice: they say what
        // the chunk is about.
        const about = chunkAbout(chunk);
        // Overview chunks (one line per project / internship) are indexed by their heading only:
        // they answer "list his projects", not "what did he do at SUEZ".
        const tokens = isOverview(chunk) ? [...tokenize(about), ...tokenize(about)] : [...tokenize(about), ...tokenize(`${about} ${chunk.text}`)];
        const tf = new Map<string, number>();
        for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
        for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
        return { chunk, tf, len: tokens.length };
    });
    const avgLen = docs.reduce((s, d) => s + d.len, 0) / Math.max(1, docs.length);
    return { docs, df, avgLen };
}

export interface RetrieveOptions {
    k: number;
    /** Language of the conversation: chunks in this language get a small boost. */
    lang: Lang;
    /** Max chunks per page, so the context covers more than one page. */
    perPath?: number;
}

const K1 = 1.2;
const B = 0.75;

export function retrieve(index: RetrievalIndex, query: string, opts: RetrieveOptions): ScoredChunk[] {
    const queryTerms = [...new Set(tokenize(query))];
    const weights = expandQuery(queryTerms);
    if (weights.size === 0) return [];
    const n = index.docs.length;
    const scored: ScoredChunk[] = [];
    for (const d of index.docs) {
        let score = 0;
        for (const [term, w] of weights) {
            const f = d.tf.get(term);
            if (!f) continue;
            const df = index.df.get(term) ?? 0;
            const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
            score += w * idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.len) / index.avgLen)));
        }
        if (score <= 0) continue;
        if (d.chunk.lang === opts.lang) score *= 1.2;
        // Overviews only match category words ("projects", "stages"...). When the whole question is
        // about a category, the visitor wants a list, which no single page gives; when it also names
        // something specific ("role at SUEZ", "Docker"), the overview's other lines are only noise.
        if (isOverview(d.chunk)) {
            const pure = queryTerms.every((t) => d.tf.has(t) || (SYNONYMS.get(t) ?? []).some((x) => d.tf.has(x)));
            if (!pure) continue;
            score *= OVERVIEW_BOOST;
        }
        scored.push({ chunk: d.chunk, score });
    }
    scored.sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id));
    if (scored.length === 0) return [];

    // The same section exists in English and French: keep one copy (in the reply language when it
    // exists) so the context does not repeat itself in two languages.
    const byKey = new Map<string, Partial<Record<Lang, KbChunk>>>();
    for (const s of scored) {
        const key = sectionKey(s.chunk);
        const copies = byKey.get(key) ?? {};
        copies[s.chunk.lang] ??= s.chunk;
        byKey.set(key, copies);
    }

    const top = scored[0].score;
    const perPath = opts.perPath ?? 2;
    const counts = new Map<string, number>();
    const seenKeys = new Set<string>();
    const out: ScoredChunk[] = [];
    for (const s of scored) {
        const key = sectionKey(s.chunk);
        if (seenKeys.has(key)) continue;
        // Relative cut-off: weak matches (a summary sentence that merely names the topic) add noise
        // that small models mix into the answer.
        if (out.length >= MIN_KEEP && s.score < REL_CUTOFF * top) break;
        // Summary chunks (/quick-resume) mention every job and project: only when nearly as relevant
        // as the best page-specific hit.
        if (out.length > 0 && s.chunk.path === SUMMARY_PATH && s.score < SUMMARY_CUTOFF * top) continue;
        const c = counts.get(s.chunk.path) ?? 0;
        if (c >= perPath) continue;
        counts.set(s.chunk.path, c + 1);
        seenKeys.add(key);
        const chunk = byKey.get(key)?.[opts.lang] ?? s.chunk;
        out.push({ chunk, score: s.score });
        if (out.length >= opts.k) break;
    }
    return out;
}

/** Results always kept before the relative cut-off applies. */
const MIN_KEEP = 2;
/** Further results must score at least this share of the best one. */
const REL_CUTOFF = 0.55;
const SUMMARY_PATH = "/quick-resume";
const SUMMARY_CUTOFF = 0.8;
// Applied only to pure category questions ("what are his projects?"). At 1.6 the margin over a project's
// own "facts" chunk was under 1% and flipped with unrelated content changes.
const OVERVIEW_BOOST = 1.8;

/** Language-independent section id: "/experience/suez#en-1" and "#fr-1" are the same section. */
export function sectionKey(c: KbChunk): string {
    return c.id.replace(/#(en|fr)-/, "#");
}

/**
 * Share of the question's content words found (directly or through a synonym) in the retrieved
 * chunks. Low coverage means the site does not talk about what is asked: better to say so than
 * to let a small model guess.
 */
export function coverage(query: string, results: ScoredChunk[]): number {
    const terms = [...new Set(tokenize(query))];
    if (terms.length === 0) return 1;
    const seen = new Set<string>();
    for (const r of results) for (const t of tokenize(`${chunkAbout(r.chunk)} ${r.chunk.text}`)) seen.add(t);
    const covered = terms.filter((t) => seen.has(t) || (SYNONYMS.get(t) ?? []).some((s) => seen.has(s)));
    return covered.length / terms.length;
}

/** Whether the retrieved content plausibly answers the question: every word for 1-2 word questions, 60 % otherwise. */
export function isAnswerable(query: string, results: ScoredChunk[]): boolean {
    const n = new Set(tokenize(query)).size;
    if (n === 0) return true; // "who is he?", "tell me more": the profile and the history answer those
    if (results.length === 0) return false;
    return coverage(query, results) >= (n <= 2 ? 1 : 0.6);
}
