// "My views on AI": a short personal essay (how I came to it, a bit of history, what it changes, how I use
// it, what I keep an eye on), followed by an alphabetical reference list. No inline citation markers: the
// text stays readable and the sources sit at the end. A paragraph starting with "**Word.**" gets that
// word in bold (used for the short list of concerns).
// French typography (non-breaking spaces before : ; ? ! % and inside « ») is applied by `nb`.
import type { CSSProperties } from "react";
import { useLang } from "../../context/LangContext";
import BackHint from "../../components/BackHint";

interface Reference {
    authors: string;
    year: string;
    title: string;
    venue: string;
    url?: string;
}

/** Sources behind the essay, listed alphabetically at render time. */
const REFS: readonly Reference[] = [
    { authors: "Turing, A. M.", year: "1950", title: "Computing Machinery and Intelligence", venue: "Mind, 59(236), 433–460", url: "https://doi.org/10.1093/mind/LIX.236.433" },
    { authors: "McCarthy, J., Minsky, M. L., Rochester, N., & Shannon, C. E.", year: "1955", title: "A Proposal for the Dartmouth Summer Research Project on Artificial Intelligence", venue: "Reprinted in AI Magazine, 27(4), 2006", url: "http://jmc.stanford.edu/articles/dartmouth/dartmouth.pdf" },
    { authors: "Rumelhart, D. E., Hinton, G. E., & Williams, R. J.", year: "1986", title: "Learning representations by back-propagating errors", venue: "Nature, 323, 533–536", url: "https://doi.org/10.1038/323533a0" },
    { authors: "Krizhevsky, A., Sutskever, I., & Hinton, G. E.", year: "2012", title: "ImageNet Classification with Deep Convolutional Neural Networks", venue: "Advances in Neural Information Processing Systems 25", url: "https://doi.org/10.1145/3065386" },
    { authors: "LeCun, Y., Bengio, Y., & Hinton, G.", year: "2015", title: "Deep learning", venue: "Nature, 521, 436–444", url: "https://doi.org/10.1038/nature14539" },
    { authors: "Sutton, R.", year: "2019", title: "The Bitter Lesson", venue: "Essay", url: "http://www.incompleteideas.net/IncIdeas/BitterLesson.html" },
    { authors: "Vaswani, A., et al.", year: "2017", title: "Attention Is All You Need", venue: "Advances in Neural Information Processing Systems 30", url: "https://arxiv.org/abs/1706.03762" },
    { authors: "Kaplan, J., et al.", year: "2020", title: "Scaling Laws for Neural Language Models", venue: "arXiv:2001.08361", url: "https://arxiv.org/abs/2001.08361" },
    { authors: "Ouyang, L., et al.", year: "2022", title: "Training language models to follow instructions with human feedback", venue: "Advances in Neural Information Processing Systems 35", url: "https://arxiv.org/abs/2203.02155" },
    { authors: "Royal Swedish Academy of Sciences", year: "2024", title: "The Nobel Prize in Physics 2024", venue: "NobelPrize.org", url: "https://www.nobelprize.org/prizes/physics/2024/summary/" },
    { authors: "Royal Swedish Academy of Sciences", year: "2024", title: "The Nobel Prize in Chemistry 2024", venue: "NobelPrize.org", url: "https://www.nobelprize.org/prizes/chemistry/2024/summary/" },
    { authors: "Jumper, J., et al.", year: "2021", title: "Highly accurate protein structure prediction with AlphaFold", venue: "Nature, 596, 583–589", url: "https://doi.org/10.1038/s41586-021-03819-2" },
    { authors: "Peng, S., Kalliamvakou, E., Cihon, P., & Demirer, M.", year: "2023", title: "The Impact of AI on Developer Productivity: Evidence from GitHub Copilot", venue: "arXiv:2302.06590", url: "https://arxiv.org/abs/2302.06590" },
    { authors: "Brynjolfsson, E., Li, D., & Raymond, L.", year: "2025", title: "Generative AI at Work", venue: "The Quarterly Journal of Economics, 140(2), 889–942", url: "https://www.nber.org/papers/w31161" },
    { authors: "Lewis, P., et al.", year: "2020", title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks", venue: "Advances in Neural Information Processing Systems 33", url: "https://arxiv.org/abs/2005.11401" },
    { authors: "Yao, S., et al.", year: "2023", title: "ReAct: Synergizing Reasoning and Acting in Language Models", venue: "International Conference on Learning Representations (ICLR)", url: "https://arxiv.org/abs/2210.03629" },
    { authors: "Dell'Acqua, F., et al.", year: "2025", title: "Navigating the Jagged Technological Frontier: Field Experimental Evidence of the Effects of Artificial Intelligence on Knowledge Worker Productivity and Quality", venue: "Organization Science (Harvard Business School working paper, 2023)", url: "https://doi.org/10.2139/ssrn.4573321" },
    { authors: "Bender, E. M., Gebru, T., McMillan-Major, A., & Shmitchell, S.", year: "2021", title: "On the Dangers of Stochastic Parrots: Can Language Models Be Too Big?", venue: "Proceedings of ACM FAccT '21", url: "https://doi.org/10.1145/3442188.3445922" },
    { authors: "Mollick, E.", year: "2024", title: "Co-Intelligence: Living and Working with AI", venue: "Portfolio / Penguin" },
    { authors: "Strubell, E., Ganesh, A., & McCallum, A.", year: "2019", title: "Energy and Policy Considerations for Deep Learning in NLP", venue: "Proceedings of ACL 2019", url: "https://arxiv.org/abs/1906.02243" },
    { authors: "Luccioni, A. S., Jernite, Y., & Strubell, E.", year: "2024", title: "Power Hungry Processing: Watts Driving the Cost of AI Deployment?", venue: "Proceedings of ACM FAccT '24", url: "https://arxiv.org/abs/2311.16863" },
    { authors: "Shumailov, I., et al.", year: "2024", title: "AI models collapse when trained on recursively generated data", venue: "Nature, 631, 755–759", url: "https://doi.org/10.1038/s41586-024-07566-y" },
    { authors: "European Parliament and Council", year: "2024", title: "Regulation (EU) 2024/1689 laying down harmonised rules on artificial intelligence (Artificial Intelligence Act)", venue: "Official Journal of the European Union", url: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj" },
];

const SORTED_REFS = [...REFS].sort((a, b) => a.authors.localeCompare(b.authors, "en") || a.title.localeCompare(b.title, "en"));

/** Books in French for further reading. */
const FURTHER: readonly Reference[] = [
    { authors: "LeCun, Y.", year: "2019", title: "Quand la machine apprend : la révolution des neurones artificiels et de l'apprentissage profond", venue: "Odile Jacob" },
    { authors: "Villani, C., et al.", year: "2018", title: "Donner un sens à l'intelligence artificielle : pour une stratégie nationale et européenne", venue: "Rapport au Premier ministre" },
];

interface Section {
    h: string;
    ps: readonly string[];
}

interface Copy {
    title: string;
    lead: string;
    sections: readonly Section[];
    closing: string;
    refs: string;
    further: string;
    hint: string;
}

/** French typography: non-breaking spaces before : ; ? ! % » and after «. */
const nb = (s: string): string => s.replace(/ ([:;?!%»])/g, " $1").replace(/« /g, "« ");
const frCopy = (c: Copy): Copy => ({
    ...c,
    lead: nb(c.lead),
    sections: c.sections.map((s) => ({ h: s.h, ps: s.ps.map(nb) })),
    closing: nb(c.closing),
    refs: nb(c.refs),
    further: nb(c.further),
});

const T: Record<"en" | "fr", Copy> = {
    en: {
        title: "My views on AI",
        lead: "In just a few years, AI went from a research topic to a tool I use every day. I build with it, I have presented it to my colleagues, and it still manages to surprise me. Here is what I have taken from it so far.",
        sections: [
            {
                h: "How I got into it",
                ps: [
                    "I first worked on AI during my studies, on language understanding: models trained in English, tested in French. It showed me that these models can be impressive and fragile at the same time. Then ChatGPT came out at the end of 2022, and what had been a niche subject became something everyone around me used.",
                    "In my end-of-studies internship I moved from studying AI to building with it. I connected an internal application to a secure generative-AI platform, looked at whether an assistant that searches internal documents was feasible, and presented Copilot to my colleagues. Along the way I have tried more code assistants and image and 3D generators than I can count, mostly to find out where they break.",
                ],
            },
            {
                h: "A bit of history",
                ps: [
                    "The idea is older than most people think. In 1950, Alan Turing asked whether machines can think, and in 1956 a summer workshop at Dartmouth gave the field its name. For decades, AI meant rules written by hand: clever in narrow cases, lost as soon as reality got messy.",
                    "Things changed when we stopped telling machines what to do and let them learn from examples instead. Neural networks had been around for a long time, but they needed a lot of data and computing power. Once both were there, around 2012, deep learning took over image recognition, then speech, then translation. Richard Sutton calls this the “bitter lesson”: methods that learn and grow with computing power end up beating the knowledge experts carefully wrote in by hand.",
                    "In 2017 came the transformer, the architecture behind today's language models. Researchers noticed that bigger models got better in a predictable way, so they kept making them bigger, then taught them to follow instructions: that is how we got the assistants we use today. In 2024, the Nobel prize in physics went to John Hopfield and Geoffrey Hinton for their early work on neural networks. Not bad for a field that went through several “AI winters”, when almost nobody believed in it any more.",
                ],
            },
            {
                h: "What it changes",
                ps: [
                    "Science is where it impresses me most. AlphaFold predicts the 3D shape of a protein from its sequence, a puzzle biologists had been working on for fifty years, and its creators shared the 2024 Nobel prize in chemistry.",
                    "For everyday work, the first serious studies are in, and they mostly agree: AI saves time, especially for beginners. Developers using Copilot finished a programming task in a little under half the time, and in a customer-support centre, the least experienced agents were the ones who improved the most.",
                    "What changed the most for me is that models no longer have to answer from memory alone. They can first look things up in your own documents (this is called RAG, and it is what I studied during my internship), and they can use tools: run code, query a database, call a service. That is when a chatbot becomes an assistant that does part of the job.",
                ],
            },
            {
                h: "How I use it",
                ps: [
                    "AI is brilliant at some tasks and surprisingly bad at others that look just as easy. Researchers who followed consultants working with GPT-4 called this a “jagged frontier”: on tasks inside it, the consultants were faster and better; on a task just outside it, they did worse than colleagues working without AI. Most of the skill is knowing which side of the line you are on.",
                    "It helps to remember what a model really does: it predicts the most plausible next words, based on patterns in the text it was trained on. It does not “know” anything the way we do. So I give it context, I ask precise questions, and I never take its answer as the truth by default.",
                    "I saw why that matters when a classmate handed in AI-generated code without reading it, and it had a security flaw. The AI had done exactly what it was asked; the problem was that nobody checked. Ethan Mollick suggests treating it like a co-worker: fast and tireless, but sometimes confidently wrong. My own rule is simple: I only ship code I understand, whoever wrote it.",
                ],
            },
            {
                h: "What I keep an eye on",
                ps: [
                    "Before the year 2000, many programs stored years with two digits, and people feared that computers everywhere would fail when “99” turned into “00”. Midnight came, almost nothing happened, and many concluded that the millennium bug had been hype. In fact, nothing happened because thousands of engineers had spent years checking and fixing code. That is the attitude I want to have with AI: no panic, no denial, just the patient work that keeps the risks small.",
                    "**Energy.** Large models use a lot of electricity, and general-purpose ones use far more per task than small models built for that task. As an engineer, the answer is simple: use the smallest model that does the job, and do not call it when you do not need to.",
                    "**Trust.** Generated text costs almost nothing, so the web is filling up with it, and models trained on generated content even get worse over time. That is one more reason to value work made by people, starting with the writers, artists and musicians whose work trained these models in the first place.",
                    "**Rules.** Europe adopted the AI Act in 2024, with stricter rules for riskier uses. I think it is the right idea: the question is no longer whether to use AI, but how.",
                ],
            },
        ],
        closing: "AI is the most powerful tool I have learnt to use. My job as an engineer is to know when to trust it, when to check it, and when not to use it at all.",
        refs: "References",
        further: "Further reading (in French)",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: frCopy({
        title: "Mon regard sur l'IA",
        lead: "En quelques années, l'IA est passée du sujet de recherche à un outil que j'utilise tous les jours. Je construis avec, je l'ai présentée à mes collègues, et elle arrive encore à me surprendre. Voici ce que j'en retiens pour l'instant.",
        sections: [
            {
                h: "Comment j'y suis venu",
                ps: [
                    "J'ai d'abord travaillé sur l'IA pendant mes études, sur la compréhension du langage : des modèles entraînés en anglais, testés en français. J'y ai vu que ces modèles pouvaient être à la fois impressionnants et fragiles. Puis ChatGPT est sorti fin 2022, et ce qui était un sujet de niche est devenu un outil que tout le monde autour de moi utilisait.",
                    "Pendant mon stage de fin d'études, je suis passé de l'étude à la pratique. J'ai connecté une application interne à une plateforme d'IA générative sécurisée, étudié la faisabilité d'un assistant capable de chercher dans des documents internes, et présenté Copilot à mes collègues. En parallèle, j'ai essayé plus d'assistants de code et de générateurs d'images et de 3D que je ne saurais en compter, surtout pour voir où ils atteignent leurs limites.",
                ],
            },
            {
                h: "Un peu d'histoire",
                ps: [
                    "L'idée est plus ancienne qu'on ne le croit. En 1950, Alan Turing se demandait si les machines peuvent penser, et en 1956 un atelier d'été à Dartmouth donnait son nom au domaine. Pendant des décennies, l'IA a surtout consisté à écrire des règles à la main : habile dans des cas précis, perdue dès que la réalité devenait compliquée.",
                    "Tout a changé quand on a arrêté de dire aux machines quoi faire pour les laisser apprendre à partir d'exemples. Les réseaux de neurones existaient depuis longtemps, mais il leur fallait beaucoup de données et de puissance de calcul. Quand les deux ont été réunis, vers 2012, l'apprentissage profond s'est imposé en reconnaissance d'images, puis de la parole, puis en traduction. Richard Sutton appelle ça la « leçon amère » : les méthodes qui apprennent et profitent de la puissance de calcul finissent par battre les connaissances que les experts avaient patiemment codées à la main.",
                    "En 2017 est arrivé le Transformer, l'architecture derrière les modèles de langage actuels. Les chercheurs ont constaté que plus ces modèles étaient grands, meilleurs ils étaient, de façon prévisible. Ils ont donc continué à les agrandir, puis leur ont appris à suivre des instructions : c'est ainsi que sont nés les assistants que l'on utilise aujourd'hui. En 2024, le prix Nobel de physique a récompensé John Hopfield et Geoffrey Hinton pour leurs travaux pionniers sur les réseaux de neurones. Pas mal pour un domaine qui a traversé plusieurs « hivers de l'IA », ces périodes où presque plus personne n'y croyait.",
                ],
            },
            {
                h: "Ce que ça change",
                ps: [
                    "C'est en science qu'elle m'impressionne le plus. AlphaFold prédit la forme 3D d'une protéine à partir de sa séquence, une énigme sur laquelle les biologistes travaillaient depuis cinquante ans, et ses créateurs ont partagé le prix Nobel de chimie 2024.",
                    "Pour le travail de tous les jours, les premières études sérieuses sont là, et elles vont plutôt dans le même sens : l'IA fait gagner du temps, surtout aux débutants. Avec Copilot, des développeurs ont terminé une tâche de programmation en un peu moins de la moitié du temps, et dans un centre de support client, ce sont les agents les moins expérimentés qui ont le plus progressé.",
                    "Ce qui a le plus changé pour moi, c'est que les modèles n'ont plus à répondre uniquement de mémoire. Ils peuvent d'abord chercher dans vos propres documents (on parle de RAG, c'est ce que j'ai étudié pendant mon stage) et utiliser des outils : exécuter du code, interroger une base de données, appeler un service. C'est là qu'un chatbot devient un assistant qui fait une partie du travail.",
                ],
            },
            {
                h: "Comment je m'en sers",
                ps: [
                    "L'IA est brillante sur certaines tâches et étonnamment mauvaise sur d'autres qui semblent tout aussi simples. Des chercheurs qui ont suivi des consultants travaillant avec GPT-4 parlent d'une « frontière en dents de scie » : sur les tâches en deçà, les consultants allaient plus vite et faisaient mieux ; sur une tâche juste au-delà, ils faisaient moins bien que leurs collègues sans IA. L'essentiel du savoir-faire, c'est de savoir de quel côté de la ligne on se trouve.",
                    "Il est utile de se rappeler ce que fait vraiment un modèle : il prédit les mots les plus plausibles, d'après les régularités des textes sur lesquels il a été entraîné. Il ne « sait » rien comme nous le savons. Alors je lui donne du contexte, je pose des questions précises, et je ne prends jamais sa réponse pour la vérité par défaut.",
                    "J'ai compris pourquoi c'est important le jour où un camarade a rendu du code généré par IA sans le relire : il contenait une faille de sécurité. L'IA avait fait exactement ce qu'on lui demandait ; le problème, c'est que personne n'avait vérifié. Ethan Mollick propose de la traiter comme un collègue : rapide et infatigable, mais parfois sûr de lui à tort. Ma règle à moi est simple : je ne livre que du code que je comprends, peu importe qui l'a écrit.",
                ],
            },
            {
                h: "Ce que je surveille",
                ps: [
                    "Avant l'an 2000, beaucoup de programmes stockaient l'année sur deux chiffres, et l'on craignait que les ordinateurs du monde entier tombent en panne quand « 99 » deviendrait « 00 ». Minuit est passé, presque rien ne s'est produit, et beaucoup en ont conclu que le bug de l'an 2000 n'était qu'un fantasme. En réalité, rien ne s'est produit parce que des milliers d'ingénieurs avaient passé des années à vérifier et corriger du code. C'est l'attitude que je veux avoir avec l'IA : ni panique ni déni, mais le travail patient qui garde les risques sous contrôle.",
                    "**L'énergie.** Les grands modèles consomment beaucoup d'électricité, et les modèles généralistes bien plus par tâche que de petits modèles conçus pour cette tâche. En tant qu'ingénieur, la réponse est simple : le plus petit modèle qui fait l'affaire, et pas d'appel quand on n'en a pas besoin.",
                    "**La confiance.** Le texte généré ne coûte presque rien, alors le web s'en remplit, et les modèles entraînés sur du contenu généré finissent même par se dégrader. Raison de plus pour valoriser le travail fait par des personnes, à commencer par les écrivains, artistes et musiciens dont les œuvres ont servi à entraîner ces modèles.",
                    "**Les règles.** L'Europe a adopté l'AI Act en 2024, avec des règles plus strictes pour les usages les plus risqués. Je pense que c'est la bonne idée : la question n'est plus de savoir s'il faut utiliser l'IA, mais comment.",
                ],
            },
        ],
        closing: "L'IA est l'outil le plus puissant que j'aie appris à utiliser. Mon métier d'ingénieur, c'est de savoir quand lui faire confiance, quand la vérifier et quand ne pas l'utiliser du tout.",
        refs: "Références",
        further: "Pour aller plus loin (en français)",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    }),
};

const ACCENT = "#a855f7";

const sectionStyle: CSSProperties = { marginBottom: 32 };
const h2Style: CSSProperties = { color: ACCENT, fontSize: 15, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase", marginBottom: 16, marginTop: 0 };
const pStyle: CSSProperties = { lineHeight: 1.85, color: "#bbb", marginBottom: 16, marginTop: 0 };
const refItem: CSSProperties = { color: "#9aa0b4", fontSize: 13, lineHeight: 1.6, marginBottom: 8 };
const linkStyle: CSSProperties = { color: "#c4a5ff", wordBreak: "break-word" };

/** "**Energy.** text" -> bold lead word + text; anything else is plain. */
function Paragraph({ text }: { text: string }) {
    const m = /^\*\*(.+?)\*\*\s*/.exec(text);
    if (!m) return <p style={pStyle}>{text}</p>;
    return (
        <p style={pStyle}>
            <strong style={{ color: "#e4dcff" }}>{m[1]}</strong> {text.slice(m[0].length)}
        </p>
    );
}

function RefLine({ r }: { r: Reference }) {
    return (
        <>
            {r.authors} ({r.year}). <em style={{ color: "#c9cddb" }}>{r.title}</em>. {r.venue}.
            {r.url && (
                <>
                    {" "}
                    <a href={r.url} target="_blank" rel="noopener noreferrer" style={linkStyle}>
                        {r.url.replace(/^https?:\/\//, "")}
                    </a>
                </>
            )}
        </>
    );
}

export default function AIViews() {
    const { lang } = useLang();
    const c = T[lang as keyof typeof T] ?? T.en;

    return (
        <div className="content-page" style={{ background: "#0d0d1a", color: "#ddd", minHeight: "100vh", padding: "48px 40px", fontFamily: "sans-serif", boxSizing: "border-box" }}>
            <h1 style={{ color: ACCENT, marginTop: 0, marginBottom: 8, fontSize: 30 }}>{c.title}</h1>
            <div style={{ width: 48, height: 3, background: ACCENT, borderRadius: 2, marginBottom: 28, opacity: 0.7 }} />
            <p style={{ ...pStyle, color: "#d6d6e4", fontSize: 17, marginBottom: 36 }}>{c.lead}</p>

            {c.sections.map((s) => (
                <section key={s.h} style={sectionStyle}>
                    <h2 style={h2Style}>{s.h}</h2>
                    {s.ps.map((p, i) => (
                        <Paragraph key={i} text={p} />
                    ))}
                </section>
            ))}

            <p style={{ ...pStyle, color: "#e4dcff", fontStyle: "italic", borderLeft: `3px solid ${ACCENT}`, paddingLeft: 16 }}>{c.closing}</p>

            <hr style={{ border: "none", borderTop: "1px solid rgba(168,85,247,0.15)", margin: "32px 0" }} />

            {/* data-kb-skip: the AI guide's knowledge base keeps the essay, not the bibliography. */}
            <section data-kb-skip="">
                <h2 style={h2Style}>{c.refs}</h2>
                <ul style={{ paddingLeft: 22, margin: 0 }}>
                    {SORTED_REFS.map((r) => (
                        <li key={r.title} style={refItem}>
                            <RefLine r={r} />
                        </li>
                    ))}
                </ul>
                <h3 style={{ ...h2Style, fontSize: 12, marginTop: 24, marginBottom: 10 }}>{c.further}</h3>
                <ul style={{ paddingLeft: 22, margin: 0 }}>
                    {FURTHER.map((r) => (
                        <li key={r.title} style={refItem}>
                            <RefLine r={r} />
                        </li>
                    ))}
                </ul>
            </section>

            <hr style={{ border: "none", borderTop: "1px solid rgba(255,255,255,0.06)", margin: "32px 0" }} />
            <BackHint style={{ color: "#8f9bbd", fontSize: 13 }}>{c.hint}</BackHint>
        </div>
    );
}
