import { useLang } from "../../context/LangContext";
import { GITHUB_ECOAPP } from "../../config/links";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        meta: "2026 · Team · 6 people",
        title: ["Eco App", "Sustainability awareness app"],
        tags: ["SolidJS", "TypeScript", "Go", "PostgreSQL", "Docker", "nginx", "Anubis", "Vite PWA"],
        p1: <>A gamified platform that helps users reduce their carbon footprint, built around an <strong style={{color:"#eee"}}>interactive virtual house</strong> they explore with an avatar. Real-life ecological actions visibly change the virtual environment.</>,
        p2: <>The app rests on three pillars: <strong style={{color:"#eee"}}>carbon evaluation</strong> (housing, food, transport, consumption); <strong style={{color:"#eee"}}>gamified engagement</strong> through educational mini-games (Trilogique, Light & Shadow, Eco-Grid); and <strong style={{color:"#eee"}}>social features</strong> (messaging, groups, leaderboard).</>,
        p3: <>Under the hood: JWT authentication, a REST API, offline mode through Service Workers, and a containerised deployment behind nginx and Anubis (bot protection).</>,
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "2026 · Équipe · 6 pers.",
        title: ["Éco App", "Sensibilisation au développement durable"],
        tags: ["SolidJS", "TypeScript", "Go", "PostgreSQL", "Docker", "nginx", "Anubis", "Vite PWA"],
        p1: <>Une plateforme ludique qui aide l'utilisateur à réduire son empreinte carbone, construite autour d'une <strong style={{color:"#eee"}}>maison virtuelle interactive</strong> qu'il explore avec un avatar. Ses actions écologiques réelles font évoluer visuellement l'environnement virtuel.</>,
        p2: <>L'application repose sur trois piliers : l'<strong style={{color:"#eee"}}>évaluation carbone</strong> (logement, alimentation, transport, consommation) ; l'<strong style={{color:"#eee"}}>engagement par le jeu</strong>, avec des mini-jeux pédagogiques (Trilogique, Light & Shadow, Eco-Grid) ; et une <strong style={{color:"#eee"}}>dimension sociale</strong> (messagerie, groupes, classement).</>,
        p3: <>Côté technique : authentification JWT, API REST, mode hors ligne grâce aux Service Workers et déploiement conteneurisé derrière nginx et Anubis (protection anti-bots).</>,
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page: { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    year: { color:"#2a9d8f", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title: { color:"#ffffff", marginTop:4, marginBottom:20, fontSize:26, lineHeight:1.3 },
    tag: { display:"inline-block", background:"rgba(42,157,143,0.18)", color:"#2a9d8f", border:"1px solid rgba(42,157,143,0.4)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:20 },
    bullet: { marginBottom:10 },
    hr: { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"28px 0" },
    hint: { color:"#8f9bbd", fontSize:12 },
    img: { width:"100%", maxWidth:580, borderRadius:6, margin:"16px 0", border:"1px solid rgba(255,255,255,0.08)" },
};

export default function EcoApp() {
    const { lang } = useLang();
    const t = T[lang];
    return (
        <div className="content-page" style={S.page}>
            <div style={S.year}>{t.meta}</div>
            <h1 style={S.title}>{t.title[0]}<br />{t.title[1]}</h1>
            <TagList tags={t.tags} tagStyle={S.tag} />
            <div style={S.section}>
                <p style={S.bullet}>{t.p1}</p>
                <p style={S.bullet}>{t.p2}</p>
                <p style={S.bullet}>{t.p3}</p>
            </div>
            <img src="/projects/EcoApp/EcoAppDemo.png" alt="Eco App demo" style={S.img} />
            <img src="/projects/EcoApp/Services.png"   alt="Services architecture" style={S.img} />
            <hr style={S.hr} />
            <a
                href={GITHUB_ECOAPP}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                    display: "inline-flex", alignItems: "center", gap: 8,
                    color: "#2a9d8f", fontSize: 13, textDecoration: "none",
                    background: "rgba(42,157,143,0.1)", border: "1px solid rgba(42,157,143,0.3)",
                    borderRadius: 6, padding: "7px 14px", marginBottom: 24,
                }}
            >
                <span style={{ fontWeight: 700 }}>⌥</span> github.com/Remigius2003/gl26_ecohome ↗
            </a>
            <br />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
