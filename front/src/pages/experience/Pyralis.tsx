import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        meta: "Internship · 1 month · 2023",
        sub: "Fire safety",
        tags: ["Fire safety", "AutoCAD", "Standards", "Analysis"],
        p1: "Observation and hands-on internship in fire safety.",
        p2: <>I identified <strong style={{color:"#eee"}}>non-compliance with current standards</strong> and used <strong style={{color:"#eee"}}>AutoCAD</strong> to analyse the technical plans and adapt them to correct these issues.</>,
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "Stage · 1 mois · 2023",
        sub: "Sécurité incendie",
        tags: ["Sécurité incendie", "AutoCAD", "Normes", "Analyse"],
        p1: "Stage d'observation et de mise en pratique en sécurité incendie.",
        p2: <>J'ai relevé des <strong style={{color:"#eee"}}>non-conformités aux normes en vigueur</strong> et utilisé <strong style={{color:"#eee"}}>AutoCAD</strong> pour analyser les plans techniques et les adapter afin d'y remédier.</>,
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page: { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    meta: { color:"#ff6b35", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title: { color:"#ffffff", marginTop:4, marginBottom:6, fontSize:26, lineHeight:1.3 },
    sub: { color:"#888", fontSize:14, marginBottom:20 },
    tag: { display:"inline-block", background:"rgba(255,107,53,0.15)", color:"#ff6b35", border:"1px solid rgba(255,107,53,0.4)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:20 },
    bullet: { marginBottom:10 },
    hr: { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"28px 0" },
    hint: { color:"#8f9bbd", fontSize:12 },
};

export default function Pyralis() {
    const { lang } = useLang();
    const t = T[lang];
    return (
        <div className="content-page" style={S.page}>
            <div style={S.meta}>{t.meta}</div>
            <h1 style={S.title}>Pyralis</h1>
            <div style={S.sub}>{t.sub}</div>
            <TagList tags={t.tags} tagStyle={S.tag} />
            <div style={S.section}>
                <p style={S.bullet}>{t.p1}</p>
                <p style={S.bullet}>{t.p2}</p>
            </div>
            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
