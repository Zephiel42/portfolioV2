import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";

const T = {
    en: {
        meta: "Internship · 6 months · May – November 2026",
        sub: "Nanterre, France · International Division",
        tags: ["Angular", "Node.js", "MongoDB", "Power BI", "LLM integration", "Requirements gathering"],
        p1: <>End-of-studies internship at <strong style={{color:"#eee"}}>SUEZ Consulting</strong>, the consulting and engineering arm of the SUEZ group, in the small International Division team that builds internal tools for the business teams.</>,
        p2: <>Evolved an <strong style={{color:"#eee"}}>internal bid-tracking web app</strong> used daily by about 60 people (Angular, Node.js, MongoDB): filters and search, PowerPoint generation from the official template, monthly, weekly and finance Excel exports, and euro conversion from ECB rates with a daily cache.</>,
        p3: <>Built its successor, an <strong style={{color:"#eee"}}>end-to-end project-tracking platform</strong>: a stricter data model, a REST API, an Angular front-end built from Figma mockups, key figures, audit logs, and a read-only link to another internal app.</>,
        p4: <><strong style={{color:"#eee"}}>AI and data</strong>: connected the app to the group's secure generative-AI platform, ran a feasibility study for a RAG assistant, and built a first chat window whose LLM tool call queries the database. Also delivered two Power BI dashboards (freelancers, international HR), wrote an internal AI newsletter, then ran an "AI café" for about ten AI champions.</>,
        hint: "← Close panel to return to the 3D scene.",
    },
    fr: {
        meta: "Stage · 6 mois · Mai – Novembre 2026",
        sub: "Nanterre, France · Direction Internationale",
        tags: ["Angular", "Node.js", "MongoDB", "Power BI", "Intégration de LLM", "Recueil de besoins"],
        p1: <>Stage de fin d'études chez <strong style={{color:"#eee"}}>SUEZ Consulting</strong>, branche conseil et ingénierie du groupe SUEZ, dans la petite équipe de la Direction Internationale qui développe les outils internes des équipes métier.</>,
        p2: <>Évolution d'une <strong style={{color:"#eee"}}>application web interne de suivi des appels d'offres</strong> utilisée au quotidien par une soixantaine de personnes (Angular, Node.js, MongoDB) : filtres et recherche, génération de présentations PowerPoint au template officiel, exports Excel mensuel, hebdomadaire et finances, conversion en euros à partir des taux de la BCE avec un cache journalier.</>,
        p3: <>Construction de son successeur, une <strong style={{color:"#eee"}}>plateforme de suivi de projets de bout en bout</strong> : modèle de données plus strict, API REST, front-end Angular réalisé à partir de maquettes Figma, chiffres clés, journaux d'activité et connexion en lecture à une autre application interne.</>,
        p4: <><strong style={{color:"#eee"}}>IA et données</strong> : connexion à la plateforme d'IA générative sécurisée du groupe, étude de faisabilité d'un assistant RAG, et première fenêtre de conversation dont l'appel d'outil du LLM interroge la base. Également deux tableaux de bord Power BI (freelances, RH international), une newsletter interne sur l'IA, puis un « café IA » animé pour une dizaine de référents IA.</>,
        hint: "← Fermer le panneau pour revenir à la scène 3D.",
    },
};

const S = {
    page: { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    meta: { color:"#2ec4b6", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title: { color:"#ffffff", marginTop:4, marginBottom:6, fontSize:26, lineHeight:1.3 },
    sub: { color:"#888", fontSize:14, marginBottom:20 },
    tag: { display:"inline-block", background:"rgba(46,196,182,0.15)", color:"#2ec4b6", border:"1px solid rgba(46,196,182,0.4)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:20 },
    bullet: { marginBottom:10 },
    hr: { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"28px 0" },
    hint: { color:"#555", fontSize:12 },
};

export default function Suez() {
    const { lang } = useLang();
    const t = T[lang];
    return (
        <div className="content-page" style={S.page}>
            <div style={S.meta}>{t.meta}</div>
            <h1 style={S.title}>SUEZ Consulting</h1>
            <div style={S.sub}>{t.sub}</div>
            <TagList tags={t.tags} tagStyle={S.tag} />
            <div style={S.section}>
                <p style={S.bullet}>{t.p1}</p>
                <p style={S.bullet}>{t.p2}</p>
                <p style={S.bullet}>{t.p3}</p>
                <p style={S.bullet}>{t.p4}</p>
            </div>
            <hr style={S.hr} />
            <p style={S.hint}>{t.hint}</p>
        </div>
    );
}
