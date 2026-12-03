import { useLang } from "../context/LangContext";
import { CONTACT_LINKS } from "../config/links";
import TagList from "../components/TagList";
import BackHint from "../components/BackHint";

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
    date: { color: "#8f9bbd", fontSize: 11, minWidth: 100, flexShrink: 0 },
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
    tagLabel: { color: "#8f9bbd", fontSize: 11, marginBottom: 4 },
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
    projDesc: { color: "#8f9bbd", fontSize: 12 },
    langRow: {
        display: "flex",
        gap: 8,
        marginBottom: 5,
        alignItems: "center" as const,
    },
    langName: { color: "#ddd", fontSize: 12, fontWeight: 600, minWidth: 90 },
    langLvl: { color: "#8f9bbd", fontSize: 11 },
    hint: { color: "#8f9bbd", fontSize: 11, marginTop: 24 },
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
                desc: "6-month end-of-studies internship, International Division, in a team working in English. Extended a bid-tracking app used daily by about 60 people, then built its successor, an end-to-end project-tracking platform (Angular, Node.js, MongoDB). Also integrated an LLM through a first chat window that queries the database, delivered two Power BI dashboards and gave presentations on Copilot and generative AI.",
            },
            {
                date: "May – Sep 2025",
                place: "VISC — Norrköping, Sweden",
                desc: "4-month internship on a research project combining AI and interactive visualisation of complex data: backend development, real-time AI deployment, API integration, data structuring, new data-exploration interfaces and frontend development.",
            },
            {
                date: "2023",
                place: "Pyralis — Fire safety",
                desc: "1-month internship. Identified non-compliance with current standards and corrected the technical plans in AutoCAD.",
            },
        ],
        eduTitle: "Education",
        edu: [
            {
                date: "2021 – 2026",
                place: "Polytech Paris-Saclay",
                desc: "Engineering degree in Computer Science & Mathematical Engineering, with a dual 5th-year specialisation: High Performance & Security, and Data Science & AI.",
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
                    "nginx",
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
                desc: "Zero-shot intent detection and slot filling: trained on English, evaluated on French with no French training data. Three models compared (BiGRU, Transformer, XLM-RoBERTa); best slot F1 of 0.88.",
            },
            {
                name: "Cyber audit",
                desc: "Full penetration test of a HackTheBox machine in a team of three: SSTI → credential extraction → pickle RCE → root by brute-forcing a GPG key to decrypt backups. Four remediation recommendations.",
            },
            {
                name: "3D game",
                desc: "Real-time multiplayer space game inspired by .io games, team of three: Next.js + Three.js frontend, Go (Gin) backend, WebSockets + Protobuf, PostgreSQL, Docker Compose.",
            },
            {
                name: "Eco App",
                desc: "Gamified carbon-footprint reduction platform, team of six: a virtual house that evolves with real ecological actions, mini-games and social features. SolidJS, Go, PostgreSQL, Docker.",
            },
            {
                name: "3D portfolio",
                desc: "This site: a Three.js cube world with custom soft-body physics in TypeScript, a card view, a space mini-game and EN/FR content. Containerised FastAPI + PostgreSQL backend behind nginx.",
            },
            {
                name: "Dominion (C++)",
                desc: "Full C++ recreation of the deck-building card game, faithful to the rules, with an OpenGL interface built from scratch (no UI toolkit) and MiniAudio sound.",
            },
        ],
        langTitle: "Languages",
        langs: [
            { fi: "fr", name: "French", level: "Native" },
            { fi: "gb", name: "English", level: "Bilingual · TOEIC 980 / 990 · used daily at work" },
            { fi: "jp", name: "Japanese", level: "A2" },
            { fi: "de", name: "German", level: "A2" },
        ],
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        role: "Ingénieur · Logiciel & infrastructure, sécurité & IA",
        school: "Polytech Paris-Saclay · Diplôme d'ingénieur · 2026",
        toeic: "TOEIC 980 / 990",
        expTitle: "Expériences",
        exp: [
            {
                date: "Mai – nov. 2026",
                place: "SUEZ Consulting — Nanterre",
                desc: "Stage de fin d'études de 6 mois, Direction internationale, dans une équipe qui travaillait en anglais. Évolution d'une application de suivi des appels d'offres utilisée chaque jour par une soixantaine de personnes, puis développement de son successeur, une plateforme de suivi de projets de bout en bout (Angular, Node.js, MongoDB). Également : intégration d'un LLM via une première fenêtre de conversation qui interroge la base de données, deux tableaux de bord Power BI et des présentations sur Copilot et l'IA générative.",
            },
            {
                date: "Mai – sept. 2025",
                place: "VISC — Norrköping, Suède",
                desc: "Stage de 4 mois sur un projet de recherche alliant IA et visualisation interactive de données complexes : développement backend, mise en place d'une IA en temps réel, intégration d'API, structuration des données, nouvelles interfaces d'exploration des données et développement frontend.",
            },
            {
                date: "2023",
                place: "Pyralis — Sécurité incendie",
                desc: "Stage d'un mois. Identification de non-conformités aux normes en vigueur et correction des plans techniques sous AutoCAD.",
            },
        ],
        eduTitle: "Formation",
        edu: [
            {
                date: "2021 – 2026",
                place: "Polytech Paris-Saclay",
                desc: "Diplôme d'ingénieur en Informatique et Ingénierie Mathématique, avec une double spécialisation en 5ᵉ année : « Haute performance et sécurité » et « Science des données et IA ».",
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
                    "nginx",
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
                desc: "Détection d'intention et remplissage de slots en zero-shot : entraînement sur l'anglais, évaluation sur le français sans aucune donnée d'entraînement en français. Trois modèles comparés (BiGRU, Transformer, XLM-RoBERTa) ; meilleur F1 sur les slots : 0,88.",
            },
            {
                name: "Audit cyber",
                desc: "Test d'intrusion complet d'une machine HackTheBox, en équipe de trois : SSTI → extraction des identifiants → RCE via pickle → root en cassant une clé GPG par force brute pour déchiffrer les sauvegardes. Quatre recommandations de remédiation.",
            },
            {
                name: "Jeu 3D",
                desc: "Jeu spatial multijoueur en temps réel inspiré des jeux .io, en équipe de trois : frontend Next.js + Three.js, backend Go (Gin), WebSockets + Protobuf, PostgreSQL, Docker Compose.",
            },
            {
                name: "Éco App",
                desc: "Plateforme ludique de réduction de l'empreinte carbone, en équipe de six : une maison virtuelle qui évolue avec les gestes écologiques réels, des mini-jeux et des fonctionnalités sociales. SolidJS, Go, PostgreSQL, Docker.",
            },
            {
                name: "Portfolio 3D",
                desc: "Ce site : un monde 3D en Three.js autour d'un cube, avec une physique de corps mou écrite en TypeScript, une vue en cartes, un mini-jeu spatial et un contenu FR/EN. Backend conteneurisé FastAPI + PostgreSQL derrière nginx.",
            },
            {
                name: "Dominion (C++)",
                desc: "Recréation complète en C++ du jeu de cartes à construction de deck, fidèle aux règles, avec une interface OpenGL développée de zéro (sans bibliothèque d'interface) et le son via MiniAudio.",
            },
        ],
        langTitle: "Langues",
        langs: [
            { fi: "fr", name: "Français", level: "Natif" },
            { fi: "gb", name: "Anglais", level: "Bilingue · TOEIC 980 / 990 · pratiqué au quotidien au travail" },
            { fi: "jp", name: "Japonais", level: "A2" },
            { fi: "de", name: "Allemand", level: "A2" },
        ],
        hint: "← Fermez ce panneau pour revenir au portfolio.",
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

            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
