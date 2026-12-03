import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        meta: "2025 · Hope Seekers · Team · 3 people",
        title: ["Real-time multiplayer", "3D web game"],
        tags: ["React", "Next.js", "Three.js", "WebGL", "Go", "WebSocket", "Protobuf", "PostgreSQL", "Docker"],
        p1: <>A space exploration and conquest game inspired by <em>.io</em> games. The 3D scene is rendered in real time with <strong style={{color:"#eee"}}>Three.js / WebGL</strong>, and players are kept in sync through <strong style={{color:"#eee"}}>WebSockets and Protobuf</strong>.</>,
        p2: <>The project is split into four services, deployed with Docker Compose: <code style={{color:"#e76f51"}}>back_auths</code> (JWT authentication), <code style={{color:"#e76f51"}}>back_database</code> (PostgreSQL), <code style={{color:"#e76f51"}}>back_game</code> (real-time game logic in Go) and <code style={{color:"#e76f51"}}>front_game</code> (Next.js + Three.js).</>,
        p3: <>The backend is written in <strong style={{color:"#eee"}}>Go with Gin</strong>, chosen for its performance and low memory footprint. Air provides hot reload during development.</>,
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        meta: "2025 · Hope Seekers · Équipe · 3 pers.",
        title: ["Jeu web 3D", "multijoueur en temps réel"],
        tags: ["React", "Next.js", "Three.js", "WebGL", "Go", "WebSocket", "Protobuf", "PostgreSQL", "Docker"],
        p1: <>Un jeu d'exploration et de conquête spatiale inspiré des jeux <em>.io</em>. La scène 3D est rendue en temps réel avec <strong style={{color:"#eee"}}>Three.js / WebGL</strong>, et les joueurs sont synchronisés grâce aux <strong style={{color:"#eee"}}>WebSockets et à Protobuf</strong>.</>,
        p2: <>Le projet est découpé en quatre services, déployés avec Docker Compose : <code style={{color:"#e76f51"}}>back_auths</code> (authentification JWT), <code style={{color:"#e76f51"}}>back_database</code> (PostgreSQL), <code style={{color:"#e76f51"}}>back_game</code> (logique de jeu en temps réel, en Go) et <code style={{color:"#e76f51"}}>front_game</code> (Next.js + Three.js).</>,
        p3: <>Le backend est écrit en <strong style={{color:"#eee"}}>Go avec Gin</strong>, choisi pour ses performances et sa faible empreinte mémoire. Air assure le rechargement à chaud pendant le développement.</>,
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page: { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    year: { color:"#e76f51", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title: { color:"#ffffff", marginTop:4, marginBottom:20, fontSize:26, lineHeight:1.3 },
    tag: { display:"inline-block", background:"rgba(231,111,81,0.18)", color:"#e76f51", border:"1px solid rgba(231,111,81,0.4)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:20 },
    bullet: { marginBottom:10 },
    hr: { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"28px 0" },
    hint: { color:"#8f9bbd", fontSize:12 },
    img: { width:"100%", maxWidth:580, borderRadius:6, margin:"16px 0", border:"1px solid rgba(255,255,255,0.08)" },
};

export default function Game3D() {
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
            <img src="/projects/3DGame/spaceWar.png"  alt="Space War gameplay"      style={S.img} />
            <img src="/projects/3DGame/services.png"  alt="Services architecture"   style={S.img} />
            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
