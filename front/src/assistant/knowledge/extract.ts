// Turns a rendered content page (static HTML) into plain-text chunks for the knowledge base.
// Pure string processing, no DOM: it runs in the vitest generator (Node) and is unit-tested.
import type { KbChunk, Lang } from "./types";

const ENTITIES: Record<string, string> = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘",
    ldquo: "“", rdquo: "”", hellip: "…", mdash: "—", ndash: "–", middot: "·", rarr: "→",
};

export function decodeEntities(s: string): string {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
        if (e[0] === "#") {
            const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            return Number.isFinite(code) ? String.fromCodePoint(code) : m;
        }
        return ENTITIES[e.toLowerCase()] ?? m;
    });
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
// Bare domains such as "github.com/user" (common TLDs only, so "Node.js" or "Three.js" survive).
const DOMAIN_RE = /\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|io|tech|dev|fr|se|eu)\b(?:\/\S*)?/gi;

/** Removes e-mail addresses and URLs: the assistant points to /contact instead of reciting them. */
export function scrubPersonal(s: string): string {
    return s
        .replace(EMAIL_RE, "")
        .replace(URL_RE, "")
        .replace(DOMAIN_RE, "")
        .replace(/[ \t]{2,}/g, " ");
}

const H = "\u0001"; // heading marker in the intermediate text

/** Static HTML -> lines; headings become "\u0001<level> text". */
export function htmlToLines(html: string): string[] {
    let s = html
        .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, " ")
        // Blocks marked data-kb-skip (e.g. a bibliography) are not knowledge. No nesting of the same tag inside.
        .replace(/<(\w+)\b[^>]*\bdata-kb-skip\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
        .replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, lvl: string, inner: string) => `\n${H}${lvl} ${inner}\n`)
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|li|tr|section|article|header|footer|ul|ol|table|blockquote)>/gi, "\n")
        .replace(/<(li)\b[^>]*>/gi, "\n- ")
        .replace(/<\/(td|th)>/gi, " | ")
        // Adjacent inline elements ("<span>French</span><span>Native</span>") must not glue words.
        .replace(/<\/(span|a|strong|em|b|i|code|small|label)>/gi, " ")
        .replace(/<[^>]+>/g, "");
    s = decodeEntities(s);
    const lines = s
        .split("\n")
        .map((l) =>
            l
                .replace(/\s+/g, " ")
                .replace(/ ([.,)])/g, "$1")
                .replace(/^(- )?\s*\|\s*/, "$1")
                .replace(/\s*\|\s*$/, "")
                .trim(),
        )
        .filter((l) => l.length > 0 && l !== "-" && !l.startsWith("←"));
    // Runs of short list items (tag lists) become one "a · b · c" line: same facts, fewer tokens.
    const out: string[] = [];
    let run: string[] = [];
    const flushRun = () => {
        if (run.length >= 3) out.push(run.join(" · "));
        else out.push(...run.map((r) => `- ${r}`));
        run = [];
    };
    for (const l of lines) {
        if (l.startsWith("- ") && l.length <= 32) run.push(l.slice(2));
        else {
            flushRun();
            out.push(l);
        }
    }
    flushRun();
    return out;
}

export interface ExtractOptions {
    path: string;
    lang: Lang;
    /** Section headings (case-insensitive) to drop, e.g. stale content. */
    skipHeadings?: string[];
    /** Max characters per chunk (~4 chars per token). */
    maxChars?: number;
}

/** Rendered page -> { title, chunks }. Sections are split on h2/h3; long sections are split by line. */
export function extractChunks(html: string, opts: ExtractOptions): { title: string; chunks: KbChunk[] } {
    const maxChars = opts.maxChars ?? 900;
    const skip = new Set((opts.skipHeadings ?? []).map((h) => h.toLowerCase()));
    const lines = htmlToLines(html);

    let title = "";
    const sections: { heading: string; lines: string[] }[] = [];
    let current: { heading: string; lines: string[] } = { heading: "", lines: [] };
    let skipping = false;
    for (const line of lines) {
        if (line.startsWith(H)) {
            const level = Number(line[1]);
            const text = scrubPersonal(line.slice(3)).trim();
            if (level === 1 && !title) {
                title = text;
                continue;
            }
            if (level <= 3) {
                if (current.lines.length) sections.push(current);
                skipping = skip.has(text.toLowerCase());
                current = { heading: text, lines: [] };
                continue;
            }
            // h4: keep as a bold-ish line inside the section
            if (!skipping) current.lines.push(`${text}:`);
            continue;
        }
        if (skipping) continue;
        const clean = scrubPersonal(line).trim();
        // Lines left with no words (icons, arrows) once links are removed are dropped.
        if (/\p{L}{2,}/u.test(clean)) current.lines.push(clean);
    }
    if (current.lines.length && !skipping) sections.push(current);

    // Merge very short sections into a neighbour (the previous one, or the next one for the first).
    const merged: { heading: string; lines: string[] }[] = [];
    let carry: string[] = [];
    for (const sec of sections) {
        const flat = sec.heading ? `${sec.heading}: ${sec.lines.join(" ")}` : sec.lines.join(" ");
        const prev = merged[merged.length - 1];
        if (sec.lines.join(" ").length < 80) {
            if (prev) prev.lines.push(flat);
            else carry.push(flat);
            continue;
        }
        merged.push({ heading: sec.heading, lines: [...carry, ...sec.lines] });
        carry = [];
    }
    if (carry.length) merged.push({ heading: "", lines: carry });

    const chunks: KbChunk[] = [];
    for (const sec of merged) {
        let buf: string[] = [];
        let size = 0;
        const flush = () => {
            if (!buf.length) return;
            chunks.push({
                id: `${opts.path}#${opts.lang}-${chunks.length}`,
                path: opts.path,
                lang: opts.lang,
                title,
                heading: sec.heading,
                text: buf.join("\n"),
            });
            buf = [];
            size = 0;
        };
        for (const l of sec.lines) {
            if (size + l.length > maxChars && buf.length) flush();
            buf.push(l.length > maxChars ? l.slice(0, maxChars) : l);
            size += l.length + 1;
        }
        flush();
    }
    return { title, chunks };
}
