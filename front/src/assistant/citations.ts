// Parses the page citations the model writes ([/projects/nlu], [/a, /b], [label](/path), bare /path)
// and keeps only routes that exist. Unknown paths are removed so a hallucinated link never renders.

export type Segment = { type: "text"; text: string } | { type: "cite"; path: string };

export interface ParsedAnswer {
    segments: Segment[];
    /** Valid cited paths, in order of first appearance. */
    cited: string[];
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_RE = /\bhttps?:\/\/\S+/gi;

/** Canonical form of a route-like string, or null when it does not look like one. */
export function normalizePath(raw: string, origin?: string): string | null {
    let p = raw.trim().replace(/^<|>$/g, "");
    if (origin && p.startsWith(origin)) p = p.slice(origin.length) || "/";
    p = p.replace(/[.,;:!?)]+$/, "").replace(/\/+$/, "");
    if (!p.startsWith("/")) return null;
    if (!/^\/[a-z0-9\-/]*$/i.test(p)) return null;
    return p.toLowerCase();
}

// One pass over: markdown link | bracket group | bare path. Bracket groups may hold several paths.
const TOKEN_RE = /\[([^\]\n]{1,80})\]\((\/[^)\s]*)\)|\[\[?\s*(\/[^\]\n]*?)\s*\]?\]|(?<![\w/.])(\/(?:[a-z0-9-]+)(?:\/[a-z0-9-]+)*)/gi;

export function parseCitations(text: string, known: ReadonlySet<string>, opts: { streaming?: boolean } = {}): ParsedAnswer {
    let src = text.replace(EMAIL_RE, "[/contact]").replace(URL_RE, "");
    // While streaming, hide a citation that is still being typed ("... [/proj").
    if (opts.streaming) src = src.replace(/\[\[?\/?[^\]\n]*$/, "");

    const segments: Segment[] = [];
    const cited: string[] = [];
    const pushText = (t: string) => {
        if (!t) return;
        const last = segments[segments.length - 1];
        if (last?.type === "text") last.text += t;
        else segments.push({ type: "text", text: t });
    };
    const pushCite = (p: string) => {
        const last = segments[segments.length - 1];
        if (last?.type === "cite" && last.path === p) return;
        segments.push({ type: "cite", path: p });
        if (!cited.includes(p)) cited.push(p);
    };

    let pos = 0;
    for (const m of src.matchAll(TOKEN_RE)) {
        const start = m.index ?? 0;
        pushText(src.slice(pos, start));
        pos = start + m[0].length;
        if (m[1] !== undefined) {
            // [label](/path): keep the label as text, cite the path when it is real.
            pushText(m[1]);
            const p = normalizePath(m[2]);
            if (p && known.has(p)) pushCite(p);
        } else if (m[3] !== undefined) {
            const paths = m[3]
                .split(/[,;]|\s+(?:and|et)\s+|\s+/)
                .map((s) => normalizePath(s))
                .filter((p): p is string => !!p && known.has(p));
            paths.forEach(pushCite);
        } else {
            const p = normalizePath(m[4]);
            if (p && known.has(p)) pushCite(p);
            else pushText(m[0]);
        }
    }
    pushText(src.slice(pos));

    // Tidy whitespace left where invalid citations were removed: "word  ." -> "word." (French
    // spacing before ":;!?" is kept).
    for (const s of segments) {
        if (s.type === "text") s.text = s.text.replace(/[ \t]+([.,])/g, "$1").replace(/[ \t]{2,}/g, " ");
    }
    return { segments, cited };
}
