import { useLang } from "../../context/LangContext";
import BackHint from "../../components/BackHint";

// ── Data ─────────────────────────────────────────────────────────────────────
// Every skill points to the pages that show it in use. A skill with no proof stays
// in "Familiar" (or carries a note), so the page never claims more than the site shows.

type Lang = "en" | "fr";
type Level = "proficient" | "used" | "familiar";
type Area = "lang" | "web" | "infra" | "ai" | "security" | "tools";

/** Pages that can be cited as proof. Paths are checked against App.tsx by the tests. */
export const PROOFS = {
    nlu:       { path: "/projects/nlu",       en: "Multilingual NLU", fr: "NLU multilingue" },
    cybersec:  { path: "/projects/cybersec",  en: "Cyber audit",      fr: "Audit cyber" },
    portfolio: { path: "/projects/portfolio", en: "This portfolio",   fr: "Ce portfolio" },
    eco:       { path: "/projects/eco-app",   en: "Eco App",          fr: "Éco App" },
    game3d:    { path: "/projects/game-3d",   en: "3D web game",      fr: "Jeu web 3D" },
    dominion:  { path: "/projects/dominion",  en: "Dominion",         fr: "Dominion" },
    suez:      { path: "/experience/suez",    en: "SUEZ internship",  fr: "Stage SUEZ" },
    polytech:  { path: "/education/polytech", en: "Polytech project", fr: "Projet Polytech" },
} as const;

type ProofKey = keyof typeof PROOFS;
/** A proof page, optionally with a more precise label than the page's default one. */
type Proof = ProofKey | { key: ProofKey; en: string; fr: string };

interface Skill {
    name: string;
    /** French name, when it differs from the English one. */
    nameFr?: string;
    level: Level;
    area: Area;
    proof: Proof[];
    /** Shown instead of proof links when no single page fits. */
    note?: Record<Lang, string>;
}

export const SKILLS: Skill[] = [
    // Proficient
    { name: "Python",              level: "proficient", area: "lang",     proof: ["nlu", "cybersec", "portfolio"] },
    { name: "TypeScript",          level: "proficient", area: "lang",     proof: ["portfolio", "eco", "suez"] },
    { name: "C++",                 level: "proficient", area: "lang",     proof: ["dominion"] },
    { name: "Node.js",             level: "proficient", area: "infra",    proof: ["suez"] },
    { name: "Docker",              level: "proficient", area: "infra",    proof: ["portfolio", "eco", "game3d"] },
    { name: "PyTorch",             level: "proficient", area: "ai",       proof: ["nlu"] },
    { name: "LLM integration",     nameFr: "Intégration de LLM", level: "proficient", area: "ai", proof: ["suez"] },
    { name: "Recon & web exploitation (Kali)", nameFr: "Reconnaissance et exploitation web (Kali)", level: "proficient", area: "security", proof: ["cybersec"] },
    { name: "Git",                 level: "proficient", area: "tools",    proof: [], note: { en: "Every project on this site", fr: "Tous les projets de ce site" } },

    // Used in a project
    { name: "Go",                  level: "used", area: "lang",  proof: ["eco", "game3d"] },
    { name: "C · CUDA",            level: "used", area: "lang",  proof: [{ key: "polytech", en: "Polytech HPC project", fr: "Projet HPC Polytech" }] },
    { name: "Java",                level: "used", area: "lang",  proof: ["polytech"] },
    { name: "SQL",                 level: "used", area: "lang",  proof: ["portfolio", "eco", "game3d"] },
    { name: "React",               level: "used", area: "web",   proof: ["portfolio", "game3d"] },
    { name: "Angular",             level: "used", area: "web",   proof: ["suez"] },
    { name: "SolidJS",             level: "used", area: "web",   proof: ["eco"] },
    { name: "Three.js · WebGL",    level: "used", area: "web",   proof: ["portfolio", "game3d"] },
    { name: "OpenGL",              level: "used", area: "web",      proof: ["dominion"] },
    { name: "PostgreSQL",          level: "used", area: "infra", proof: ["portfolio", "eco", "game3d"] },
    { name: "MongoDB",             level: "used", area: "infra", proof: ["suez"] },
    { name: "nginx",               level: "used", area: "infra", proof: ["portfolio", "eco"] },
    { name: "NLP · Transformers",  level: "used", area: "ai",    proof: ["nlu"] },
    { name: "scikit-learn",        level: "used", area: "ai",    proof: [{ key: "polytech", en: "Polytech ML project", fr: "Projet ML Polytech" }] },
    { name: "Penetration testing", nameFr: "Tests d'intrusion", level: "used", area: "security", proof: ["cybersec"] },
    { name: "Power BI",            level: "used", area: "tools", proof: ["suez"] },
    { name: "Vitest",              level: "used", area: "tools", proof: ["portfolio"] },

    // Familiar
    { name: "Rust",                 level: "familiar", area: "lang",     proof: [] },
    { name: "Next.js",              level: "familiar", area: "web",      proof: ["game3d"] },
    { name: "FastAPI",              level: "familiar", area: "infra",    proof: ["portfolio"] },
    { name: "WebSocket · Protobuf", level: "familiar", area: "infra",    proof: ["game3d"] },
    { name: "Kubernetes",           level: "familiar", area: "infra",    proof: [] },
    { name: "Terraform",            level: "familiar", area: "infra",    proof: [] },
    { name: "Spark",                level: "familiar", area: "ai",       proof: [] },
    { name: "MITRE ATT&CK",         level: "familiar", area: "security", proof: [] },
];

const LEVELS: { key: Level; color: string; dots: number; en: [string, string]; fr: [string, string] }[] = [
    { key: "proficient", color: "#06d6a0", dots: 3,
      en: ["Proficient", "Tools I'm comfortable using on the job."],
      fr: ["Maîtrise", "Des outils que je suis à l'aise d'utiliser au quotidien."] },
    { key: "used", color: "#6b8cff", dots: 2,
      en: ["Used in a project", "I've built something real with these."],
      fr: ["Utilisé en projet", "J'ai construit quelque chose de concret avec."] },
    { key: "familiar", color: "#8f9bbd", dots: 1,
      en: ["Familiar", "Coursework, side experiments or a small part of a project."],
      fr: ["Notions", "Cours, expérimentations ou petite partie d'un projet."] },
];

const AREAS: Record<Area, { color: string; en: string; fr: string }> = {
    lang:     { color: "#ffd166", en: "Language",      fr: "Langage" },
    web:      { color: "#06d6a0", en: "Front / graphics", fr: "Front / graphisme" },
    infra:    { color: "#3a86ff", en: "Backend / ops", fr: "Backend / ops" },
    ai:       { color: "#a855f7", en: "AI / data",     fr: "IA / données" },
    security: { color: "#e63946", en: "Security",      fr: "Sécurité" },
    tools:    { color: "#8f9bbd", en: "Tooling",       fr: "Outillage" },
};

const LANGUAGES = [
    { fi: "fr", name: "Français",  en: "Native",                     fr: "Natif"                      },
    { fi: "gb", name: "English",   en: "Bilingual · TOEIC 980 / 990 · used daily at work", fr: "Bilingue · TOEIC 980 / 990 · pratiqué au quotidien au travail" },
    { fi: "jp", name: "日本語",    en: "A2",                  fr: "A2"                 },
    { fi: "de", name: "Deutsch",   en: "A2",                  fr: "A2"                 },
];

function proofLink(p: Proof, lang: Lang): { path: string; label: string } {
    if (typeof p === "string") return { path: PROOFS[p].path, label: PROOFS[p][lang] };
    return { path: PROOFS[p.key].path, label: p[lang] };
}

// ── Styles ────────────────────────────────────────────────────────────────────

const S = {
    page: {
        background: "#0d0d1a", color: "#ddd", minHeight: "100vh",
        padding: "48px 40px", fontFamily: "sans-serif", boxSizing: "border-box" as const,
    },
    h1: { color: "#4361ee", marginTop: 0, marginBottom: 8, fontSize: 30 },
    accent: { width: 48, height: 3, background: "#4361ee", borderRadius: 2, marginBottom: 16, opacity: 0.7 },
    intro: { color: "#8f9bbd", fontSize: 14, lineHeight: 1.6, marginTop: 0, marginBottom: 36, maxWidth: 640 },
    level: { marginBottom: 36 },
    levelHead: (color: string): React.CSSProperties => ({
        display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap",
        borderBottom: `1px solid ${color}40`, paddingBottom: 8, marginBottom: 4,
    }),
    levelTitle: (color: string): React.CSSProperties => ({
        color, fontSize: 13, fontWeight: 700, letterSpacing: 2,
        textTransform: "uppercase", margin: 0,
    }),
    dots: (color: string): React.CSSProperties => ({ color, fontSize: 11, letterSpacing: 2 }),
    levelDesc: { color: "#8f9bbd", fontSize: 12, margin: 0 },
    list: { listStyle: "none", margin: 0, padding: 0 },
    row: {
        display: "flex", flexWrap: "wrap" as const, alignItems: "center",
        gap: "6px 16px", padding: "10px 0",
        borderBottom: "1px solid rgba(255,255,255,0.05)",
    },
    nameCell: { display: "flex", alignItems: "center", flexWrap: "wrap" as const, gap: "2px 10px", flex: "0 0 270px", maxWidth: "100%" },
    areaDot: (color: string): React.CSSProperties => ({
        width: 8, height: 8, borderRadius: "50%", background: color, flexShrink: 0,
    }),
    name: { color: "#eee", fontWeight: 600, fontSize: 14 },
    area: { color: "#6f7a99", fontSize: 11 },
    proofs: { display: "flex", flexWrap: "wrap" as const, gap: 6, flex: "1 1 240px" },
    note: { color: "#6f7a99", fontSize: 12, fontStyle: "italic" as const },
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
    langName: { color: "#eee", fontWeight: 600, fontSize: 14, marginBottom: 2 },
    langLevel: { color: "#8f9bbd", fontSize: 12 },
    hr: { border: "none", borderTop: "1px solid rgba(255,255,255,0.06)", margin: "28px 0" },
    hint: { color: "#8f9bbd", fontSize: 13 },
};

// Hover and focus states can't be inline styles.
const PROOF_CSS = `
.skill-proof {
    display: inline-block; font-size: 12px; text-decoration: none;
    padding: 3px 10px; border-radius: 4px;
    color: var(--c); background: color-mix(in srgb, var(--c) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--c) 30%, transparent);
    transition: background 0.15s, border-color 0.15s;
}
.skill-proof:hover, .skill-proof:focus-visible {
    background: color-mix(in srgb, var(--c) 22%, transparent);
    border-color: var(--c);
    outline: none;
}
`;

// ── Component ─────────────────────────────────────────────────────────────────

export default function Skills() {
    const { lang: rawLang } = useLang();
    const lang: Lang = (rawLang as string) === "fr" ? "fr" : "en";
    const isEn = lang === "en";

    return (
        <div className="content-page" style={S.page}>
            <style>{PROOF_CSS}</style>
            <h1 style={S.h1}>{isEn ? "Skills" : "Compétences"}</h1>
            <div style={S.accent} />
            <p style={S.intro}>
                {isEn
                    ? "Grouped by how well I know them. Each skill links to the project or experience where I used it."
                    : "Classées selon mon niveau. Chaque compétence renvoie au projet ou à l'expérience où je l'ai utilisée."}
            </p>

            {LEVELS.map(level => {
                const [title, desc] = level[lang];
                const skills = SKILLS.filter(s => s.level === level.key);
                return (
                    <section key={level.key} style={S.level}>
                        <div style={S.levelHead(level.color)}>
                            <h2 style={S.levelTitle(level.color)}>{title}</h2>
                            <span style={S.dots(level.color)} aria-hidden="true">
                                {"●".repeat(level.dots) + "○".repeat(3 - level.dots)}
                            </span>
                            <p style={S.levelDesc}>{desc}</p>
                        </div>
                        <ul style={S.list}>
                            {skills.map(skill => {
                                const area = AREAS[skill.area];
                                return (
                                    <li key={skill.name} style={S.row}>
                                        <div style={S.nameCell}>
                                            <span style={S.areaDot(area.color)} aria-hidden="true" />
                                            <span style={S.name}>{lang === "fr" && skill.nameFr ? skill.nameFr : skill.name}</span>
                                            <span style={S.area}>{area[lang]}</span>
                                        </div>
                                        {/* data-kb-skip: proof links are navigation; the AI guide reads the
                                            linked pages themselves, and repeating "SUEZ" here would pull
                                            this page into questions about the internship. */}
                                        <div style={S.proofs} data-kb-skip="">
                                            {skill.proof.map(p => {
                                                const { path, label } = proofLink(p, lang);
                                                return (
                                                    <a
                                                        key={path + label}
                                                        className="skill-proof"
                                                        href={path}
                                                        style={{ "--c": level.color } as React.CSSProperties}
                                                    >
                                                        {label}
                                                    </a>
                                                );
                                            })}
                                            {skill.note && <span style={S.note}>{skill.note[lang]}</span>}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                );
            })}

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
            <BackHint style={S.hint}>{isEn ? "← Close this panel to return to the portfolio." : "← Fermez ce panneau pour revenir au portfolio."}</BackHint>
        </div>
    );
}
