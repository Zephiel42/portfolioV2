import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        role: "Engineer · Developer",
        school: "Polytech Paris-Saclay",
        graduation: "Graduated 2026",
        p1: "I'm an engineer who graduated from Polytech Paris-Saclay in 2026, and I build systems end to end: interactive frontends, containerised infrastructure, machine learning pipelines and security auditing. What drives me is understanding how things actually work, whether it's a network protocol, a rendering engine or a data pipeline.",
        p2: "I work across the stack and across domains because the boundaries between them interest me more than any single layer. Security, systems, web, AI: I'd rather have a working mental model of each than deep expertise in one and blind spots everywhere else.",
        p3: "I'm looking for technically demanding environments where versatility is an asset and where there's room to go deep when it matters.",
        interests: "Interests",
        interestList: [
            "Systems & security",
            "AI / machine learning",
            "3D & rendering",
            "Distributed systems",
        ],
        languages: "Languages",
        langList: [
            { fi: "fr", label: "French", level: "Native" },
            { fi: "gb", label: "English", level: "Bilingual · TOEIC 980 / 990 · used daily at work" },
            { fi: "jp", label: "Japanese", level: "A2" },
            { fi: "de", label: "German", level: "A2" },
        ],
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        role: "Ingénieur · Développeur",
        school: "Polytech Paris-Saclay",
        graduation: "Diplômé en 2026",
        p1: "Ingénieur diplômé de Polytech Paris-Saclay en 2026, je construis des systèmes de bout en bout : frontends interactifs, infrastructure conteneurisée, pipelines de machine learning et audit de sécurité. Ce qui m'anime, c'est de comprendre comment les choses fonctionnent réellement, qu'il s'agisse d'un protocole réseau, d'un moteur de rendu ou d'un pipeline de données.",
        p2: "Je travaille sur toute la pile et sur plusieurs domaines, parce que les frontières entre eux m'intéressent davantage qu'une couche prise isolément. Sécurité, systèmes, web, IA : je préfère avoir un modèle mental opérationnel de chacun plutôt qu'une expertise pointue dans un seul et des angles morts partout ailleurs.",
        p3: "Je recherche des environnements techniquement exigeants, où la polyvalence est un atout et où l'on peut aller en profondeur quand c'est nécessaire.",
        interests: "Centres d'intérêt",
        interestList: [
            "Systèmes et sécurité",
            "IA / Machine learning",
            "3D et rendu",
            "Systèmes distribués",
        ],
        languages: "Langues",
        langList: [
            { fi: "fr", label: "Français", level: "Natif" },
            { fi: "gb", label: "Anglais", level: "Bilingue · TOEIC 980 / 990 · pratiqué au quotidien au travail" },
            { fi: "jp", label: "Japonais", level: "A2" },
            { fi: "de", label: "Allemand", level: "A2" },
        ],
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page: {
        background: "#0d0d1a",
        color: "#ddd",
        minHeight: "100vh",
        padding: "40px 36px",
        fontFamily: "sans-serif",
        boxSizing: "border-box" as const,
    },
    header: {
        display: "flex",
        alignItems: "center",
        gap: 24,
        marginBottom: 32,
    },
    photo: {
        width: 88,
        height: 88,
        borderRadius: 12,
        objectFit: "cover" as const,
        border: "2px solid rgba(255,165,0,0.3)",
        flexShrink: 0,
    },
    nameCol: { display: "flex", flexDirection: "column" as const, gap: 4 },
    name: {
        color: "#ffffff",
        fontSize: 24,
        fontWeight: 700,
        margin: 0,
        lineHeight: 1.2,
    },
    role: {
        color: "#ff9f1c",
        fontSize: 13,
        fontWeight: 600,
        letterSpacing: 0.5,
    },
    school: { color: "#8f9bbd", fontSize: 12 },
    p: {
        color: "#aaa",
        lineHeight: 1.85,
        marginBottom: 14,
        marginTop: 0,
    },
    h2: {
        color: "#ff9f1c",
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: 2,
        textTransform: "uppercase" as const,
        marginBottom: 12,
        marginTop: 0,
    },
    hr: {
        border: "none",
        borderTop: "1px solid rgba(255,255,255,0.07)",
        margin: "24px 0",
    },
    tag: {
        display: "inline-block",
        background: "rgba(255,159,28,0.1)",
        color: "#ffb84d",
        border: "1px solid rgba(255,159,28,0.3)",
        borderRadius: 4,
        padding: "3px 10px",
        fontSize: 12,
        marginRight: 6,
        marginBottom: 6,
    },
    langRow: {
        display: "flex",
        alignItems: "baseline",
        gap: 10,
        marginBottom: 8,
    },
    flag: { fontSize: 16 },
    langName: { color: "#ddd", fontSize: 13, fontWeight: 600, minWidth: 80 },
    langLvl: { color: "#8f9bbd", fontSize: 12 },
    hint: { color: "#8f9bbd", fontSize: 12 },
};

export default function About() {
    const { lang } = useLang();
    const t = T[lang as keyof typeof T] ?? T.en;
    return (
        <div className="content-page" style={S.page}>
            <div style={S.header}>
                <img
                    src="/profil/profilPick.jpg"
                    alt="Matys Grangaud"
                    style={S.photo}
                />
                <div style={S.nameCol}>
                    <h1 style={S.name}>Matys Grangaud</h1>
                    <div style={S.role}>{t.role}</div>
                    <div style={S.school}>
                        {t.school} · {t.graduation}
                    </div>
                </div>
            </div>

            <p style={S.p}>{t.p1}</p>
            <p style={S.p}>{t.p2}</p>
            <p style={S.p}>{t.p3}</p>

            <hr style={S.hr} />

            <h2 style={S.h2}>{t.interests}</h2>
            <TagList tags={t.interestList} tagStyle={S.tag} style={{ marginBottom: 8 }} />

            <hr style={S.hr} />

            <h2 style={S.h2}>{t.languages}</h2>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {t.langList.map((l) => (
                    <li key={l.label} className="stack-sm" style={S.langRow}>
                        <span className={`fi fi-${l.fi}`} style={{ fontSize: 16, borderRadius: 2 }} />
                        <span style={S.langName}>{l.label}</span>
                        <span style={S.langLvl}>{l.level}</span>
                    </li>
                ))}
            </ul>

            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
