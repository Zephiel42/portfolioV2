// Inputs of the knowledge-base generator (kb.test.ts). Imported by the generator only, never by
// the browser bundle: the browser loads the generated JSON instead.
import type { ComponentType } from "react";
import About from "../../pages/profile/About";
import AIViews from "../../pages/profile/AIViews";
import Contact from "../../pages/profile/Contact";
import Hobbies from "../../pages/profile/Hobbies";
import Reading from "../../pages/profile/Reading";
import Skills from "../../pages/profile/Skills";
import SoftSkills from "../../pages/profile/SoftSkills";
import Cybersec from "../../pages/projects/Cybersec";
import Dominion from "../../pages/projects/Dominion";
import EcoApp from "../../pages/projects/EcoApp";
import Game3D from "../../pages/projects/Game3D";
import NLU from "../../pages/projects/NLU";
import Portfolio from "../../pages/projects/Portfolio";
import Pyralis from "../../pages/experience/Pyralis";
import Suez from "../../pages/experience/Suez";
import Visc from "../../pages/experience/Visc";
import Polytech from "../../pages/education/Polytech";
import Toeic from "../../pages/education/Toeic";
import Info from "../../pages/Info";
import QuickResume from "../../pages/QuickResume";
import type { KbChunk, Lang } from "./types";

export interface PageSource {
    path: string;
    component: ComponentType;
    /** false: render only to read the title (content handled by a hand-written chunk). */
    extract: boolean;
    skipHeadings?: string[];
    /** Overrides the rendered h1 when it is not a useful link label (e.g. the person's name). */
    title?: Record<Lang, string>;
}

export const PAGE_SOURCES: PageSource[] = [
    { path: "/about", component: About, extract: true, title: { en: "About", fr: "À propos" } },
    { path: "/skills", component: Skills, extract: true },
    { path: "/soft-skills", component: SoftSkills, extract: true },
    { path: "/ai-views", component: AIViews, extract: true },
    { path: "/hobbies", component: Hobbies, extract: true },
    { path: "/projects/nlu", component: NLU, extract: true },
    { path: "/projects/cybersec", component: Cybersec, extract: true },
    { path: "/projects/portfolio", component: Portfolio, extract: true },
    { path: "/projects/game-3d", component: Game3D, extract: true },
    { path: "/projects/dominion", component: Dominion, extract: true },
    { path: "/projects/eco-app", component: EcoApp, extract: true, title: { en: "Eco App", fr: "Éco App" } },
    { path: "/experience/suez", component: Suez, extract: true },
    { path: "/experience/visc", component: Visc, extract: true },
    { path: "/experience/pyralis", component: Pyralis, extract: true },
    { path: "/education/polytech", component: Polytech, extract: true },
    { path: "/education/toeic", component: Toeic, extract: true },
    // The "How it works" cards are covered by the hand-written navigation chunk below
    // (kept out of the extraction so the two never drift apart).
    { path: "/info", component: Info, extract: true, skipHeadings: ["How it works", "Comment ça fonctionne"] },
    // Contact details are never extracted: the assistant points to the page instead.
    { path: "/contact", component: Contact, extract: false },
    // Book list is loaded at runtime from the API: only a static description.
    { path: "/reading", component: Reading, extract: false },
    // Duplicates every other page (and carries the contact header): summarised by hand.
    { path: "/quick-resume", component: QuickResume, extract: false, title: { en: "Quick resume", fr: "Résumé rapide" } },
];

/** Routes the assistant may cite (PAGE_META minus the cube itself and the splash). */
export const NON_CITABLE = new Set(["/", "/welcome"]);

type Manual = Omit<KbChunk, "id" | "title" | "lang">;

/** Hand-written chunks per language (navigation, contact, reading, quick resume). */
export const MANUAL_CHUNKS: Record<Lang, Manual[]> = {
    en: [
        {
            path: "/contact",
            heading: "Contact",
            text: "Contact options (email, LinkedIn and GitHub) are listed on the Contact page. Matys Grangaud is open to collaborations, opportunities or simply a chat.",
        },
        {
            path: "/reading",
            heading: "Book recommendations",
            text: "The Reading page shows Matys's reading profile and community book recommendations. He reads mostly fantasy but across all genres; his favourite author is Bernard Werber, his favourite series is Robin Hobb's Farseer cycles (three trilogies, the first a firm favourite, with Royal Assassin a highlight), and the Foundation trilogy by Isaac Asimov is an honourable mention. He alternates between light novels, standalone fantasy and technical books. Visitors can recommend a book and upvote other suggestions; the most-voted titles rise to the top.",
        },
        {
            path: "/quick-resume",
            heading: "Quick resume",
            text: "The Quick resume page is the single best summary of experience, education, skills, projects and languages. It opens from the top bar of the site.",
        },
        {
            path: "/info",
            heading: "How to navigate the site",
            text: "The home page is a 3D cube you rotate by dragging; a small jumping jelly cube travels between its faces and glowing pads open each page; keys 1 to 6 bring a face into view and the arrow keys also rotate the cube. Faces: top = Education, bottom = Skills (skills, soft skills), front = Profile (about, contact, hobbies and sports, reading, views on AI), left = Experience, right = Projects, back = Game, where a little spaceship is parked: jump onto the pad behind it and the cube climbs aboard, then Launch starts Voyage, a three-minute space flight mini-game where the ship flies at a fixed pace and the player steers it across its trail to dodge rocks, debris and meteors and catch crystals, with the mouse, WASD / arrows or a finger drag (Exit or Escape steps back out). The quick resume and \"About this site\" are buttons in the top bar. A Cube / Cards switch in the top bar shows the same pages as simple cards, one section at a time; the card view also takes over when 3D isn't available on the device.",
        },
    ],
    fr: [
        {
            path: "/contact",
            heading: "Contact",
            text: "Les moyens de contact (e-mail, LinkedIn et GitHub) sont sur la page Contact. Matys Grangaud est ouvert à une collaboration, une opportunité ou simplement un échange.",
        },
        {
            path: "/reading",
            heading: "Recommandations de livres",
            text: "La page Lectures présente le profil de lecteur de Matys et les recommandations de livres de la communauté. Il lit surtout de la fantasy, mais aussi tous les autres genres ; son auteur préféré est Bernard Werber, sa série préférée les cycles de l'Assassin de Robin Hobb (trois trilogies, la première reste sa préférée, et L'Assassin royal est un incontournable), et la trilogie Fondation d'Isaac Asimov reçoit une mention honorable. Il alterne entre light novels, romans de fantasy indépendants et livres techniques. Les visiteurs peuvent recommander un livre et voter pour les suggestions des autres : les titres les plus votés remontent en tête.",
        },
        {
            path: "/quick-resume",
            heading: "Résumé rapide",
            text: "La page Résumé rapide est la meilleure synthèse de l'expérience, de la formation, des compétences, des projets et des langues. Elle s'ouvre depuis la barre du haut du site.",
        },
        {
            path: "/info",
            heading: "Comment naviguer sur le site",
            text: "La page d'accueil est un cube 3D que l'on fait tourner en le faisant glisser ; un petit cube gélatineux saute d'une face à l'autre et des plateformes lumineuses ouvrent chaque page ; les touches 1 à 6 affichent une face et les flèches du clavier font aussi tourner le cube. Faces : dessus = Formation, dessous = Compétences (compétences, savoir-être), avant = Profil (à propos, contact, loisirs et sports, lectures, avis sur l'IA), gauche = Expérience, droite = Projets, arrière = Jeu, où un petit vaisseau est garé : sauter sur la plateforme derrière lui fait embarquer le cube, puis Décoller lance Voyage, un mini-jeu de vol spatial de trois minutes où le vaisseau avance à vitesse imposée et où le joueur le déplace autour de sa trajectoire pour éviter rochers, débris et météores et attraper des cristaux, à la souris, au clavier ou en glissant le doigt (Sortir ou Échap pour redescendre). Le résumé rapide et « À propos du site » sont des boutons de la barre du haut. Un sélecteur Cube / Cartes dans la barre du haut affiche les mêmes pages sous forme de cartes simples, une section à la fois ; la vue en cartes prend aussi le relais quand la 3D n'est pas disponible sur l'appareil.",
        },
    ],
};

/** Where each section of the SEO fact sheet (generateLlmsFullTxt) belongs. First match wins. */
export const FACT_SHEET_ROUTES: [RegExp, string][] = [
    [/SUEZ/i, "/experience/suez"],
    [/VISC/i, "/experience/visc"],
    [/Pyralis/i, "/experience/pyralis"],
    [/Polytech/i, "/education/polytech"],
    [/TOEIC/i, "/education/toeic"],
    [/Multilingual NLU/i, "/projects/nlu"],
    [/Cyber audit/i, "/projects/cybersec"],
    [/3D portfolio/i, "/projects/portfolio"],
    [/3D space game/i, "/projects/game-3d"],
    [/Dominion/i, "/projects/dominion"],
    [/Eco App/i, "/projects/eco-app"],
    [/^Skills$/i, "/skills"],
    [/^Languages$/i, "/about"],
    [/How to cite/i, "/quick-resume"],
];
