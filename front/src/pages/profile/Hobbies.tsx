import { useLang } from "../../context/LangContext";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        meta: "Profile · Hobbies & Sports",
        title: "Hobbies & Sports",
        hobbiesHeading: "Hobbies",
        sportsHeading: "Sports",
        tennis: "Tennis",
        tennisDesc: "I've played since I was young, for fun rather than competition. Good rallies and varied points are more satisfying to me than winning on my opponent's errors.",
        swim: "Swimming",
        swimDesc: "I swim regularly. It's one of the few activities where I'm completely cut off: no sound, no screen, just movement and rhythm. A good way to clear my head.",
        reading: "Reading",
        readingDesc: "Fantasy is my main genre, and Robin Hobb's Farseer trilogy is a firm favourite. I also read other genres when a book catches my attention.",
        games: "Video games",
        gamesDesc: "I'm drawn to games that make me think or feel something. Outer Wilds is the best game I've played: a mystery about the end of the world that you solve by exploring and paying attention. I haven't found anything quite like it.",
        chess: "Chess",
        chessDesc: "I play on Chess.com, mostly rapid games, and I'm currently rated around 1550. I enjoy the strategy more than the competition.",
        cards: "Card games",
        cardsDesc: "Magic: The Gathering (limited formats) and various other card games. I like the combinatorics and the moment a plan comes together.",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "Profil · Loisirs et sports",
        title: "Loisirs et sports",
        hobbiesHeading: "Loisirs",
        sportsHeading: "Sports",
        tennis: "Tennis",
        tennisDesc: "Je joue depuis tout jeune, pour le plaisir plutôt que pour la compétition. De beaux échanges et des points variés me satisfont davantage qu'une victoire sur les fautes de l'adversaire.",
        swim: "Natation",
        swimDesc: "Je nage régulièrement. C'est l'une des rares activités où je suis complètement coupé du reste : pas de son, pas d'écran, juste le mouvement et le rythme. Idéal pour me vider la tête.",
        reading: "Lecture",
        readingDesc: "La fantasy est mon genre de prédilection, et la trilogie de l'Assassin royal de Robin Hobb reste ma préférée. Je lis aussi d'autres genres quand un livre attire mon attention.",
        games: "Jeux vidéo",
        gamesDesc: "J'aime les jeux qui font réfléchir ou qui procurent une émotion. Outer Wilds est le meilleur jeu auquel j'aie joué : un mystère autour de la fin du monde, que l'on résout en explorant et en observant. Je n'ai rien trouvé de comparable.",
        chess: "Échecs",
        chessDesc: "Je joue sur Chess.com, surtout en parties rapides, avec un classement actuel d'environ 1550. J'apprécie la stratégie plus que la compétition.",
        cards: "Jeux de cartes",
        cardsDesc: "Magic: The Gathering (formats limités) et divers autres jeux de cartes. J'aime la combinatoire et le moment où un plan se met en place.",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page: {
        background: "#0d0d1a", color: "#ddd", minHeight: "100vh",
        padding: "40px 36px", fontFamily: "sans-serif", boxSizing: "border-box" as const,
    },
    meta: {
        color: "#f77f00", fontWeight: 600, fontSize: 13,
        letterSpacing: 1, textTransform: "uppercase" as const, marginBottom: 6,
    },
    title: { color: "#ffffff", marginTop: 4, marginBottom: 32, fontSize: 26 },
    card: {
        display: "flex", gap: 20, marginBottom: 32,
        alignItems: "flex-start",
    },
    img: {
        width: 120, height: 120, objectFit: "cover" as const,
        borderRadius: 10, border: "1px solid rgba(255,255,255,0.1)", flexShrink: 0,
    },
    textCol: { display: "flex", flexDirection: "column" as const, gap: 6 },
    cardTitle: { color: "#f77f00", fontWeight: 700, fontSize: 15, letterSpacing: 0.5 },
    desc: { color: "#aaa", fontSize: 13, lineHeight: 1.75, margin: 0 },
    heading: {
        color: "#ffffff", fontSize: 13, fontWeight: 700, letterSpacing: 2,
        textTransform: "uppercase" as const, margin: "0 0 20px", opacity: 0.85,
    },
    icon: {
        width: 120, height: 120, borderRadius: 10, flexShrink: 0,
        background: "rgba(58,134,255,0.08)", border: "1px solid rgba(58,134,255,0.2)",
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 50,
    },
    sportTitle: { color: "#3a86ff", fontWeight: 700, fontSize: 15, letterSpacing: 0.5 },
    hr: { border: "none", borderTop: "1px solid rgba(255,255,255,0.07)", margin: "4px 0 28px" },
    hint: { color: "#8f9bbd", fontSize: 12 },
};

export default function Hobbies() {
    const { lang } = useLang();
    const t = T[lang as keyof typeof T] ?? T.en;
    return (
        <div className="content-page" style={S.page}>
            <div style={S.meta}>{t.meta}</div>
            <h1 style={S.title}>{t.title}</h1>

            <h2 style={S.heading}>{t.hobbiesHeading}</h2>

            <div className="stack-sm" style={S.card}>
                <img src="/profil/books/royal assassin.jpg" alt="Royal Assassin" style={S.img} />
                <div style={S.textCol}>
                    <div style={S.cardTitle}>{t.reading}</div>
                    <p style={S.desc}>{t.readingDesc}</p>
                </div>
            </div>
            <hr style={S.hr} />

            <div className="stack-sm" style={S.card}>
                <img src="/profil/hobbies/outerwild.jpeg" alt="Outer Wilds" style={S.img} />
                <div style={S.textCol}>
                    <div style={S.cardTitle}>{t.games}</div>
                    <p style={S.desc}>{t.gamesDesc}</p>
                </div>
            </div>
            <hr style={S.hr} />

            <div className="stack-sm" style={S.card}>
                <img src="/profil/hobbies/5Dchess.jpg" alt="5D Chess" style={S.img} />
                <div style={S.textCol}>
                    <div style={S.cardTitle}>{t.chess}</div>
                    <p style={S.desc}>{t.chessDesc}</p>
                </div>
            </div>
            <hr style={S.hr} />

            <div className="stack-sm" style={S.card}>
                <img src="/profil/hobbies/iona.jpg" alt="Magic: The Gathering card" style={S.img} />
                <div style={S.textCol}>
                    <div style={S.cardTitle}>{t.cards}</div>
                    <p style={S.desc}>{t.cardsDesc}</p>
                </div>
            </div>
            <hr style={S.hr} />

            <h2 id="sports" style={S.heading}>{t.sportsHeading}</h2>
            <div className="stack-sm" style={S.card}>
                <div style={S.icon} aria-hidden="true">🎾</div>
                <div style={S.textCol}>
                    <div style={S.sportTitle}>{t.tennis}</div>
                    <p style={S.desc}>{t.tennisDesc}</p>
                </div>
            </div>
            <hr style={S.hr} />

            <div className="stack-sm" style={S.card}>
                <div style={S.icon} aria-hidden="true">🏊</div>
                <div style={S.textCol}>
                    <div style={S.sportTitle}>{t.swim}</div>
                    <p style={S.desc}>{t.swimDesc}</p>
                </div>
            </div>

            <hr style={{ ...S.hr, marginTop: 4 }} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
