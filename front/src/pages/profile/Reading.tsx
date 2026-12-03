import { useEffect, useRef, useState } from "react";
import { useLang } from "../../context/LangContext";
import BackHint from "../../components/BackHint";

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------
const T = {
    en: {
        meta: "Reading · Books",
        title: "Reading",
        profileTitle: "My reading profile",
        genre: {
            label: "Genre",
            value: "Mostly fantasy, but I read across all genres",
        },
        author: { label: "Favourite author", value: "Bernard Werber" },
        series: {
            label: "Favourite series",
            value: "The Farseer cycles (Robin Hobb)",
            note: "Three trilogies — the first remains a firm favourite, and Royal Assassin is a highlight.",
        },
        mention: {
            label: "Honourable mention",
            value: "The Foundation trilogy (Isaac Asimov)",
        },
        current: {
            label: "Currently reading",
            value: "Alternating between light novels, standalone fantasy and technical books, depending on my motivation.",
        },
        fantasyTitle: "Why fantasy?",
        fantasy:
            "Fantasy gives stories room that realism doesn't: centuries-long politics, magic with real rules, characters put through things that feel both strange and very human. Personally, I appreciate that mix of simple and complex.",
        recTitle: "Community recommendations",
        recIntro:
            "Read something you loved and want to share it? Add it below; the most-voted titles rise to the top. Any genre is welcome, preferably in English or French. It's an unsubtle way for me to find new reads, so add anything you enjoyed.",
        recEmpty: "No recommendations yet — be the first!",
        votes: (n: number) => (n === 1 ? "1 vote" : `${n} votes`),
        remaining: (n: number) => (n === 1 ? "1 character left" : `${n} characters left`),
        formTitle: "Recommend a book",
        formBook: "Title *",
        formAuthor: "Author (optional)",
        formSubmit: "Recommend",
        formSending: "Sending…",
        formDone: "Thanks! Vote counted.",
        formError: "Something went wrong. Please try again.",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "Lectures · Livres",
        title: "Lectures",
        profileTitle: "Mon profil de lecteur",
        genre: {
            label: "Genre",
            value: "Surtout de la fantasy, mais je lis tous les genres",
        },
        author: { label: "Auteur préféré", value: "Bernard Werber" },
        series: {
            label: "Série préférée",
            value: "Les cycles de l'Assassin (Robin Hobb)",
            note: "Trois trilogies — la première reste ma préférée, et L'Assassin royal est un incontournable.",
        },
        mention: {
            label: "Mention honorable",
            value: "La trilogie Fondation (Isaac Asimov)",
        },
        current: {
            label: "En ce moment",
            value: "J'alterne entre light novels, romans de fantasy indépendants et livres techniques, selon ma motivation.",
        },
        fantasyTitle: "Pourquoi la fantasy ?",
        fantasy:
            "La fantasy offre aux histoires une liberté que le réalisme n'autorise pas : des siècles d'intrigues politiques, une magie qui obéit à de vraies règles, des personnages mis à l'épreuve de façon à la fois étrange et très humaine. Et personnellement, j'apprécie ce mélange de simplicité et de complexité.",
        recTitle: "Recommandations de la communauté",
        recIntro:
            "Vous avez adoré un livre et vous voulez le partager ? Ajoutez-le ci-dessous : les titres les plus votés remontent en tête. Tous les genres sont les bienvenus, idéalement en anglais ou en français. C'est une façon peu subtile pour moi de trouver de nouvelles lectures, alors n'hésitez pas à ajouter tout ce que vous avez aimé.",
        recEmpty: "Pas encore de recommandation — soyez le premier !",
        votes: (n: number) => (n === 1 ? "1 vote" : `${n} votes`),
        remaining: (n: number) => (n <= 1 ? `${n} caractère restant` : `${n} caractères restants`),
        formTitle: "Recommander un livre",
        formBook: "Titre *",
        formAuthor: "Auteur (facultatif)",
        formSubmit: "Recommander",
        formSending: "Envoi…",
        formDone: "Merci ! Vote enregistré.",
        formError: "Une erreur est survenue. Veuillez réessayer.",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Book {
    id: number;
    title: string;
    author: string;
    votes: number;
}

/** Guestbook strings are visitor input. Render them as text, never as HTML. */
function asPlainText(value: unknown): string {
    if (typeof value !== "string") return "";
    return value
        .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const S = {
    page: {
        background: "#0d0d1a",
        color: "#ddd",
        minHeight: "100vh",
        padding: "40px 36px",
        fontFamily: "sans-serif",
        boxSizing: "border-box" as const,
    },
    meta: {
        color: "#ffd166",
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: 1,
        textTransform: "uppercase" as const,
        marginBottom: 6,
    },
    title: {
        color: "#ffffff",
        marginTop: 4,
        marginBottom: 28,
        fontSize: 26,
        lineHeight: 1.3,
    },
    section: { marginBottom: 32 },
    sTitle: {
        color: "#ffd166",
        fontWeight: 700,
        fontSize: 14,
        letterSpacing: 1,
        textTransform: "uppercase" as const,
        marginBottom: 16,
    },
    row: {
        display: "flex",
        gap: 8,
        marginBottom: 12,
        alignItems: "flex-start",
    },
    rowLabel: { color: "#888", fontSize: 13, minWidth: 160, flexShrink: 0 },
    rowVal: { color: "#ddd", fontSize: 13, lineHeight: 1.6 },
    rowNote: {
        color: "#aaa",
        fontSize: 12,
        marginTop: 3,
        lineHeight: 1.5,
        fontStyle: "italic" as const,
    },
    hr: {
        border: "none",
        borderTop: "1px solid rgba(255,255,255,0.07)",
        margin: "28px 0",
    },
    // Book list
    bookCard: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "10px 14px",
        background: "rgba(255,209,102,0.06)",
        border: "1px solid rgba(255,209,102,0.15)",
        borderRadius: 8,
        marginBottom: 8,
    },
    bookInfo: { display: "flex", flexDirection: "column" as const, flex: "1 1 auto", minWidth: 0 },
    bookTitle: { color: "#eee", fontSize: 14, fontWeight: 600 },
    bookAuth: { color: "#888", fontSize: 12, marginTop: 2 },
    bookBadge: {
        color: "#ffd166",
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: "nowrap" as const,
    },
    rank1: { color: "#ffd700" },
    rank2: { color: "#c0c0c0" },
    rank3: { color: "#cd7f32" },
    // Fantasy quote block
    quoteBox: {
        background: "rgba(255,209,102,0.06)",
        borderLeft: "3px solid rgba(255,209,102,0.5)",
        borderRadius: "0 8px 8px 0",
        padding: "14px 18px",
        margin: "0 0 0 0",
        color: "#bbb",
        fontSize: 14,
        lineHeight: 1.8,
        fontStyle: "italic" as const,
    },
    // Form
    formWrap: {
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 10,
        padding: "20px 22px",
    },
    input: {
        width: "100%",
        background: "rgba(255,255,255,0.06)",
        border: "1px solid rgba(255,255,255,0.12)",
        borderRadius: 6,
        padding: "9px 12px",
        color: "#ddd",
        fontSize: 14,
        fontFamily: "sans-serif",
        boxSizing: "border-box" as const,
        marginBottom: 10,
        outline: "none",
    },
    btn: {
        background: "#7209b7",
        border: "none",
        borderRadius: 6,
        color: "#fff",
        fontWeight: 600,
        fontSize: 14,
        padding: "10px 24px",
        cursor: "pointer",
        marginTop: 4,
    },
    feedback: { fontSize: 13, marginTop: 10 },
    hint: { color: "#8f9bbd", fontSize: 12 },
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function Reading() {
    const { lang } = useLang();
    const t = T[lang];

    const [books, setBooks] = useState<Book[]>([]);
    const [bookTitle, setBookTitle] = useState("");
    const [author, setAuthor] = useState("");
    const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">(
        "idle",
    );
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        fetch("/api/books")
            .then((r) => r.json())
            .then(setBooks)
            .catch(() => {});
    }, []);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!bookTitle.trim()) {
            inputRef.current?.focus();
            return;
        }
        setStatus("sending");
        try {
            const res = await fetch("/api/books", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: bookTitle.trim(),
                    author: author.trim(),
                }),
            });
            if (!res.ok) throw new Error();
            const updated: Book = await res.json();
            setBooks((prev) => {
                const filtered = prev.filter((b) => b.id !== updated.id);
                return [updated, ...filtered].sort((a, b) => b.votes - a.votes);
            });
            setBookTitle("");
            setAuthor("");
            setStatus("done");
            setTimeout(() => setStatus("idle"), 3000);
        } catch {
            setStatus("error");
            setTimeout(() => setStatus("idle"), 3000);
        }
    };

    const rankStyle = (i: number) =>
        i === 0 ? S.rank1 : i === 1 ? S.rank2 : i === 2 ? S.rank3 : {};

    return (
        <div className="content-page" style={S.page}>
            <div style={S.meta}>{t.meta}</div>
            <h1 style={S.title}>{t.title}</h1>

            {/* Profile */}
            <div style={S.section}>
                <div style={S.sTitle}>{t.profileTitle}</div>
                {(
                    [
                        { ...t.genre },
                        { ...t.author },
                        { ...t.series },
                        { ...t.mention },
                        { ...t.current },
                    ] as { label: string; value: string; note?: string }[]
                ).map((row) => (
                    <div key={row.label} className="stack-sm" style={S.row}>
                        <span style={S.rowLabel}>{row.label}</span>
                        <span style={S.rowVal}>
                            {row.value}
                            {row.note && (
                                <div style={S.rowNote}>{row.note}</div>
                            )}
                        </span>
                    </div>
                ))}

                {/* Book covers */}
                <div className="stack-sm" style={{ display: "flex", gap: 16, marginTop: 20 }}>
                    <img
                        src="/profil/books/royal assassin.jpg"
                        alt="Royal Assassin"
                        style={{ height: 160, borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)", objectFit: "cover" }}
                    />
                    <img
                        src="/profil/books/Fundamental od devOps and Software Delivery.png"
                        alt="Fundamentals of DevOps and Software Delivery"
                        style={{ height: 160, borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)", objectFit: "cover" }}
                    />
                </div>
            </div>

            <hr style={S.hr} />

            {/* Why fantasy */}
            <div style={S.section}>
                <div style={S.sTitle}>{t.fantasyTitle}</div>
                <div style={S.quoteBox}>{t.fantasy}</div>
            </div>

            <hr style={S.hr} />

            {/* Recommend form */}
            <div style={S.section}>
                <div style={S.sTitle}>{t.formTitle}</div>
                <p
                    style={{
                        color: "#888",
                        fontSize: 13,
                        lineHeight: 1.7,
                        marginTop: 0,
                        marginBottom: 16,
                    }}
                >
                    {t.recIntro}
                </p>
                <form onSubmit={submit} style={S.formWrap}>
                    <input
                        ref={inputRef}
                        style={S.input}
                        placeholder={t.formBook}
                        value={bookTitle}
                        maxLength={100}
                        onChange={(e) => setBookTitle(e.target.value)}
                    />
                    {bookTitle.length > 0 && (
                        <div
                            style={{
                                fontSize: 11,
                                color: "#8f9bbd",
                                textAlign: "right",
                                marginTop: -8,
                                marginBottom: 8,
                            }}
                        >
                            {t.remaining(100 - bookTitle.length)}
                        </div>
                    )}
                    <input
                        style={S.input}
                        placeholder={t.formAuthor}
                        value={author}
                        maxLength={80}
                        onChange={(e) => setAuthor(e.target.value)}
                    />
                    {author.length > 0 && (
                        <div
                            style={{
                                fontSize: 11,
                                color: "#8f9bbd",
                                textAlign: "right",
                                marginTop: -8,
                                marginBottom: 8,
                            }}
                        >
                            {t.remaining(80 - author.length)}
                        </div>
                    )}
                    <button
                        type="submit"
                        style={S.btn}
                        disabled={status === "sending"}
                    >
                        {status === "sending" ? t.formSending : t.formSubmit}
                    </button>
                    {status === "done" && (
                        <div style={{ ...S.feedback, color: "#06d6a0" }}>
                            {t.formDone}
                        </div>
                    )}
                    {status === "error" && (
                        <div style={{ ...S.feedback, color: "#e63946" }}>
                            {t.formError}
                        </div>
                    )}
                </form>
            </div>

            <hr style={S.hr} />

            {/* Community books */}
            <div style={S.section}>
                <div style={S.sTitle}>{t.recTitle}</div>
                {books.length === 0 ? (
                    <div style={{ color: "#8f9bbd", fontSize: 13 }}>
                        {t.recEmpty}
                    </div>
                ) : (
                    books.map((b, i) => (
                        <div key={b.id} style={S.bookCard}>
                            <div style={S.bookInfo}>
                                <span
                                    style={{ ...S.bookTitle, ...rankStyle(i) }}
                                >
                                    {i < 3 && ["🥇", "🥈", "🥉"][i] + " "}
                                    {asPlainText(b.title)}
                                </span>
                                {asPlainText(b.author) && (
                                    <span style={S.bookAuth}>{asPlainText(b.author)}</span>
                                )}
                            </div>
                            <span style={{ ...S.bookBadge, ...rankStyle(i) }}>
                                {t.votes(b.votes)}
                            </span>
                        </div>
                    ))
                )}
            </div>

            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
