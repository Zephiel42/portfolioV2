import { useLang } from "../context/LangContext";
import BackHint from "../components/BackHint";

const STACK = [
    {
        label: "Three.js / WebGL",
        desc: {
            en: "3D scene: objects, lighting, camera",
            fr: "Scène 3D : objets, lumières, caméra",
        },
    },
    {
        label: "React + TypeScript",
        desc: {
            en: "UI, panels, HUD and state; custom soft-body physics written without a physics library",
            fr: "Interface, panneaux, HUD et état ; physique de corps mou écrite sans bibliothèque physique",
        },
    },
    {
        label: "Vitest",
        desc: {
            en: "Unit tests",
            fr: "Tests unitaires",
        },
    },
    {
        label: "FastAPI (Python)",
        desc: {
            en: "REST API for the book recommendations",
            fr: "API REST des recommandations de livres",
        },
    },
    {
        label: "PostgreSQL",
        desc: {
            en: "Stores the book recommendations and their votes",
            fr: "Stocke les recommandations de livres et leurs votes",
        },
    },
    {
        label: "Docker + nginx",
        desc: {
            en: "Containerised deployment, reverse proxy",
            fr: "Déploiement conteneurisé, proxy inverse",
        },
    },
    {
        label: "Anubis",
        desc: {
            en: "Bot protection in front of nginx",
            fr: "Protection anti-bots devant nginx",
        },
    },
];

const HOW = [
    {
        en: {
            title: "Rotate the cube",
            body: "Drag the big cube to rotate it. Each face is a section of the portfolio: Education (top), Skills (bottom), Experience (left), Projects (right), Profile (front) and Game (back). Keys 1 to 6 bring a face into view, and the arrow keys also rotate the cube.",
        },
        fr: {
            title: "Faire tourner le cube",
            body: "Faites glisser le grand cube pour le faire tourner. Chaque face est une section du portfolio : Formation (dessus), Compétences (dessous), Expérience (gauche), Projets (droite), Profil (avant) et Jeu (arrière). Les touches 1 à 6 affichent une face, et les flèches du clavier font aussi tourner le cube.",
        },
    },
    {
        en: {
            title: "Move the little cube",
            body: "Click a spot and the little jelly cube jumps there; Space makes it hop in place. Each face has its own gravity, so clicking the void around the cube sends it onto another face. If a spot is out of reach, a short message tells you. On a touchscreen, tap instead of clicking.",
        },
        fr: {
            title: "Déplacer le petit cube",
            body: "Cliquez sur un point et le petit cube gélatineux y saute ; la touche Espace le fait sauter sur place. Chaque face a sa propre gravité : un clic dans le vide autour du cube l'envoie sur une autre face. Si un point est hors d'atteinte, un court message vous le signale. Sur écran tactile, touchez au lieu de cliquer.",
        },
    },
    {
        en: {
            title: "Open a page",
            body: "Each section has glowing pads. Land on one and its page opens in a panel; close the panel to return to the cube.",
        },
        fr: {
            title: "Ouvrir une page",
            body: "Chaque section comporte des plateformes lumineuses. Posez-vous sur l'une d'elles et sa page s'ouvre dans un panneau ; fermez le panneau pour revenir au cube.",
        },
    },
    {
        en: {
            title: "Cube or cards",
            body: "The Cube / Cards switch in the top bar shows the same pages as simple cards, one section at a time. The card view also takes over when 3D isn't available on the device.",
        },
        fr: {
            title: "Cube ou cartes",
            body: "Le sélecteur Cube / Cartes de la barre du haut affiche les mêmes pages sous forme de cartes simples, une section à la fois. La vue en cartes prend aussi le relais quand la 3D n'est pas disponible sur l'appareil.",
        },
    },
    {
        en: {
            title: "Spaceship (back face)",
            body: "Turn to the Game face (key 6) and jump onto the glowing pad behind the spaceship, or click the ship or the Board button. Your cube climbs aboard, the hatch closes and the engines light up. Press Launch to fly Voyage, the space mini-game: a three-minute trip through space where you steer the ship across its trail to dodge rocks, debris and meteors and catch crystals (mouse or WASD / arrows on a computer, drag anywhere on a phone), or Exit (Escape, Space or a click elsewhere) to step back out.",
        },
        fr: {
            title: "Vaisseau (face arrière)",
            body: "Tournez le cube vers la face Jeu (touche 6) et sautez sur la plateforme lumineuse derrière le vaisseau, ou cliquez sur le vaisseau ou sur le bouton Embarquer. Votre cube monte à bord, la trappe se ferme et les moteurs s'allument. Appuyez sur Décoller pour lancer Voyage, le mini-jeu spatial : un trajet de trois minutes dans l'espace où vous déplacez le vaisseau autour de sa trajectoire pour éviter rochers, débris et météores et attraper des cristaux (souris ou ZQSD / WASD / flèches sur ordinateur, glisser n'importe où sur téléphone), ou sur Sortir (Échap, Espace ou un clic ailleurs) pour redescendre.",
        },
    },
    {
        en: {
            title: "Top bar",
            body: "The top bar opens the quick resume and this page. Its flag button opens a language menu that switches every panel and scene label between English and French.",
        },
        fr: {
            title: "Barre du haut",
            body: "La barre du haut ouvre le résumé rapide et cette page. Son bouton drapeau ouvre un menu de langue qui fait passer tous les panneaux et les étiquettes de la scène du français à l'anglais, et inversement.",
        },
    },
];

const S = {
    page: {
        background: "#0d0d1a",
        color: "#ddd",
        minHeight: "100vh",
        padding: "48px 40px",
        fontFamily: "sans-serif",
        boxSizing: "border-box" as const,
    },
    h1: { color: "#4488ff", marginTop: 0, marginBottom: 8, fontSize: 30 },
    accent: (c: string) => ({
        width: 48,
        height: 3,
        background: c,
        borderRadius: 2,
        marginBottom: 36,
        opacity: 0.7,
    }),
    h2: (c: string): React.CSSProperties => ({
        color: c,
        fontSize: 13,
        fontWeight: 700,
        letterSpacing: 2,
        textTransform: "uppercase",
        marginBottom: 16,
        marginTop: 0,
    }),
    p: {
        color: "#aaa",
        lineHeight: 1.85,
        marginBottom: 16,
        marginTop: 0,
    },
    hr: {
        border: "none",
        borderTop: "1px solid rgba(255,255,255,0.06)",
        margin: "32px 0",
    },
    card: {
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.07)",
        borderRadius: 8,
        padding: "16px 20px",
        marginBottom: 12,
    },
    cardTitle: {
        color: "#ddd",
        fontWeight: 600,
        fontSize: 14,
        marginBottom: 6,
    },
    cardBody: { color: "#8f9bbd", fontSize: 13, lineHeight: 1.7, margin: 0 },
    stackRow: {
        display: "flex",
        alignItems: "baseline",
        gap: 12,
        marginBottom: 10,
    },
    stackLabel: {
        color: "#4488ff",
        fontSize: 13,
        fontWeight: 600,
        minWidth: 180,
    },
    stackDesc: { color: "#8f9bbd", fontSize: 13 },
    hint: { color: "#8f9bbd", fontSize: 13 },
};

export default function Info() {
    const { lang } = useLang();
    const isEn = (lang as string) !== "fr";

    return (
        <div className="content-page" style={S.page}>
            <h1 style={S.h1}>
                {isEn ? "About this portfolio" : "À propos de ce portfolio"}
            </h1>
            <div style={S.accent("#4488ff")} />

            <h2 style={S.h2("#4488ff")}>
                {isEn ? "Why it exists" : "Pourquoi ce portfolio"}
            </h2>
            <p style={S.p}>
                {isEn
                    ? "I wanted to build something more interesting than a static page. This portfolio gave me three things: a reason to explore technologies I hadn't yet used in a real project, a site that reflects how I actually work, and a testbed for AI-assisted development, with agents generating and iterating on the code."
                    : "Je voulais construire quelque chose de plus intéressant qu'une page statique. Ce portfolio m'a apporté trois choses : une occasion d'explorer des technologies que je n'avais pas encore utilisées dans un vrai projet, un site qui reflète vraiment ma façon de travailler et un terrain d'essai pour le développement assisté par IA, avec des agents qui génèrent le code et le font évoluer par itérations."}
            </p>

            <hr style={S.hr} />

            <h2 style={S.h2("#06d6a0")}>
                {isEn ? "How it works" : "Comment ça fonctionne"}
            </h2>
            {HOW.map((item, i) => {
                const c = isEn ? item.en : item.fr;
                return (
                    <div key={i} style={S.card}>
                        <div style={S.cardTitle}>{c.title}</div>
                        <p style={S.cardBody}>{c.body}</p>
                    </div>
                );
            })}

            <hr style={S.hr} />

            <h2 style={S.h2("#4488ff")}>
                {isEn ? "Tech stack" : "Stack technique"}
            </h2>
            {STACK.map((s) => (
                <div key={s.label} className="stack-sm" style={S.stackRow}>
                    <span style={S.stackLabel}>{s.label}</span>
                    <span style={S.stackDesc}>
                        {isEn ? s.desc.en : s.desc.fr}
                    </span>
                </div>
            ))}

            <hr style={S.hr} />
            <BackHint style={S.hint}>
                {isEn
                    ? "← Close this panel to return to the portfolio."
                    : "← Fermez ce panneau pour revenir au portfolio."}
            </BackHint>
        </div>
    );
}
