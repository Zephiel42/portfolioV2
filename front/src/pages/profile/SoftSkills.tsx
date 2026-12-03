import { useLang } from "../../context/LangContext";
import BackHint from "../../components/BackHint";

const CARDS = [
    {
        key: "problem",
        color: "#e76f51",
        en: {
            title: "Problem solving",
            body: "I break a problem down before writing any code. I've found that taking the time to understand the constraints up front pays off more than jumping straight into implementation.",
        },
        fr: {
            title: "Résolution de problèmes",
            body: "Je décompose un problème avant d'écrire la moindre ligne de code. J'ai constaté que prendre le temps de comprendre les contraintes en amont est plus rentable que de se lancer directement dans l'implémentation.",
        },
    },
    {
        key: "autonomy",
        color: "#4361ee",
        en: {
            title: "Autonomy",
            body: "I work independently and manage my own pace on long projects. I stay on track without constant supervision, but I know when to ask for input.",
        },
        fr: {
            title: "Autonomie",
            body: "Je travaille de façon indépendante et je gère mon propre rythme sur les projets longs. Je garde le cap sans suivi constant, mais je sais quand solliciter un avis.",
        },
    },
    {
        key: "teamwork",
        color: "#06d6a0",
        en: {
            title: "Teamwork",
            body: "Most of my academic projects were carried out in teams of 2 to 4. I've learned to split the work efficiently, share context clearly and integrate everyone's contributions without conflicts.",
        },
        fr: {
            title: "Travail en équipe",
            body: "La plupart de mes projets académiques ont été menés en équipes de 2 à 4 personnes. J'ai appris à répartir le travail efficacement, à partager le contexte clairement et à intégrer les contributions de chacun sans conflits.",
        },
    },
    {
        key: "adaptability",
        color: "#a855f7",
        en: {
            title: "Adaptability",
            body: "More than once, I've had to switch tools, languages and approaches mid-project. I adapt quickly to new constraints, whether they are technical, organisational or time-related.",
        },
        fr: {
            title: "Adaptabilité",
            body: "Il m'est arrivé plusieurs fois de changer d'outils, de langages et d'approche en cours de projet. Je m'adapte vite aux nouvelles contraintes, qu'elles soient techniques, organisationnelles ou liées aux délais.",
        },
    },
    {
        key: "critical",
        color: "#ffd166",
        en: {
            title: "Critical thinking",
            body: "I question assumptions before accepting them, my own included. I try to separate what I know from what I think I know and what I'm only guessing, especially when making technical decisions.",
        },
        fr: {
            title: "Esprit critique",
            body: "Je remets en question les hypothèses avant de les accepter, y compris les miennes. J'essaie de distinguer ce que je sais, ce que je crois savoir et ce que je ne fais que supposer, surtout lors de décisions techniques.",
        },
    },
    {
        key: "learning",
        color: "#3a86ff",
        en: {
            title: "Learning agility",
            body: "I pick up new technologies quickly from documentation and working examples. I don't need a structured course: I learn by working through the problem in front of me.",
        },
        fr: {
            title: "Apprentissage rapide",
            body: "J'assimile rapidement une nouvelle technologie à partir de la documentation et d'exemples fonctionnels. Je n'ai pas besoin d'une formation structurée : j'apprends en m'attaquant au problème à résoudre.",
        },
    },
];

const S = {
    page: {
        background: "#0d0d1a", color: "#ddd", minHeight: "100vh",
        padding: "48px 40px", fontFamily: "sans-serif", boxSizing: "border-box" as const,
    },
    h1: { color: "#e76f51", marginTop: 0, marginBottom: 8, fontSize: 30 },
    accent: { width: 48, height: 3, background: "#e76f51", borderRadius: 2, marginBottom: 40, opacity: 0.7 },
    grid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(min(280px, 100%), 1fr))",
        gap: 20,
        marginBottom: 36,
    },
    card: (color: string): React.CSSProperties => ({
        background: "rgba(255,255,255,0.03)",
        border: `1px solid ${color}33`,
        borderTop: `3px solid ${color}`,
        borderRadius: 10,
        padding: "20px 22px",
    }),
    cardTitle: (color: string): React.CSSProperties => ({
        color, fontSize: 13, fontWeight: 700,
        letterSpacing: 2, textTransform: "uppercase",
        marginTop: 0, marginBottom: 12,
    }),
    cardBody: {
        color: "#999", fontSize: 13, lineHeight: 1.8, margin: 0,
    },
    hr: { border: "none", borderTop: "1px solid rgba(255,255,255,0.06)", margin: "28px 0" },
    hint: { color: "#8f9bbd", fontSize: 13 },
};

export default function SoftSkills() {
    const { lang } = useLang();
    const isEn = (lang as string) !== "fr";

    return (
        <div className="content-page" style={S.page}>
            <h1 style={S.h1}>{isEn ? "Soft Skills" : "Savoir-être"}</h1>
            <div style={S.accent} />
            <div style={S.grid}>
                {CARDS.map(card => {
                    const c = isEn ? card.en : card.fr;
                    return (
                        <div key={card.key} style={S.card(card.color)}>
                            <h2 style={S.cardTitle(card.color)}>{c.title}</h2>
                            <p style={S.cardBody}>{c.body}</p>
                        </div>
                    );
                })}
            </div>
            <hr style={S.hr} />
            <BackHint style={S.hint}>{isEn ? "← Close this panel to return to the portfolio." : "← Fermez ce panneau pour revenir au portfolio."}</BackHint>
        </div>
    );
}
