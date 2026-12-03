import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        meta: "Internship · 6 months · May – Nov 2026",
        sub: "Nanterre, France · International Division · Working language: English",
        tags: ["Angular", "Node.js", "MongoDB", "Power BI", "LLM integration", "AI presentations", "Requirements gathering", "Working in English"],
        p1: <>End-of-studies internship at <strong style={{color:"#eee"}}>SUEZ Consulting</strong>, the consulting and engineering arm of the SUEZ group. I joined the International Division's small team, which builds internal tools for the business teams. <strong style={{color:"#eee"}}>The team worked in English</strong>, so English was my everyday working language.</>,
        p2: <>I extended an <strong style={{color:"#eee"}}>internal bid-tracking web app used daily by about 60 people</strong> (Angular, Node.js, MongoDB): filters and search, PowerPoint generation from the official template, Excel exports (monthly, weekly and finance), and euro conversion from ECB rates with a daily cache.</>,
        p3: <>I built its successor, an <strong style={{color:"#eee"}}>end-to-end project-tracking platform</strong>: a stricter data model, a REST API, an Angular frontend built from Figma mockups, key figures, audit logs and a read-only link to another internal app.</>,
        p4: <><strong style={{color:"#eee"}}>AI and data</strong>: I connected the app to the group's secure generative-AI platform, ran a feasibility study for a RAG assistant and built a first chat window in which the LLM queries the database through a tool call. I also delivered two Power BI dashboards (freelancers and international HR).</>,
        p5: <><strong style={{color:"#eee"}}>Sharing AI</strong>: I gave presentations on using Copilot and on generative AI in general, wrote an internal AI newsletter and ran an “AI café” for about ten AI champions.</>,
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "Stage · 6 mois · Mai – nov. 2026",
        sub: "Nanterre, France · Direction internationale · Langue de travail : anglais",
        tags: ["Angular", "Node.js", "MongoDB", "Power BI", "Intégration de LLM", "Présentations IA", "Recueil de besoins", "Travail en anglais"],
        p1: <>Stage de fin d'études chez <strong style={{color:"#eee"}}>SUEZ Consulting</strong>, la branche conseil et ingénierie du groupe SUEZ. J'ai rejoint la petite équipe de la Direction internationale, qui développe les outils internes des équipes métier. <strong style={{color:"#eee"}}>L'équipe travaillait en anglais</strong> : c'était ma langue de travail au quotidien.</>,
        p2: <>J'ai fait évoluer une <strong style={{color:"#eee"}}>application web interne de suivi des appels d'offres, utilisée chaque jour par une soixantaine de personnes</strong> (Angular, Node.js, MongoDB) : filtres et recherche, génération de présentations PowerPoint au format du modèle officiel, exports Excel (mensuels, hebdomadaires et financiers) et conversion en euros à partir des taux de la BCE, avec un cache journalier.</>,
        p3: <>J'ai construit son successeur, une <strong style={{color:"#eee"}}>plateforme de suivi de projets de bout en bout</strong> : modèle de données plus strict, API REST, frontend Angular conçu à partir de maquettes Figma, chiffres clés, journaux d'audit et connexion en lecture seule à une autre application interne.</>,
        p4: <><strong style={{color:"#eee"}}>IA et données</strong> : j'ai connecté l'application à la plateforme d'IA générative sécurisée du groupe, mené une étude de faisabilité pour un assistant RAG et réalisé une première fenêtre de conversation dans laquelle le LLM interroge la base de données via un appel d'outil. J'ai aussi livré deux tableaux de bord Power BI (freelances et RH international).</>,
        p5: <><strong style={{color:"#eee"}}>Diffusion de l'IA</strong> : j'ai assuré des présentations sur l'usage de Copilot et sur l'IA générative en général, rédigé une newsletter interne sur l'IA et animé un « café IA » pour une dizaine de référents IA.</>,
        hint: "← Fermez ce panneau pour revenir au portfolio.",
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
    hint: { color:"#8f9bbd", fontSize:12 },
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
                <p style={S.bullet}>{t.p5}</p>
            </div>
            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
