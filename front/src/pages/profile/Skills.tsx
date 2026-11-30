import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";

// ── Data ─────────────────────────────────────────────────────────────────────

const SKILL_CARDS = [
    {
        key: "lang",
        color: "#4361ee",
        en: { title: "Programming languages" },
        fr: { title: "Langages de programmation" },
        skills: ["Python", "C", "C++", "JavaScript", "Java", "Rust", "SQL"],
    },
    {
        key: "web",
        color: "#06d6a0",
        en: { title: "Web & frontend" },
        fr: { title: "Web et frontend" },
        skills: ["React", "Angular", "TypeScript", "Three.js", "HTML", "CSS"],
    },
    {
        key: "infra",
        color: "#3a86ff",
        en: { title: "Backend & infrastructure" },
        fr: { title: "Backend et infrastructure" },
        skills: ["FastAPI", "Node.js", "PostgreSQL", "MongoDB", "Docker", "Kubernetes", "nginx"],
    },
    {
        key: "ai",
        color: "#a855f7",
        en: { title: "AI & machine learning" },
        fr: { title: "IA et machine learning" },
        skills: ["PyTorch", "XLM-RoBERTa", "FastText", "Transformers", "GRU", "NLU", "Spark"],
    },
    {
        key: "security",
        color: "#e63946",
        en: { title: "Security" },
        fr: { title: "Sécurité" },
        skills: ["Penetration testing", "MITRE ATT&CK", "Nmap", "ffuf", "SSTI / RCE", "Kali Linux"],
    },
    {
        key: "tools",
        color: "#ffd166",
        en: { title: "Tools & office software" },
        fr: { title: "Outils et bureautique" },
        skills: ["Git", "VS Code", "Power BI", "Word", "Excel", "PowerPoint", "Teams"],
    },
];

const LANGUAGES = [
    { fi: "fr", name: "Français",  en: "Native",                     fr: "Natif"                      },
    { fi: "gb", name: "English",   en: "Bilingual · TOEIC 980 / 990 · used daily at work", fr: "Bilingue · TOEIC 980 / 990 · pratiqué au quotidien au travail" },
    { fi: "jp", name: "日本語",    en: "A2",                  fr: "A2"                 },
    { fi: "de", name: "Deutsch",   en: "A2",                  fr: "A2"                 },
];

// ── Styles ────────────────────────────────────────────────────────────────────

const S = {
    page: {
        background: "#0d0d1a", color: "#ddd", minHeight: "100vh",
        padding: "48px 40px", fontFamily: "sans-serif", boxSizing: "border-box" as const,
    },
    h1: { color: "#4361ee", marginTop: 0, marginBottom: 8, fontSize: 30 },
    accent: { width: 48, height: 3, background: "#4361ee", borderRadius: 2, marginBottom: 40, opacity: 0.7 },
    grid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(min(260px, 100%), 1fr))",
        gap: 20,
        marginBottom: 36,
    },
    card: (color: string): React.CSSProperties => ({
        background: "rgba(255,255,255,0.03)",
        border: `1px solid ${color}33`,
        borderRadius: 10,
        padding: "20px 22px",
        borderTop: `3px solid ${color}`,
    }),
    cardTitle: (color: string): React.CSSProperties => ({
        color, fontSize: 13, fontWeight: 700,
        letterSpacing: 2, textTransform: "uppercase",
        marginTop: 0, marginBottom: 14,
    }),
    tags: { display: "flex", flexWrap: "wrap" as const, gap: 7 },
    tag: (color: string): React.CSSProperties => ({
        background: `${color}18`,
        color: `${color}cc`,
        border: `1px solid ${color}40`,
        borderRadius: 4, padding: "3px 10px",
        fontSize: 12,
    }),
    sectionTitle: {
        color: "#888", fontSize: 13, fontWeight: 700,
        letterSpacing: 2, textTransform: "uppercase" as const,
        marginBottom: 16, marginTop: 0,
    },
    langGrid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(min(200px, 100%), 1fr))",
        gap: 12,
        marginBottom: 36,
    },
    langCard: {
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.07)",
        borderRadius: 8, padding: "14px 18px",
        display: "flex", alignItems: "center", gap: 14,
    },
    langFlag: { fontSize: 26, lineHeight: 1 },
    langName: { color: "#eee", fontWeight: 600, fontSize: 14, marginBottom: 2 },
    langLevel: { color: "#8f9bbd", fontSize: 12 },
    hr: { border: "none", borderTop: "1px solid rgba(255,255,255,0.06)", margin: "28px 0" },
    hint: { color: "#8f9bbd", fontSize: 13 },
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function Skills() {
    const { lang } = useLang();
    const isEn = (lang as string) !== "fr";

    return (
        <div className="content-page" style={S.page}>
            <h1 style={S.h1}>{isEn ? "Skills" : "Compétences"}</h1>
            <div style={S.accent} />

            <div style={S.grid}>
                {SKILL_CARDS.map(card => (
                    <div key={card.key} style={S.card(card.color)}>
                        <h2 style={S.cardTitle(card.color)}>
                            {isEn ? card.en.title : card.fr.title}
                        </h2>
                        <TagList tags={card.skills} tagStyle={S.tag(card.color)} style={S.tags} />
                    </div>
                ))}
            </div>

            <h2 style={S.sectionTitle}>{isEn ? "Languages" : "Langues"}</h2>
            <ul style={{ ...S.langGrid, listStyle: "none", margin: 0, padding: 0 }}>
                {LANGUAGES.map(l => (
                    <li key={l.name} style={S.langCard}>
                        <span className={`fi fi-${l.fi}`} style={{ fontSize: 20, borderRadius: 2 }} />
                        <div>
                            <div style={S.langName}>{l.name}</div>
                            <div style={S.langLevel}>{isEn ? l.en : l.fr}</div>
                        </div>
                    </li>
                ))}
            </ul>

            <hr style={S.hr} />
            <p style={S.hint}>{isEn ? "← Close this panel to return to the portfolio." : "← Fermez ce panneau pour revenir au portfolio."}</p>
        </div>
    );
}
