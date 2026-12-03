import { useLang } from "../../context/LangContext";
import TagList from "../../components/TagList";
import BackHint from "../../components/BackHint";

const T = {
    en: {
        year: "2025",
        title: "Multilingual NLU — Intent Detection & Slot Filling",
        tags: ["NLP", "Zero-shot", "XLM-RoBERTa", "FastText", "GRU", "Transformer", "PyTorch", "BIO tagging"],
        intro: <>Research project in <strong style={{color:"#eee"}}>Natural Language Understanding (NLU)</strong>: a zero-shot multilingual system that handles intent detection and slot filling jointly. It was trained on English only and evaluated on French, with no French training data at all. We compared three models; the best, a bidirectional GRU, reached a slot F1 of 0.88 and an intent F1 of 0.64.</>,
        problemTitle: "Problem",
        problem: "Most NLU systems need a large annotated dataset for every language they support, which makes multilingual coverage expensive. Zero-shot transfer avoids this: the model is trained on one resource-rich language (English), then evaluated directly on another (French). The challenge is to learn representations that carry over from one language to the other, while still benefiting from solving the intent and slot tasks together.",
        dataTitle: "Data — MASSIVE NLU corpus",
        data: "Each language file holds more than 16,000 utterances. Each one comes with an intent label, an annotated version (Annot_utt, which carries the slot tags), a scenario and judgement metadata. We kept only the intent and Annot_utt fields for training.",
        bioTitle: "BIO alignment strategy",
        bio: <>Slot filling is framed as sequence labelling: each token is tagged <strong style={{color:"#eee"}}>B-slot</strong> (beginning), <strong style={{color:"#eee"}}>I-slot</strong> (inside) or <strong style={{color:"#eee"}}>O</strong> (outside). Multilingual transformer tokenisers (WordPiece / BPE) split words into sub-tokens, so word-level slot annotations have to be aligned with token-level inputs. Aligning on word boundaries breaks on sub-tokens such as "9h30" → ["9", "##h", "30"], so we aligned on character offsets in the original utterance instead. This keeps the alignment robust whatever the language or tokenisation scheme.</>,
        modelsTitle: "Models",
        m1title: "Transformer + XLM-RoBERTa (BIO)",
        m1: "A shared encoder (XLM-RoBERTa-base, pretrained on 100 languages) with two independent heads: intent from the CLS token, slots from the per-token representations. Both tasks are trained together with a joint cross-entropy loss. To respect the zero-shot setup, training used English data only. Our hardware limited us to a single epoch, and it shows in the results: 77% intent accuracy and a slot F1 of 0.34.",
        m2title: "Transformer + FastText",
        m2: "A lighter approach: a small transformer (8.2M parameters, two attention heads) on top of FastText embeddings. We started with 250 dimensions and cut them to 100 to reduce overfitting, and used class weights to offset the heavy imbalance in slot labels (most tokens are simply O). Slot F1 reached 0.80, but intent F1 was only 0.23, far below the GRU's 0.64.",
        m3title: "GRU + FastText",
        m3: "A bidirectional GRU (3.12M parameters, 100-dimensional FastText embeddings, dropout 0.1). Reading the sequence in both directions gives every token its full left and right context. Both heads share the same encoder: intent comes from the final hidden state, slots from the per-token hidden states. This turned out to be our best model, with an intent F1 of 0.64 and a slot F1 of 0.88.",
        resultsTitle: "Results summary",
        thModel: "Model",
        thIntent: "Intent F1",
        thSlot: "Slot F1",
        results: [
            { model: "Transformer + XLM-RoBERTa (1 epoch)", intentF1: "—",    slotF1: "0.34", note: "77% intent accuracy · hardware-limited" },
            { model: "Transformer + FastText",              intentF1: "0.23", slotF1: "0.80", note: "" },
            { model: "GRU + FastText",                      intentF1: "0.64", slotF1: "0.88", note: "Best overall" },
        ],
        team: "Polytech Paris-Saclay · ET5 IIM · Team: Antonin Djouder-Fey, Matys Grangaud",
        hint: "← Close this panel to return to the portfolio.",
    },
    fr: {
        year: "2025",
        title: "NLU multilingue — détection d'intention et remplissage de slots",
        tags: ["TAL", "Zero-shot", "XLM-RoBERTa", "FastText", "GRU", "Transformer", "PyTorch", "Étiquetage BIO"],
        intro: <>Projet de recherche en <strong style={{color:"#eee"}}>compréhension du langage naturel (NLU)</strong> : un système multilingue zero-shot qui traite conjointement la détection d'intention et le remplissage de slots. Il a été entraîné uniquement sur l'anglais et évalué sur le français, sans aucune donnée d'entraînement en français. Nous avons comparé trois modèles ; le meilleur, un GRU bidirectionnel, a atteint un F1 de 0,88 sur les slots et de 0,64 sur l'intention.</>,
        problemTitle: "Problème",
        problem: "La plupart des systèmes NLU demandent un grand jeu de données annotées pour chaque langue prise en charge, ce qui rend la couverture multilingue coûteuse. Le transfert zero-shot contourne ce problème : le modèle est entraîné sur une langue riche en ressources (l'anglais), puis évalué directement sur une autre (le français). Toute la difficulté est d'apprendre des représentations qui se transfèrent d'une langue à l'autre, tout en tirant parti de la résolution conjointe des tâches d'intention et de slots.",
        dataTitle: "Données — corpus MASSIVE NLU",
        data: "Chaque fichier de langue contient plus de 16 000 énoncés. Chacun comporte une étiquette d'intention, une version annotée (Annot_utt, qui porte les étiquettes de slots), un scénario et des métadonnées de jugement. Nous n'avons conservé que le champ d'intention et le champ Annot_utt pour l'entraînement.",
        bioTitle: "Stratégie d'alignement BIO",
        bio: <>Le remplissage de slots est traité comme un étiquetage de séquence : chaque token reçoit l'étiquette <strong style={{color:"#eee"}}>B-slot</strong> (début), <strong style={{color:"#eee"}}>I-slot</strong> (continuation) ou <strong style={{color:"#eee"}}>O</strong> (hors entité). Les tokeniseurs des transformers multilingues (WordPiece / BPE) découpent les mots en sous-tokens : il faut donc aligner les annotations, faites au niveau des mots, sur les entrées, découpées au niveau des tokens. Comme un alignement sur les frontières de mots échoue sur des sous-tokens tels que « 9h30 » → ["9", "##h", "30"], nous avons aligné sur les positions des caractères (offsets) dans l'énoncé original. L'alignement reste ainsi robuste, quels que soient la langue et le schéma de tokenisation.</>,
        modelsTitle: "Modèles",
        m1title: "Transformer + XLM-RoBERTa (BIO)",
        m1: "Un encodeur partagé (XLM-RoBERTa-base, pré-entraîné sur 100 langues) avec deux têtes indépendantes : l'intention à partir du token CLS, les slots à partir des représentations de chaque token. Les deux tâches sont entraînées ensemble avec une perte d'entropie croisée conjointe. Pour respecter le cadre zero-shot, l'entraînement s'est fait uniquement sur des données en anglais. Notre matériel nous a limités à une seule epoch, et cela se voit dans les résultats : 77 % d'exactitude sur l'intention et un F1 de 0,34 sur les slots.",
        m2title: "Transformer + FastText",
        m2: "Une approche plus légère : un petit transformer (8,2 M de paramètres, deux têtes d'attention) sur des embeddings FastText. Nous sommes partis de 250 dimensions avant de descendre à 100 pour limiter le surapprentissage, et nous avons appliqué des poids de classe pour compenser le fort déséquilibre des étiquettes de slots (la plupart des tokens sont simplement des O). Le F1 sur les slots a atteint 0,80, mais le F1 sur l'intention n'était que de 0,23, loin des 0,64 du GRU.",
        m3title: "GRU + FastText",
        m3: "Un GRU bidirectionnel (3,12 M de paramètres, embeddings FastText de 100 dimensions, dropout de 0,1). Lire la séquence dans les deux sens donne à chaque token tout son contexte, à gauche comme à droite. Les deux têtes partagent le même encodeur : l'intention vient de l'état caché final, les slots des états cachés de chaque token. C'est ce modèle qui a donné nos meilleurs résultats, avec un F1 de 0,64 sur l'intention et de 0,88 sur les slots.",
        resultsTitle: "Synthèse des résultats",
        thModel: "Modèle",
        thIntent: "F1 intention",
        thSlot: "F1 slots",
        results: [
            { model: "Transformer + XLM-RoBERTa (1 epoch)", intentF1: "—",    slotF1: "0,34", note: "77 % d'exactitude sur l'intention · limité par le matériel" },
            { model: "Transformer + FastText",              intentF1: "0,23", slotF1: "0,80", note: "" },
            { model: "GRU + FastText",                      intentF1: "0,64", slotF1: "0,88", note: "Meilleur modèle" },
        ],
        team: "Polytech Paris-Saclay · ET5 IIM · Équipe : Antonin Djouder-Fey, Matys Grangaud",
        hint: "← Fermez ce panneau pour revenir au portfolio.",
    },
};

const ACCENT = "#7b2ff7";

const S = {
    page:    { background:"#0d0d1a", color:"#ddd", minHeight:"100vh", padding:"40px 36px", fontFamily:"sans-serif", boxSizing:"border-box" as const },
    year:    { color:ACCENT, fontWeight:600, fontSize:13, letterSpacing:1, textTransform:"uppercase" as const, marginBottom:6 },
    title:   { color:"#ffffff", marginTop:4, marginBottom:20, fontSize:26, lineHeight:1.3 },
    tag:     { display:"inline-block", background:"rgba(123,47,247,0.15)", color:"#b57bff", border:"1px solid rgba(123,47,247,0.4)", borderRadius:4, padding:"3px 10px", fontSize:12, marginRight:6, marginBottom:6 },
    h2:      { color:"#b57bff", fontSize:13, fontWeight:700, letterSpacing:2, textTransform:"uppercase" as const, marginBottom:10, marginTop:0 },
    section: { color:"#aaa", lineHeight:1.85, marginTop:0 },
    p:       { marginBottom:12, marginTop:0 },
    hr:      { border:"none", borderTop:"1px solid rgba(255,255,255,0.07)", margin:"26px 0" },
    hint:    { color:"#8f9bbd", fontSize:12 },
    team:    { color:"#888", fontSize:13, fontStyle:"italic" as const },
};

export default function NLU() {
    const { lang } = useLang();
    const t = T[lang as keyof typeof T] ?? T.en;

    return (
        <div className="content-page" style={S.page}>
            <div style={S.year}>{t.year}</div>
            <h1 style={S.title}>{t.title}</h1>
            <TagList tags={t.tags} tagStyle={S.tag} style={{ marginBottom: 20 }} />

            <div style={S.section}><p style={S.p}>{t.intro}</p></div>
            <hr style={S.hr} />

            <div style={{marginBottom:22}}>
                <h2 style={S.h2}>{t.problemTitle}</h2>
                <div style={S.section}><p style={S.p}>{t.problem}</p></div>
            </div>

            <div style={{marginBottom:22}}>
                <h2 style={S.h2}>{t.dataTitle}</h2>
                <div style={S.section}><p style={S.p}>{t.data}</p></div>
            </div>

            <div style={{marginBottom:22}}>
                <h2 style={S.h2}>{t.bioTitle}</h2>
                <div style={S.section}><p style={S.p}>{t.bio}</p></div>
            </div>
            <hr style={S.hr} />

            <div style={{marginBottom:22}}>
                <h2 style={S.h2}>{t.modelsTitle}</h2>
                {([
                    [t.m1title, t.m1],
                    [t.m2title, t.m2],
                    [t.m3title, t.m3],
                ] as [string, string][]).map(([title, body]) => (
                    <div key={title} style={{marginBottom:18}}>
                        <h3 style={{color:"#ddd", fontWeight:600, marginBottom:6, marginTop:0, fontSize:16}}>{title}</h3>
                        <div style={S.section}><p style={S.p}>{body}</p></div>
                    </div>
                ))}
            </div>
            <hr style={S.hr} />

            <div style={{marginBottom:22}}>
                <h2 style={S.h2}>{t.resultsTitle}</h2>
                <table style={{borderCollapse:"collapse", fontSize:13, color:"#aaa", width:"100%", maxWidth:560}}>
                    <thead>
                        <tr style={{color:"#8f9bbd", borderBottom:"1px solid rgba(255,255,255,0.1)"}}>
                            <th style={{textAlign:"left", padding:"6px 12px 6px 0", fontWeight:500}}>{t.thModel}</th>
                            <th style={{textAlign:"center", padding:"6px 12px", fontWeight:500}}>{t.thIntent}</th>
                            <th style={{textAlign:"center", padding:"6px 12px", fontWeight:500}}>{t.thSlot}</th>
                            <th style={{textAlign:"left", padding:"6px 0 6px 12px", fontWeight:500}}></th>
                        </tr>
                    </thead>
                    <tbody>
                        {t.results.map(r => (
                            <tr key={r.model} style={{borderBottom:"1px solid rgba(255,255,255,0.05)"}}>
                                <td style={{padding:"8px 12px 8px 0"}}>{r.model}</td>
                                <td style={{textAlign:"center", padding:"8px 12px", color: r.intentF1 === "—" ? "#8f9bbd" : "#b57bff"}}>{r.intentF1}</td>
                                <td style={{textAlign:"center", padding:"8px 12px", color:"#b57bff"}}>{r.slotF1}</td>
                                <td style={{padding:"8px 0 8px 12px", color:"#8f9bbd", fontSize:11}}>{r.note}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <p style={S.team}>{t.team}</p>
            <hr style={S.hr} />
            <BackHint style={S.hint}>{t.hint}</BackHint>
        </div>
    );
}
