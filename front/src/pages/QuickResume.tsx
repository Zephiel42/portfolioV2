import { useLang } from "../context/LangContext";
import { CONTACT_LINKS } from "../config/links";
import TagList from "../components/TagList";

const A = "#4488ff";

const S = {
    page: {
        background: "#0d0d1a",
        color: "#ddd",
        minHeight: "100vh",
        padding: "32px 36px",
        fontFamily: "sans-serif",
        boxSizing: "border-box" as const,
    },
    header: {
        marginBottom: 24,
        display: "flex",
        gap: 20,
        alignItems: "flex-start",
    },
    photo: {
        width: 80,
        height: 80,
        borderRadius: 8,
        objectFit: "cover" as const,
        flexShrink: 0,
        border: "2px solid rgba(68,136,255,0.3)",
    },
    headerInfo: { flex: 1 },
    name: {
        color: "#fff",
        fontSize: 26,
        fontWeight: 700,
        margin: 0,
        lineHeight: 1.2,
    },
    role: {
        color: A,
        fontSize: 13,
        fontWeight: 600,
        letterSpacing: 1,
        textTransform: "uppercase" as const,
        marginTop: 4,
    },
    contacts: {
        display: "flex",
        gap: 20,
        marginTop: 10,
        flexWrap: "wrap" as const,
    },
    contact: { color: "#888", fontSize: 12, textDecoration: "none" },
    hr: {
        border: "none",
        borderTop: "1px solid rgba(255,255,255,0.07)",
        margin: "18px 0",
    },
    h2: {
        color: A,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: 2,
        textTransform: "uppercase" as const,
        margin: "0 0 10px 0",
    },
    row: {
        display: "flex",
        gap: 12,
        marginBottom: 10,
        alignItems: "baseline" as const,
    },
    date: { color: "#555", fontSize: 11, minWidth: 100, flexShrink: 0 },
    place: { color: "#fff", fontSize: 13, fontWeight: 600 },
    desc: { color: "#888", fontSize: 12, marginTop: 2, lineHeight: 1.5 },
    tag: {
        display: "inline-block",
        background: "rgba(68,136,255,0.1)",
        color: "#6aafff",
        border: "1px solid rgba(68,136,255,0.25)",
        borderRadius: 4,
        padding: "2px 8px",
        fontSize: 11,
        marginRight: 5,
        marginBottom: 5,
    },
    tagGroup: { marginBottom: 10 },
    tagLabel: { color: "#555", fontSize: 11, marginBottom: 4 },
    projRow: {
        display: "flex",
        gap: 8,
        marginBottom: 6,
        alignItems: "baseline" as const,
    },
    projName: {
        color: "#ddd",
        fontSize: 13,
        fontWeight: 600,
        minWidth: 130,
        flexShrink: 0,
    },
    projDesc: { color: "#666", fontSize: 12 },
    langRow: {
        display: "flex",
        gap: 8,
        marginBottom: 5,
        alignItems: "center" as const,
    },
    langName: { color: "#ddd", fontSize: 12, fontWeight: 600, minWidth: 90 },
    langLvl: { color: "#555", fontSize: 11 },
    hint: { color: "#444", fontSize: 11, marginTop: 24 },
};

const T = {
    en: {
        role: "Engineer · Software & Infrastructure, Security & AI",
        school: "Polytech Paris-Saclay · Engineering degree · 2026",
        toeic: "TOEIC 980 / 990",
        expTitle: "Experience",
        exp: [
            {
                date: "May – Nov 2026",
                place: "SUEZ Consulting — Nanterre",
                desc: "6-month end-of-studies internship. Internal tools for the International Division: evolved a bid-tracking app used by ~60 people, built its project-tracking successor (Angular, Node.js, MongoDB), Power BI dashboards and LLM integration.",
            },
            {
                date: "May – Sep 2025",
                place: "VISC — Norrköping, Sweden",
                desc: "4-month internship. Backend development for a research project combining real-time AI and interactive data visualisation. API integration, data structuring, frontend.",
            },
            {
                date: "2023",
                place: "Pyralis — Fire Safety",
                desc: "1-month internship. Non-compliance identification against standards, technical plan correction with AutoCAD.",
            },
        ],
        eduTitle: "Education",
        edu: [
            {
                date: "2021 – 2026",
                place: "Polytech Paris-Saclay",
                desc: "Engineering degree — Computer Science & Mathematical Engineering (+ AI & Security specialisation)",
            },
        ],
        skillsTitle: "Skills",
        skills: [
            {
                label: "Languages",
                tags: ["Python", "TypeScript", "Go", "C / C++", "SQL", "Java"],
            },
            {
                label: "Web / Infra",
                tags: [
                    "React",
                    "Angular",
                    "FastAPI",
                    "Node.js",
                    "Three.js",
                    "Docker",
                    "Kubernetes",
                    "Nginx",
                    "PostgreSQL",
                    "MongoDB",
                    "Power BI",
                ],
            },
            {
                label: "AI / ML",
                tags: [
                    "PyTorch",
                    "scikit-learn",
                    "XLM-RoBERTa",
                    "NLP",
                    "Zero-shot",
                    "FastText",
                ],
            },
            {
                label: "Security",
                tags: [
                    "Nmap",
                    "ffuf",
                    "SSTI / RCE",
                    "CTF",
                    "Kali Linux",
                    "GPG",
                    "MITRE ATT&CK",
                ],
            },
        ],
        projTitle: "Projects",
        proj: [
            {
                name: "Multilingual NLU",
                desc: "Zero-shot intent detection & slot filling — English → French, no French training data. GRU / Transformer / XLM-RoBERTa.",
            },
            {
                name: "Cyber Audit",
                desc: "Full pentest on HackTheBox (SSTI → credential dump → pickle RCE → root via GPG brute-force).",
            },
            {
                name: "3D Portfolio",
                desc: "Interactive Three.js portfolio with mini-game, i18n, containerised backend (FastAPI + PostgreSQL + Nginx).",
            },
            {
                name: "3D Space Game",
                desc: "Real-time multiplayer game — Three.js / WebGL, Go backend, WebSockets + Protobuf, Docker Compose.",
            },
            {
                name: "Dominion (C++)",
                desc: "Full recreation of the card game with OpenGL UI built from scratch, MiniAudio, custom components.",
            },
            {
                name: "Eco App",
                desc: "Ecological impact tracking application.",
            },
        ],
        langTitle: "Languages",
        langs: [
            { fi: "fr", name: "French", level: "Native" },
            { fi: "gb", name: "English", level: "Bilingual · TOEIC 980" },
            { fi: "jp", name: "Japanese", level: "A2" },
            { fi: "de", name: "German", level: "A2" },
        ],
        hint: "← Close panel to return to the 3D scene.",
    },
    fr: {
        role: "Ingénieur · Développement & Infrastructure, Sécurité & IA",
        school: "Polytech Paris-Saclay · Diplôme d'ingénieur · 2026",
        toeic: "TOEIC 980 / 990",
        expTitle: "Expériences",
        exp: [
            {
                date: "Mai – Nov 2026",
                place: "SUEZ Consulting — Nanterre",
                desc: "Stage de fin d'études de 6 mois. Outils internes de la Direction Internationale : évolution d'une application de suivi des appels d'offres (~60 utilisateurs), construction de son successeur pour le suivi de projets (Angular, Node.js, MongoDB), tableaux de bord Power BI et intégration de LLM.",
            },
            {
                date: "Mai – Sep 2025",
                place: "VISC — Norrköping, Suède",
                desc: "Stage de 4 mois. Développement backend pour un projet de recherche couplant IA temps réel et visualisation interactive de données. Intégration API, structuration de données, frontend.",
            },
            {
                date: "2023",
                place: "Pyralis — Sécurité incendie",
                desc: "Stage d'un mois. Identification de non-conformités aux normes, correction de plans techniques avec AutoCAD.",
            },
        ],
        eduTitle: "Formation",
        edu: [
            {
                date: "2021 – 2026",
                place: "Polytech Paris-Saclay",
                desc: "Diplôme d'ingénieur — Informatique et Ingénierie Mathématique (+ spécialisation IA & Sécurité)",
            },
        ],
        skillsTitle: "Compétences",
        skills: [
            {
                label: "Langages",
                tags: ["Python", "TypeScript", "Go", "C / C++", "SQL", "Java"],
            },
            {
                label: "Web / Infra",
                tags: [
                    "React",
                    "Angular",
                    "FastAPI",
                    "Node.js",
                    "Three.js",
                    "Docker",
                    "Kubernetes",
                    "Nginx",
                    "PostgreSQL",
                    "MongoDB",
                    "Power BI",
                ],
            },
            {
                label: "IA / ML",
                tags: [
                    "PyTorch",
                    "scikit-learn",
                    "XLM-RoBERTa",
                    "NLP",
                    "Zero-shot",
                    "FastText",
                ],
            },
            {
                label: "Sécurité",
                tags: [
                    "Nmap",
                    "ffuf",
                    "SSTI / RCE",
                    "CTF",
                    "Kali Linux",
                    "GPG",
                    "MITRE ATT&CK",
                ],
            },
        ],
        projTitle: "Projets",
        proj: [
            {
                name: "NLU multilingue",
                desc: "Détection d'intention & remplissage de slots en zero-shot (anglais → français sans données FR). GRU / Transformer / XLM-RoBERTa.",
            },
            {
                name: "Audit Cyber",
                desc: "Pentest complet sur HackTheBox (SSTI → dump credentials → RCE pickle → root via brute-force GPG).",
            },
            {
                name: "Portfolio 3D",
                desc: "Portfolio interactif Three.js avec mini-jeu, i18n, backend conteneurisé (FastAPI + PostgreSQL + Nginx).",
            },
            {
                name: "Jeu spatial 3D",
                desc: "Jeu multijoueur temps réel — Three.js / WebGL, backend Go, WebSockets + Protobuf, Docker Compose.",
            },
            {
                name: "Dominion (C++)",
                desc: "Recréation complète du jeu de cartes avec UI OpenGL from scratch, MiniAudio, composants sur mesure.",
            },
            {
                name: "Éco App",
                desc: "Application de suivi d'impact écologique.",
            },
        ],
        langTitle: "Langues",
        langs: [
            { fi: "fr", name: "Français", level: "Natif" },
            { fi: "gb", name: "Anglais", level: "Bilingue · TOEIC 980" },
            { fi: "jp", name: "Japonais", level: "A2" },
            { fi: "de", name: "Allemand", level: "A2" },
        ],
        hint: "← Fermer le panneau pour revenir à la scène 3D.",
    },
};

export default function QuickResume() {
    const { lang } = useLang();
    const t = T[lang as keyof typeof T] ?? T.en;

    return (
        <div className="content-page" style={S.page}>
            {/* Header */}
            <div style={S.header}>
                <img
                    src="/profil/profilPick.jpg"
                    alt="Matys Grangaud"
                    style={S.photo}
                />
                <div style={S.headerInfo}>
                    <h1 style={S.name}>Matys Grangaud</h1>
                    <div style={S.role}>{t.role}</div>
                    <div style={S.contacts}>
                        {CONTACT_LINKS.map((c) => (
                            <a
                                key={c.href}
                                href={c.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={S.contact}
                            >
                                {c.label}
                            </a>
                        ))}
                    </div>
                </div>
            </div>

            <hr style={S.hr} />

            {/* Experience */}
            <h2 style={S.h2}>{t.expTitle}</h2>
            {t.exp.map((e) => (
                <div key={e.place} style={{ marginBottom: 12 }}>
                    <div className="stack-sm" style={S.row}>
                        <span style={S.date}>{e.date}</span>
                        <span style={S.place}>{e.place}</span>
                    </div>
                    <div className="resume-indent" style={{ ...S.desc, paddingLeft: 112 }}>{e.desc}</div>
                </div>
            ))}

            <hr style={S.hr} />

            {/* Education */}
            <h2 style={S.h2}>{t.eduTitle}</h2>
            {t.edu.map((e) => (
                <div key={e.place} style={{ marginBottom: 8 }}>
                    <div className="stack-sm" style={S.row}>
                        <span style={S.date}>{e.date}</span>
                        <span style={S.place}>{e.place}</span>
                    </div>
                    <div className="resume-indent" style={{ ...S.desc, paddingLeft: 112 }}>{e.desc}</div>
                </div>
            ))}

            <hr style={S.hr} />

            {/* Skills */}
            <h2 style={S.h2}>{t.skillsTitle}</h2>
            {t.skills.map((g) => (
                <div key={g.label} style={S.tagGroup}>
                    <div style={S.tagLabel}>{g.label}</div>
                    <TagList tags={g.tags} tagStyle={S.tag} />
                </div>
            ))}

            <hr style={S.hr} />

            {/* Projects */}
            <h2 style={S.h2}>{t.projTitle}</h2>
            {t.proj.map((p) => (
                <div key={p.name} className="stack-sm" style={S.projRow}>
                    <span style={S.projName}>{p.name}</span>
                    <span style={S.projDesc}>{p.desc}</span>
                </div>
            ))}

            <hr style={S.hr} />

            {/* Languages */}
            <h2 style={S.h2}>{t.langTitle}</h2>
            <ul
                style={{
                    display: "flex",
                    gap: 24,
                    flexWrap: "wrap",
                    listStyle: "none",
                    margin: 0,
                    padding: 0,
                }}
            >
                {t.langs.map((l) => (
                    <li key={l.name} className="stack-sm" style={S.langRow}>
                        <span
                            className={`fi fi-${l.fi}`}
                            style={{ fontSize: 13, borderRadius: 2 }}
                        />
                        <span style={S.langName}>{l.name}</span>
                        <span style={S.langLvl}>{l.level}</span>
                    </li>
                ))}
            </ul>

            <p style={S.hint}>{t.hint}</p>
        </div>
    );
}
