import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        meta: "Internship · 4 months · May – Sep 2025",
        sub: "Norrköping, Sweden",
        tags: ["Backend", "Real-time AI", "API", "Visualisation", "International"],
        p1: <>4th-year internship in an <strong style={{color:"#eee"}}>international environment</strong>, at the <strong style={{color:"#eee"}}>Visualization Center C (VISC)</strong>, an immersive research and visualisation centre in Norrköping, Sweden.</>,
        p2: <>I contributed to <strong style={{color:"#eee"}}>backend development</strong> for a research project combining artificial intelligence with interactive visualisation of complex data, and designed and implemented new user interfaces for exploring that data.</>,
        p3: <>I was also involved in deploying a <strong style={{color:"#eee"}}>real-time AI</strong>, integrating APIs, structuring data and developing the frontend.</>,
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "Stage · 4 mois · Mai – sept. 2025",
        sub: "Norrköping, Suède",
        tags: ["Backend", "IA temps réel", "API", "Visualisation", "International"],
        p1: <>Stage de 4ᵉ année dans un <strong style={{color:"#eee"}}>environnement international</strong>, au <strong style={{color:"#eee"}}>Visualization Center C (VISC)</strong>, un centre de recherche et de visualisation immersive situé à Norrköping, en Suède.</>,
        p2: <>J'ai contribué au <strong style={{color:"#eee"}}>développement backend</strong> d'un projet de recherche associant l'intelligence artificielle et la visualisation interactive de données complexes, et j'ai conçu et implémenté de nouvelles interfaces utilisateur pour explorer ces données.</>,
        p3: <>J'ai aussi participé à la mise en place d'une <strong style={{color:"#eee"}}>IA en temps réel</strong>, à l'intégration d'API, à la structuration des données et au développement frontend.</>,
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page: { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    meta: { color:"#3a86ff", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title: { color:"#ffffff", marginTop:4, marginBottom:6, fontSize:26, lineHeight:1.3 },
    sub: { color:"#888", fontSize:14, marginBottom:20 },
    tag: { display:"inline-block", background:"rgba(58,134,255,0.15)", color:"#3a86ff", border:"1px solid rgba(58,134,255,0.4)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:20 },
    bullet: { marginBottom:10 },
    hr: { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"28px 0" },
    hint: { color:"#8f9bbd", fontSize:12 },
};

export default function Visc() {
    const { lang } = useLang();
    const t = T[lang];
    return (
        <div className="content-page" style={S.page}>
            <div style={S.meta}>{t.meta}</div>
            <h1 style={S.title}>Visualization Center C (VISC)</h1>
            <div style={S.sub}>{t.sub}</div>
            <TagList tags={t.tags} tagStyle={S.tag} />
            <div style={S.section}>
                <p style={S.bullet}>{t.p1}</p>
                <p style={S.bullet}>{t.p2}</p>
                <p style={S.bullet}>{t.p3}</p>
            </div>
            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
