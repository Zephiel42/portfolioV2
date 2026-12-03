import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        year: "2025",
        title: "Cybersecurity Audit Report — hacknet.htb",
        tags: ["CTF / Pentest", "Nmap", "ffuf", "SSTI", "RCE", "GPG", "Python", "Kali Linux"],
        p1: <>Full penetration test of the HackTheBox machine <strong style={{color:"#eee"}}>hacknet.htb</strong>, carried out as a team of three. We went from initial reconnaissance to root access, and the report ends with four remediation recommendations.</>,
        p2: <>We began with active reconnaissance, using Nmap scans and directory enumeration with ffuf. This revealed a <strong style={{color:"#e05c6a"}}>Django template injection (SSTI)</strong>, which we used to extract the credentials of every user.</>,
        p3: <>A <strong style={{color:"#e05c6a"}}>FileBasedCache RCE</strong> through pickle deserialisation then gave us access to the <em>sandy</em> account. For root, we brute-forced the GPG private key with John and used it to decrypt the SQL backups.</>,
        rec: "Key recommendations:",
        r1: "Disable dynamic template rendering from untrusted user input.",
        r2: "Replace FileBasedCache with Redis and disable pickle serialisation.",
        r3: "Keep GPG keys off the server and encrypt backups with external keys.",
        r4: "Restrict access to media files and validate uploads by their binary signature (python-magic).",
        team: "Polytech Paris-Saclay · ET5 IIM · Team: Antonin Djouder-Fey, Matys Grangaud, Rémi Giuseppi",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        year: "2025",
        title: "Rapport d'audit de cybersécurité — hacknet.htb",
        tags: ["CTF / Pentest", "Nmap", "ffuf", "SSTI", "RCE", "GPG", "Python", "Kali Linux"],
        p1: <>Test d'intrusion complet de la machine HackTheBox <strong style={{color:"#eee"}}>hacknet.htb</strong>, mené en équipe de trois. Nous sommes allés de la reconnaissance initiale jusqu'à l'accès root, et le rapport se conclut par quatre recommandations de remédiation.</>,
        p2: <>Nous avons commencé par une reconnaissance active, à l'aide de scans Nmap et d'une énumération des répertoires avec ffuf. Cette phase a révélé une <strong style={{color:"#e05c6a"}}>injection de templates Django (SSTI)</strong>, qui nous a permis d'extraire les identifiants de tous les utilisateurs.</>,
        p3: <>Une <strong style={{color:"#e05c6a"}}>RCE sur FileBasedCache</strong>, par désérialisation pickle, nous a ensuite donné accès au compte <em>sandy</em>. Pour obtenir les droits root, nous avons cassé la clé privée GPG par force brute avec John, puis l'avons utilisée pour déchiffrer les sauvegardes SQL.</>,
        rec: "Recommandations principales :",
        r1: "Désactiver le rendu dynamique de templates à partir d'entrées utilisateur non fiables.",
        r2: "Remplacer FileBasedCache par Redis et désactiver la sérialisation pickle.",
        r3: "Conserver les clés GPG hors du serveur et chiffrer les sauvegardes avec des clés externes.",
        r4: "Restreindre l'accès aux fichiers médias et valider les fichiers envoyés par leur signature binaire (python-magic).",
        team: "Polytech Paris-Saclay · ET5 IIM · Équipe : Antonin Djouder-Fey, Matys Grangaud, Rémi Giuseppi",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const S = {
    page: { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    year: { color:"#c1121f", fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title: { color:"#ffffff", marginTop:4, marginBottom:20, fontSize:26, lineHeight:1.3 },
    tag: { display:"inline-block", background:"rgba(193,18,31,0.18)", color:"#e05c6a", border:"1px solid rgba(193,18,31,0.45)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:20 },
    bullet: { marginBottom:10 },
    hr: { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"28px 0" },
    hint: { color:"#8f9bbd", fontSize:12 },
    team: { color:"#888", fontSize:13, marginTop:28, fontStyle:"italic" as const },
};

export default function Cybersec() {
    const { lang } = useLang();
    const t = T[lang];
    return (
        <div className="content-page" style={S.page}>
            <div style={S.year}>{t.year}</div>
            <h1 style={S.title}>{t.title}</h1>
            <TagList tags={t.tags} tagStyle={S.tag} />
            <div style={S.section}>
                <p style={S.bullet}>{t.p1}</p>
                <p style={S.bullet}>{t.p2}</p>
                <p style={S.bullet}>{t.p3}</p>
            </div>
            <hr style={S.hr} />
            <div style={S.section}>
                <p><strong style={{color:"#ddd"}}>{t.rec}</strong></p>
                <p style={S.bullet}>{t.r1}</p>
                <p style={S.bullet}>{t.r2}</p>
                <p style={S.bullet}>{t.r3}</p>
                <p style={S.bullet}>{t.r4}</p>
            </div>
            <p style={S.team}>{t.team}</p>
            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
