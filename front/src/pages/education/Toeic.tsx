import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        meta: "English certification · TOEIC",
        sub: "Test of English for International Communication",
        tags: ["TOEIC", "English", "C1"],
        thYear: "Year", thScore: "Score", thCtx: "Context",
        row1year: "2024", row1score: "970 / 990", row1ctx: "Taken independently",
        row2year: "2025", row2score: "980 / 990", row2ctx: "Taken through Polytech Paris-Saclay",
        level: "Level C1 — Proficient",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "Certification d'anglais · TOEIC",
        sub: "Test of English for International Communication",
        tags: ["TOEIC", "Anglais", "C1"],
        thYear: "Année", thScore: "Score", thCtx: "Contexte",
        row1year: "2024", row1score: "970 / 990", row1ctx: "Passé à titre individuel",
        row2year: "2025", row2score: "980 / 990", row2ctx: "Passé via Polytech Paris-Saclay",
        level: "Niveau C1 — Expérimenté",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page:   { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    meta:   { color:"#06d6a0", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title:  { color:"#ffffff", marginTop:4, marginBottom:6, fontSize:26, lineHeight:1.3 },
    sub:    { color:"#888", fontSize:14, marginBottom:20 },
    tag:    { display:"inline-block", background:"rgba(6,214,160,0.15)", color:"#06d6a0", border:"1px solid rgba(6,214,160,0.4)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    table:  { width:"100%", maxWidth:500, borderCollapse:"collapse" as const, marginTop:24, fontSize:14 },
    th:     { color:"#888", fontWeight:600, textAlign:"left" as const, padding:"6px 12px", borderBottom:"1px solid rgba(255,255,255,0.08)" },
    td:     { color:"#ddd", padding:"10px 12px", borderBottom:"1px solid rgba(255,255,255,0.04)" },
    score:  { color:"#06d6a0", fontWeight:700, fontSize:18 },
    level:  { color:"#aaa", marginTop:20, fontSize:14 },
    hr:     { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"28px 0" },
    hint:   { color:"#8f9bbd", fontSize:12 },
};

export default function Toeic() {
    const { lang } = useLang();
    const t = T[lang];
    return (
        <div className="content-page" style={S.page}>
            <div style={S.meta}>{t.meta}</div>
            <h1 style={S.title}>TOEIC</h1>
            <div style={S.sub}>{t.sub}</div>
            <TagList tags={t.tags} tagStyle={S.tag} />

            <table style={S.table}>
                <thead>
                    <tr>
                        <th style={S.th}>{t.thYear}</th>
                        <th style={S.th}>{t.thScore}</th>
                        <th style={S.th}>{t.thCtx}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td style={S.td}>{t.row2year}</td>
                        <td style={{...S.td, ...S.score}}>{t.row2score}</td>
                        <td style={S.td}>{t.row2ctx}</td>
                    </tr>
                    <tr>
                        <td style={S.td}>{t.row1year}</td>
                        <td style={{...S.td, ...S.score}}>{t.row1score}</td>
                        <td style={S.td}>{t.row1ctx}</td>
                    </tr>
                </tbody>
            </table>

            <div style={S.level}>{t.level}</div>

            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
