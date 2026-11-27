import { useLang } from "../../context/LangContext";
import { GITHUB_PORTFOLIO } from "../../config/links";
import TagList from "../../components/TagList";

const T = {
    en: {
        year: "2026",
        title: "This portfolio",
        tags: [
            "React",
            "TypeScript",
            "Three.js",
            "FastAPI",
            "PostgreSQL",
            "Docker",
            "nginx",
            "Anubis",
            "AI-assisted",
        ],
        p1: "An interactive 3D portfolio built around a big cube instead of a static page. Visitors drag to rotate the cube while a small, slightly jelly cube jumps around its surface. Each face has its own gravity, so clicking the void sends the little cube to another face. Every face is a section, with pyramids and boxes as terrain and glowing pads that open the content panels. Keys 1 to 6 bring any face into view.",
        p2: "The physics is custom TypeScript, with no physics library: a 27-particle soft body solved with position-based dynamics and shape matching, signed-distance-field colliders, friction that lets the cube stand on boxes and glide down slopes, and a jump solver that plans arcs across faces. The scene is rendered with Three.js (WebGL), and the project is unit-tested with Vitest.",
        p3: "Beyond the cube, a Cube / Cards switch in the top bar shows the same pages as simple cards, and the card view also takes over when 3D isn't available on the device. The back face holds Voyage, a space mini-game: the little ship flies a three-minute course through a procedural nebula, an asteroid belt, a station wreck and a comet tail at a fixed pace, and the player only steers it across its trail to dodge obstacles and catch crystals, with the mouse, the keyboard or a finger, and an “Ask AI” guide helps visitors find their way around the portfolio. Visitors can also recommend books and upvote each other's suggestions; the recommendations are stored in PostgreSQL through a FastAPI backend.",
        p4: "The site opens on a welcome screen and loads the 3D scene lazily, so the content pages stay light. Each of them is prerendered for search engines. The project was also a way to experiment with AI-assisted development, using agents for code generation and iteration.",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        year: "2025 – 2026",
        title: "Ce portfolio",
        tags: [
            "React",
            "TypeScript",
            "Three.js",
            "FastAPI",
            "PostgreSQL",
            "Docker",
            "nginx",
            "Anubis",
            "Assisté par IA",
        ],
        p1: "Un portfolio 3D interactif construit autour d'un grand cube plutôt que d'une page statique. Le visiteur fait tourner le cube en le faisant glisser, pendant qu'un petit cube légèrement gélatineux saute à sa surface. Chaque face a sa propre gravité : un clic dans le vide envoie le petit cube sur une autre face. Chaque face correspond à une section, avec des pyramides et des boîtes en guise de relief et des plateformes lumineuses qui ouvrent les panneaux de contenu. Les touches 1 à 6 affichent directement une face.",
        p2: "La physique est écrite en TypeScript, sans bibliothèque physique : un corps mou de 27 particules résolu par dynamique basée sur les positions et shape matching, des collisions par champs de distance signée, un frottement qui permet au cube de tenir sur les boîtes et de glisser sur les pentes, et un solveur de saut qui calcule des trajectoires d'une face à l'autre. Le rendu s'appuie sur Three.js (WebGL), et le projet est testé unitairement avec Vitest.",
        p3: "Au-delà du cube, un sélecteur Cube / Cartes dans la barre du haut présente les mêmes pages sous forme de cartes, et cette vue prend aussi le relais quand la 3D n'est pas disponible sur l'appareil. La face arrière abrite Voyage, un mini-jeu spatial : le petit vaisseau parcourt à vitesse imposée trois minutes d'espace procédural (nébuleuse, ceinture d'astéroïdes, épave de station, queue de comète), et le joueur le déplace seulement autour de sa trajectoire pour éviter les obstacles et attraper des cristaux, à la souris, au clavier ou au doigt, et un guide « Demander à l'IA » aide le visiteur à s'orienter dans le portfolio. Les visiteurs peuvent aussi recommander des livres et voter pour les suggestions des autres ; ces recommandations sont stockées dans PostgreSQL via un backend FastAPI.",
        p4: "Le site s'ouvre sur un écran d'accueil et charge la scène 3D à la demande, pour que les pages de contenu restent légères. Chacune d'elles est aussi pré-rendue pour les moteurs de recherche. Ce projet m'a également servi à expérimenter le développement assisté par IA, avec des agents pour la génération de code et l'itération.",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const ACCENT = "#4488ff";

const S = {
    page: {
        background: "#0d0d1a",
        color: "#ddd",
        minHeight: "100vh",
        padding: "40px 36px",
        fontFamily: "sans-serif",
        boxSizing: "border-box" as const,
    },
    year: {
        color: ACCENT,
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: 1,
        textTransform: "uppercase" as const,
        marginBottom: 6,
    },
    title: {
        color: "#ffffff",
        marginTop: 4,
        marginBottom: 20,
        fontSize: 26,
        lineHeight: 1.3,
    },
    tag: {
        display: "inline-block",
        background: "rgba(68,136,255,0.15)",
        color: "#6699ff",
        border: "1px solid rgba(68,136,255,0.4)",
        borderRadius: 4,
        padding: "3px 10px",
        fontSize: 12,
        marginRight: 6,
        marginBottom: 6,
    },
    section: { color: "#aaa", lineHeight: 1.85, marginTop: 0 },
    p: { marginBottom: 12, marginTop: 0 },
    h2: {
        color: "#6699ff",
        fontSize: 13,
        fontWeight: 700,
        letterSpacing: 2,
        textTransform: "uppercase" as const,
        marginBottom: 10,
        marginTop: 0,
    },
    hr: {
        border: "none",
        borderTop: "1px solid rgba(255,255,255,0.07)",
        margin: "28px 0",
    },
    hint: { color: "#8f9bbd", fontSize: 12 },
};

export default function Portfolio() {
    const { lang } = useLang();
    const t = T[lang as keyof typeof T] ?? T.en;
    return (
        <div className="content-page" style={S.page}>
            <div style={S.year}>{t.year}</div>
            <h1 style={S.title}>{t.title}</h1>
            <TagList tags={t.tags} tagStyle={S.tag} style={{ marginBottom: 20 }} />
            <div style={S.section}>
                <p style={S.p}>{t.p1}</p>
                <p style={S.p}>{t.p2}</p>
                <p style={S.p}>{t.p3}</p>
                <p style={S.p}>{t.p4}</p>
            </div>
            <hr style={S.hr} />
            <a
                href={GITHUB_PORTFOLIO}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                    display: "inline-flex", alignItems: "center", gap: 8,
                    color: ACCENT, fontSize: 13, textDecoration: "none",
                    background: "rgba(68,136,255,0.1)", border: "1px solid rgba(68,136,255,0.3)",
                    borderRadius: 6, padding: "7px 14px", marginBottom: 24,
                }}
            >
                <span style={{ fontWeight: 700 }}>⌥</span> github.com/Zephiel42/portfolio ↗
            </a>
            <br />
            <p style={S.hint}>{t.hint}</p>
        </div>
    );
}
