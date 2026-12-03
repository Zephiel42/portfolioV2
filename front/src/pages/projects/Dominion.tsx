import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        year: "2024",
        title: "Dominion — card game in C++",
        tags: ["C++", "OpenGL", "MiniAudio", "Game logic", "Deck-building", "UI"],
        proud: "One of the projects I'm most proud of.",
        p1: "A full recreation of the Dominion deck-building card game, written entirely in C++. It implements the complete game loop, faithful to the original rules: drawing cards, playing actions, buying from the supply, passing turns and scoring at the end of the game.",
        uiTitle: "A custom OpenGL interface",
        p2: "The graphical interface is the highlight. We built it from scratch in OpenGL, with no ready-made UI toolkit, designing and implementing our own components: card rendering with layout and layering, buttons with hover and click states, a scrollable supply board, the hand display and turn-phase indicators. Each component is reusable, and together they make up the full game view.",
        p3: "MiniAudio adds sound when a card is played and at each phase transition. Keeping the game smooth took careful work on render batching and on state management across components.",
        team: "Academic project · Polytech Paris-Saclay · 2024 · Matys Grangaud, Rémi Giuseppi",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        year: "2024",
        title: "Dominion — jeu de cartes en C++",
        tags: ["C++", "OpenGL", "MiniAudio", "Logique de jeu", "Deck-building", "Interface"],
        proud: "L'un des projets dont je suis le plus fier.",
        p1: "Une recréation complète du jeu de cartes Dominion (deck-building), entièrement écrite en C++. Elle implémente toute la boucle de jeu, fidèle aux règles originales : pioche, actions, achats dans la réserve, passage des tours et décompte des points en fin de partie.",
        uiTitle: "Une interface OpenGL sur mesure",
        p2: "L'interface graphique est le point fort du projet. Nous l'avons construite de zéro avec OpenGL, sans bibliothèque d'interface toute faite, en concevant et en implémentant nos propres composants : rendu des cartes avec mise en page et superposition, boutons réactifs au survol et au clic, plateau de réserve défilant, affichage de la main et indicateurs de phase de tour. Chaque composant est réutilisable, et leur assemblage forme la vue de jeu complète.",
        p3: "MiniAudio ajoute du son quand une carte est jouée et à chaque changement de phase. Pour que le jeu reste fluide, nous avons particulièrement soigné le regroupement des appels de rendu (batching) et la gestion d'état entre les composants.",
        team: "Projet académique · Polytech Paris-Saclay · 2024 · Matys Grangaud, Rémi Giuseppi",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page: { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    year: { color:"#6a4c93", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title: { color:"#ffffff", marginTop:4, marginBottom:20, fontSize:26, lineHeight:1.3 },
    tag: { display:"inline-block", background:"rgba(106,76,147,0.22)", color:"#a07dd6", border:"1px solid rgba(106,76,147,0.5)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:20 },
    bullet: { marginBottom:10 },
    hr: { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"28px 0" },
    hint: { color:"#8f9bbd", fontSize:12 },
};

export default function Dominion() {
    const { lang } = useLang();
    const t = T[lang as keyof typeof T] ?? T.en;
    return (
        <div className="content-page" style={S.page}>
            <div style={S.year}>{t.year}</div>
            <h1 style={S.title}>{t.title}</h1>
            <TagList tags={t.tags} tagStyle={S.tag} style={{ marginBottom: 16 }} />
            <p style={{ color: "#a07dd6", fontStyle: "italic", fontSize: 14, margin: "0 0 20px" }}>{t.proud}</p>
            <div style={S.section}>
                <p style={S.bullet}>{t.p1}</p>
            </div>
            <hr style={S.hr} />
            <div style={S.section}>
                <p style={{ ...S.bullet, color: "#ddd", fontWeight: 600, marginBottom: 12 }}>{t.uiTitle}</p>
                <p style={S.bullet}>{t.p2}</p>
                <p style={S.bullet}>{t.p3}</p>
            </div>
            <img src="/projects/Dominion/lobby.png" alt="Dominion lobby screen" style={{ width:"100%", maxWidth:580, borderRadius:6, margin:"20px 0 8px", border:"1px solid rgba(255,255,255,0.08)" }} />
            <p style={{ color: "#888", fontSize: 13, fontStyle: "italic", marginTop: 20 }}>{t.team}</p>
            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
