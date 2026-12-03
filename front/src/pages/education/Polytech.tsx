import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        meta: "2021 – 2026 · Polytech Paris-Saclay",
        sub: "Université Paris-Saclay · Engineering school",
        tags: ["HPC", "CUDA", "Machine learning", "Big data", "NLP", "AI", "Cybersecurity", "Quantum computing"],
        cycle: "Engineering cycle",
        y1: "2023 – 2026",
        d1: "Computer Science & Mathematical Engineering, with a dual 5th-year specialisation:",
        hpcTitle: "High Performance & Security",
        hpcItems: ["High-performance computing (HPC)", "GPU programming (CUDA)", "Distributed algorithms", "Service-oriented architectures", "Quantum computing", "Cybersecurity"],
        dsTitle: "Data Science & AI",
        dsItems: ["Machine learning", "Big data", "Natural language processing (NLP)", "Artificial intelligence"],
        prep: "Preparatory cycle",
        y2: "2021 – 2023",
        d2: "Two-year Polytech preparatory cycle, leading into the engineering cycle.",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "2021 – 2026 · Polytech Paris-Saclay",
        sub: "Université Paris-Saclay · École d'ingénieurs",
        tags: ["HPC", "CUDA", "Machine learning", "Big data", "TAL", "IA", "Cybersécurité", "Informatique quantique"],
        cycle: "Cycle ingénieur",
        y1: "2023 – 2026",
        d1: "Informatique et Ingénierie Mathématique, avec une double spécialisation en 5ᵉ année :",
        hpcTitle: "Haute performance et sécurité",
        hpcItems: ["Calcul haute performance (HPC)", "Programmation GPU (CUDA)", "Algorithmes distribués", "Architectures orientées services", "Informatique quantique", "Cybersécurité"],
        dsTitle: "Science des données et IA",
        dsItems: ["Apprentissage automatique (machine learning)", "Données massives (big data)", "Traitement automatique des langues (TAL)", "Intelligence artificielle"],
        prep: "Cycle préparatoire",
        y2: "2021 – 2023",
        d2: "Cycle préparatoire Polytech de deux ans, qui mène au cycle ingénieur.",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page:    { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    meta:    { color:"#4361ee", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title:   { color:"#ffffff", marginTop:4, marginBottom:6, fontSize:26, lineHeight:1.3 },
    sub:     { color:"#888", fontSize:14, marginBottom:20 },
    tag:     { display:"inline-block", background:"rgba(67,97,238,0.15)", color:"#7b9dff", border:"1px solid rgba(67,97,238,0.4)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:24 },
    period:  { color:"#4361ee", fontWeight:600, fontSize:12, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:4 },
    label:   { color:"#eee", fontWeight:600, fontSize:15, marginBottom:8 },
    colTitle:{ color:"#7b9dff", fontWeight:600, fontSize:13, marginBottom:6, marginTop:12 },
    li:      { marginBottom:4, paddingLeft:12, borderLeft:"2px solid rgba(67,97,238,0.4)" },
    hr:      { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"24px 0" },
    hint:    { color:"#8f9bbd", fontSize:12 },
};

export default function Polytech() {
    const { lang } = useLang();
    const t = T[lang];
    return (
        <div className="content-page" style={S.page}>
            <img src="/education/plytech.png" alt="Polytech Paris-Saclay" style={{ height: 56, marginBottom: 16, display: "block" }} />
            <div style={S.meta}>{t.meta}</div>
            <h1 style={S.title}>Polytech Paris-Saclay</h1>
            <div style={S.sub}>{t.sub}</div>
            <TagList tags={t.tags} tagStyle={S.tag} />

            <div style={S.section}>
                <div style={S.period}>{t.cycle} · {t.y1}</div>
                <div style={S.label}>{t.d1}</div>

                <h2 style={S.colTitle}>{t.hpcTitle}</h2>
                <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {t.hpcItems.map(item => <li key={item} style={S.li}>{item}</li>)}
                </ul>

                <h2 style={S.colTitle}>{t.dsTitle}</h2>
                <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {t.dsItems.map(item => <li key={item} style={S.li}>{item}</li>)}
                </ul>
            </div>

            <hr style={S.hr} />

            <div style={S.section}>
                <div style={S.period}>{t.prep} · {t.y2}</div>
                <div style={{ color:"#aaa" }}>{t.d2}</div>
            </div>

            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
