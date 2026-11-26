import { useLang } from "../../context/LangContext";

const T = {
    en: {
        title: "My Views on AI",
        sub1: "Background",
        body1: [
            "I've worked with AI long enough to have opinions grounded in practice. I've built systems around it, integrated it into real workflows, and I use it in my day-to-day work, not just for experiments.",
            "I've tested a range of code assistants and generative models for images and 3D, enough to know where each one performs well and where it falls short. I don't rely on AI for everything, but it's a tool I know how to use and, more importantly, how to evaluate.",
        ],
        sub2: "Opinions",
        body2: [
            "AI is genuinely capable, and ignoring it in technical or creative work is a real disadvantage. The gap between people who use it well and those who don't is growing, and there is enough practical evidence to take that seriously.",
            'That said, using it well requires understanding what it actually does. Models don\'t "know" things in any real sense; they retrieve and generate from statistical patterns. RAG makes this concrete: the model pulls in relevant context and generates its answer from it. Once you understand that mechanism, you write prompts differently and stop treating the output as ground truth.',
            "I saw this firsthand when a classmate submitted AI-generated code without reading it, and it contained a security vulnerability. The model wasn't the problem: the prompt was vague and there was no review step. The AI produced exactly what it was asked for. The mistake was using it as a substitute for understanding rather than a complement to it.",
            "The environmental cost also deserves attention. Training large models is energy-intensive, and inference at scale adds up significantly. That isn't an argument against using AI, but it is an argument for using it deliberately: choosing the right model size for the task, avoiding unnecessary calls and preferring infrastructure that runs on cleaner energy. These are engineering trade-offs like any other.",
            "One issue doesn't get discussed enough: what happens to the information environment when generating content becomes almost free. Search results are already filling up with low-quality generated text, and it's getting harder to find work that someone actually wrote. Beyond that, the people whose work trained these models (writers, illustrators, musicians) now compete with output built on their own work, at a scale they can't match. These concerns aren't hypothetical; their effects are already measurable.",
        ],
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        title: "Mon regard sur l'IA",
        sub1: "Contexte",
        body1: [
            "Je travaille avec l'IA depuis assez longtemps pour avoir un avis ancré dans la pratique. J'ai construit des systèmes autour de ces outils, je les ai intégrés à des flux de travail réels et je m'en sers au quotidien, pas seulement pour expérimenter.",
            "J'ai testé plusieurs assistants de code et modèles génératifs d'images et de 3D, assez pour savoir où chacun excelle et où il atteint ses limites. Je ne m'appuie pas sur l'IA pour tout, mais c'est un outil que je sais utiliser et, surtout, évaluer.",
        ],
        sub2: "Opinions",
        body2: [
            "L'IA est réellement performante, et l'ignorer dans un travail technique ou créatif est un vrai handicap. L'écart entre ceux qui l'utilisent bien et les autres se creuse, et les constats concrets sont assez nombreux pour qu'on le prenne au sérieux.",
            "Cela dit, bien l'utiliser suppose de comprendre ce qu'elle fait réellement. Les modèles ne « savent » rien au sens propre : ils récupèrent et génèrent à partir de régularités statistiques. Le RAG rend cela concret : le modèle va chercher un contexte pertinent et génère sa réponse à partir de celui-ci. Une fois ce mécanisme compris, on formule ses requêtes autrement et on cesse de prendre le résultat pour une vérité.",
            "Je l'ai constaté directement : un camarade a rendu du code généré par IA sans le relire, et ce code contenait une faille de sécurité. Le modèle n'était pas en cause : la consigne était vague et il n'y avait aucune relecture. L'IA a produit exactement ce qu'on lui demandait. L'erreur a été de s'en servir comme d'un substitut à la compréhension plutôt que comme d'un complément.",
            "Le coût environnemental mérite aussi d'être pris en compte. Entraîner de grands modèles consomme beaucoup d'énergie, et l'inférence à grande échelle finit par peser lourd. Ce n'est pas un argument contre l'IA, mais un argument pour l'utiliser de façon réfléchie : choisir une taille de modèle adaptée à la tâche, éviter les appels inutiles et privilégier une infrastructure alimentée par une énergie plus propre. Ce sont des arbitrages d'ingénierie comme les autres.",
            "Un sujet trop peu abordé : ce que devient l'environnement informationnel quand produire du contenu ne coûte presque plus rien. Les résultats de recherche se remplissent déjà de textes générés de faible qualité, et il devient plus difficile de trouver un travail réellement écrit par quelqu'un. Par ailleurs, les personnes dont le travail a servi à entraîner ces modèles (écrivains, illustrateurs, musiciens) se retrouvent en concurrence avec des contenus construits sur leur propre travail, à une échelle qu'elles ne peuvent pas suivre. Ce ne sont pas des risques hypothétiques : leurs effets sont déjà mesurables.",
        ],
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const sectionStyle: React.CSSProperties = {
    marginBottom: 36,
};

const h2Style: React.CSSProperties = {
    color: "#a855f7",
    fontSize: 15,
    fontWeight: 700,
    letterSpacing: 3,
    textTransform: "uppercase",
    marginBottom: 16,
    marginTop: 0,
};

const pStyle: React.CSSProperties = {
    lineHeight: 1.85,
    color: "#bbb",
    marginBottom: 16,
    marginTop: 0,
};

export default function AIViews() {
    const { lang } = useLang();
    const c = T[lang as keyof typeof T] ?? T.en;

    return (
        <div
            className="content-page"
            style={{
                background: "#0d0d1a",
                color: "#ddd",
                minHeight: "100vh",
                padding: "48px 40px",
                fontFamily: "sans-serif",
                boxSizing: "border-box",
            }}
        >
            <h1
                style={{
                    color: "#a855f7",
                    marginTop: 0,
                    marginBottom: 8,
                    fontSize: 30,
                }}
            >
                {c.title}
            </h1>
            <div
                style={{
                    width: 48,
                    height: 3,
                    background: "#a855f7",
                    borderRadius: 2,
                    marginBottom: 40,
                    opacity: 0.7,
                }}
            />

            <div style={sectionStyle}>
                <h2 style={h2Style}>{c.sub1}</h2>
                {c.body1.map((p, i) => (
                    <p key={i} style={pStyle}>
                        {p}
                    </p>
                ))}
            </div>

            <hr
                style={{
                    border: "none",
                    borderTop: "1px solid rgba(168,85,247,0.15)",
                    margin: "32px 0",
                }}
            />

            <div style={sectionStyle}>
                <h2 style={h2Style}>{c.sub2}</h2>
                {c.body2.map((p, i) => (
                    <p key={i} style={pStyle}>
                        {p}
                    </p>
                ))}
            </div>

            <hr
                style={{
                    border: "none",
                    borderTop: "1px solid rgba(255,255,255,0.06)",
                    margin: "32px 0",
                }}
            />
            <p style={{ color: "#8f9bbd", fontSize: 13 }}>{c.hint}</p>
        </div>
    );
}
