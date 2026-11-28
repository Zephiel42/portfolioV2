export type Lang = "en" | "fr";

export type WelcomeDomainId = "infra" | "secperf" | "ai";

export interface WelcomeDomain {
    id:      WelcomeDomainId;
    /** Short tag shown under the name (also the card's heading). */
    tag:     string;
    hook:    string;
    /** [bold lead, rest of the sentence]. */
    bullets: [string, string][];
    links:   { to: string; label: string }[];
}

export interface WelcomeText {
    role:         string;
    school:       string;
    schoolShort:  string;
    tagsLabel:    string;
    enter:        string;
    cardsHeading: string;
    linksLabel:   string;
    /** Under each compact card: hold to see it full screen (a tap opens it too). */
    holdHint:     string;
    /** Shown in the full-screen view while it is held open. */
    releaseHint:  string;
    close:        string;
    domains:      WelcomeDomain[];
}

export interface CardsText {
    /** Name of the Cube / Cards switch group. */
    viewLabel:       string;
    modeCube:        string;
    modeCards:       string;
    /** Phone toggle (one button showing the target mode). */
    toCards:         string;
    toCube:          string;
    /** Screen-reader announcement after a switch. */
    nowCards:        string;
    nowCube:         string;
    loadingCube:     string;
    cubeError:       string;
    retry:           string;
    backToCards:     string;
    /** Shown when WebGL is unavailable or the 3D engine failed. */
    cubeUnavailable: string;
    sectionsLabel:   string;
    /** Card footer (decorative). */
    open:            string;
    gameTitle:       string;
    gameDesc:        string;
    gamePlay:        string;
    gameNote:        string;
    /** Card view launch animation caption (before the voyage starts). */
    gameLaunching:   string;
    /** Cube on phones (one-time hint, second line): where the card view is; {icon} = the switch icon. */
    switchCue:       string;
    /** One-line description of each page, keyed by route (<= 90 characters). */
    desc:            Record<string, string>;
}

export interface Translations {
    faces:    Record<"right" | "left" | "top" | "bottom" | "front" | "back", string>;
    /** One-line description of each face (HUD + painted under the face title). */
    faceHints: Record<"right" | "left" | "top" | "bottom" | "front" | "back", string>;
    labels:   Record<string, string>;
    subtitles: Record<string, string>;
    ui: {
        quickResume:    string;
        hintWorld:      string;
        hintWorldTouch: string;
        cantReach:      string;
        worldLabel:     string;
        /** Game face, not aboard: painted on the floor and shown in the HUD. */
        shipHint:       string;
        /** HUD button: jump onto the spaceship's boarding pad. */
        shipBoard:      string;
        shipBoarding:   string;
        shipExiting:    string;
        /** Short status while aboard (HUD card + control pill label). */
        shipAboard:     string;
        /** Screen-reader announcement once aboard. */
        shipAboardSr:   string;
        shipLaunch:     string;
        shipExit:       string;
        expand:         string;
        collapse:       string;
        role:           string;
        language:       string;
        close:          string;
        aboutSite:      string;
    };
    /** Launcher of the on-device AI guide (the drawer strings live in src/assistant/ui/strings.ts). */
    assistant: {
        open:  string;
        short: string;
    };
    /** /welcome landing page (src/components/SplashScreen.tsx). */
    welcome: WelcomeText;
    /** Card view of the home page and the Cube / Cards switch (src/cards/). */
    cards: CardsText;
    /** "Voyage", the space flight game (src/game/). "{x}" placeholders are replaced by the UI. */
    game: {
        loading:            string;
        loadError:          string;
        retryLoad:          string;
        /** role="application" label. */
        label:              string;
        title:              string;
        /** Sector names, in flight order. */
        sectors:            { departure: string; nebula: string; belt: string; wreck: string; comets: string; arrival: string };
        /** Short sector names, for the progress bar's label on narrow phones. */
        sectorsShort:       { departure: string; nebula: string; belt: string; wreck: string; comets: string; arrival: string };
        /** Banner and progress bar: "Sector {n}" (the name follows). */
        sector:             string;
        /** Its short form on narrow phones: "S{n}". */
        sectorShort:        string;
        progress:           string;
        shields:            string;
        /** Shield pips, for screen readers: "{n} of {max}". */
        shieldsOf:          string;
        crystals:           string;
        magnet:             string;
        toastShield:        string;
        toastShieldFull:    string;
        toastMagnet:        string;
        hintTouch:          string;
        hintMouse:          string;
        hintPad:            string;
        /** Second line of the hint. */
        hintGoal:           string;
        pause:              string;
        paused:             string;
        resume:             string;
        restart:            string;
        backToCube:         string;
        /** Same button when the voyage was launched from the card view. */
        backToCards:        string;
        sound:              string;
        soundOn:            string;
        soundOff:           string;
        mute:               string;
        unmute:             string;
        complete:           string;
        /** "{p}" = the progress, formatted with its % sign. */
        lost:               string;
        /** Stars, for screen readers: "{n} of 3 stars". */
        stars:              string;
        /** The same for a single star (French needs the singular). */
        starsOne:           string;
        score:              string;
        best:               string;
        newBest:            string;
        statCrystals:       string;
        statNearMisses:     string;
        statHits:           string;
        statTime:           string;
        flyAgain:           string;
        announceSector:     string;
        announceHit:        string;
        announceLastShield: string;
        announceShield:     string;
        announceShieldFull: string;
        announceMagnet:     string;
        announceComplete:   string;
        announceLost:       string;
    };
}

export const translations: Record<Lang, Translations> = {
    en: {
        labels: {
            "Lectures":    "Reading",
            "IA":          "AI",
            "Éco App":     "Eco App",
            "Jeu 3D":      "3D game",
            "Audit Cyber": "Cyber audit",
            "Dominion C++": "Dominion (C++)",
        },
        subtitles: {
            "about me": "about me",
            "views":    "views",
            "play":     "play",
            "links":    "links",
            "books":    "books",
            "loisirs":  "hobbies",
            "Mai – sept. 2025": "May – Sep 2025",
            "Mai – nov. 2026":  "May – Nov 2026",
        },
        faces: {
            front:  "Profile",
            left:   "Experience",
            top:    "Education",
            bottom: "Skills",
            right:  "Projects",
            back:   "Game",
        },
        faceHints: {
            front:  "Who I am and what I enjoy",
            left:   "Where I've worked",
            top:    "Where I studied",
            bottom: "What I can do",
            right:  "What I've built",
            back:   "Space voyage",
        },
        ui: {
            quickResume:    "Quick resume",
            hintWorld:      "Drag to rotate · Click to jump · Click the void to change face",
            hintWorldTouch: "Drag to rotate · Tap to jump · Tap the void to change face",
            cantReach:      "Can't reach that spot",
            worldLabel:     "Interactive 3D cube: drag to rotate, click to jump, keys 1 to 6 show a face",
            shipHint:       "Jump into the spaceship to play",
            shipBoard:      "Board",
            shipBoarding:   "Boarding…",
            shipExiting:    "Leaving the ship…",
            shipAboard:     "Aboard the spaceship",
            shipAboardSr:   "Aboard the spaceship. Launch to play, or Exit (Escape) to step out.",
            shipLaunch:     "Launch",
            shipExit:       "Exit",
            expand:         "Show the face panel",
            collapse:       "Hide the face panel",
            role:           "Engineer · 2026",
            language:       "Language",
            close:          "Close",
            aboutSite:      "About this site",
        },
        assistant: {
            open:  "Ask AI: guide to this portfolio",
            short: "Ask AI",
        },
        welcome: {
            role:         "Engineer · 2026",
            school:       "Polytech Paris-Saclay · Computer Science & Mathematical Engineering",
            schoolShort:  "Polytech Paris-Saclay · Engineering degree",
            tagsLabel:    "Areas of focus",
            enter:        "Enter",
            cardsHeading: "What I work on",
            linksLabel:   "Read more:",
            holdHint:     "Hold to expand",
            releaseHint:  "Release to close",
            close:        "Close",
            domains: [
                {
                    id: "infra",
                    tag: "Infrastructure",
                    hook: "Applications built end to end, from the API to deployment.",
                    bullets: [
                        ["SUEZ Consulting:", "extended a bid-tracking app used daily by about 60 people, then built its successor, a project-tracking platform."],
                        ["3D game:", "real-time multiplayer, split into four services with a Go backend and deployed with Docker Compose."],
                        ["This site:", "FastAPI and PostgreSQL in Docker, behind an nginx reverse proxy."],
                    ],
                    links: [
                        { to: "/experience/suez", label: "SUEZ internship" },
                        { to: "/projects/game-3d", label: "3D game" },
                    ],
                },
                {
                    id: "secperf",
                    tag: "Security & Performance",
                    hook: "Breaking systems to learn how to protect them, and making them fast.",
                    bullets: [
                        ["Pentest:", "a full HackTheBox machine in a team of three, from reconnaissance to root, with four remediation recommendations."],
                        ["Hardened apps:", "nginx and Anubis bot protection in front, JWT authentication in the Eco App and the 3D game."],
                        ["Performance:", "5th-year high-performance track (HPC, CUDA, distributed algorithms) and, in the 3D game, a Go backend chosen for its performance."],
                    ],
                    links: [
                        { to: "/projects/cybersec", label: "Cyber audit" },
                        { to: "/education/polytech", label: "Polytech track" },
                    ],
                },
                {
                    id: "ai",
                    tag: "AI",
                    hook: "From training models to putting LLMs to work in real tools.",
                    bullets: [
                        ["Multilingual NLU:", "zero-shot from English to French, three models compared, best slot F1 of 0.88."],
                        ["SUEZ Consulting:", "a first chat window where the LLM queries the database, plus presentations on Copilot and generative AI."],
                        ["VISC, Sweden:", "backend development for a research project combining AI with interactive visualisation of complex data."],
                    ],
                    links: [
                        { to: "/projects/nlu", label: "NLU project" },
                        { to: "/experience/visc", label: "VISC internship" },
                    ],
                },
            ],
        },
        cards: {
            viewLabel:       "View",
            modeCube:        "Cube",
            modeCards:       "Cards",
            toCards:         "Switch to the card view",
            toCube:          "Switch to the 3D cube",
            nowCards:        "Card view",
            nowCube:         "3D cube view",
            loadingCube:     "Loading the 3D cube…",
            cubeError:       "The 3D cube could not load.",
            retry:           "Try again",
            backToCards:     "Back to cards",
            cubeUnavailable: "3D isn't available on this device, so the portfolio is shown as cards.",
            sectionsLabel:   "Portfolio sections",
            open:            "Open",
            gameTitle:       "Space voyage",
            gameDesc:        "Fly the little ship through space: dodge rocks and debris, catch the crystals.",
            gamePlay:        "Play",
            gameNote:        "Opens full screen, straight into space.",
            gameLaunching:   "Lift-off…",
            switchCue:       "Simpler view: tap {icon} at the top",
            desc: {
                "/about":              "Who I am: an engineer who builds systems end to end.",
                "/contact":            "Email, LinkedIn and GitHub. Open to collaborations and opportunities.",
                "/hobbies":            "Reading, video games, chess, card games, tennis and swimming.",
                "/reading":            "Fantasy favourites and community book recommendations.",
                "/ai-views":           "A practice-based view: AI as a complement to understanding, not a substitute.",
                "/experience/suez":    "6-month internship: internal tools, LLM integration, AI presentations.",
                "/experience/visc":    "4-month research internship in Sweden: backend for AI and interactive data visualisation.",
                "/experience/pyralis": "Fire-safety internship: non-compliance checks and plan corrections in AutoCAD.",
                "/projects/eco-app":   "Gamified carbon-footprint platform, team of six: SolidJS, Go, PostgreSQL.",
                "/projects/portfolio": "This site: a Three.js cube world with custom soft-body physics and a card view.",
                "/projects/game-3d":   "Real-time multiplayer 3D space game, team of three: Three.js, Go, WebSockets.",
                "/projects/cybersec":  "Full HackTheBox pentest in a team of three, from SSTI to root.",
                "/projects/nlu":       "Zero-shot intent and slot filling, English to French (slot F1 0.88).",
                "/projects/dominion":  "The Dominion card game in C++, with an OpenGL interface built from scratch.",
                "/education/polytech": "Computer Science & Mathematical Engineering degree: HPC, security, data science and AI.",
                "/education/toeic":    "TOEIC 980 / 990 (level C1) in English, alongside native French.",
                "/skills":             "Python, TypeScript, Go, C++, React, Docker, PyTorch, pentesting.",
                "/soft-skills":        "Problem solving, autonomy, teamwork, adaptability, critical thinking, fast learning.",
            },
        },
        game: {
            loading:            "Preparing launch…",
            loadError:          "The game could not load.",
            retryLoad:          "Try again",
            label:              "Voyage: fly the ship through space, dodge the obstacles and catch the crystals",
            title:              "Voyage",
            sectors:            { departure: "Departure", nebula: "Nebula", belt: "Asteroid belt", wreck: "Wreck field", comets: "Comet tail", arrival: "Arrival" },
            sectorsShort:       { departure: "Departure", nebula: "Nebula", belt: "Belt", wreck: "Wrecks", comets: "Comets", arrival: "Arrival" },
            sector:             "Sector {n}",
            sectorShort:        "S{n}",
            progress:           "Voyage progress",
            shields:            "Shields",
            shieldsOf:          "{n} of {max}",
            crystals:           "Crystals",
            magnet:             "Magnet",
            toastShield:        "Shield +1",
            toastShieldFull:    "Shields full · +50",
            toastMagnet:        "Magnet",
            hintTouch:          "Drag anywhere to steer",
            hintMouse:          "Move the mouse or use WASD / arrows to steer",
            hintPad:            "Left stick to steer",
            hintGoal:           "Dodge the rocks, catch the crystals",
            pause:              "Pause",
            paused:             "Paused",
            resume:             "Resume",
            restart:            "Restart",
            backToCube:         "Return to the cube",
            backToCards:        "Back to the portfolio",
            sound:              "Sound",
            soundOn:            "On",
            soundOff:           "Off",
            mute:               "Mute sound",
            unmute:             "Turn sound on",
            complete:           "Voyage complete",
            lost:               "Ship lost at {p}",
            stars:              "{n} of 3 stars",
            starsOne:           "1 of 3 stars",
            score:              "Score",
            best:               "Best",
            newBest:            "New best!",
            statCrystals:       "Crystals",
            statNearMisses:     "Near misses",
            statHits:           "Hits",
            statTime:           "Time",
            flyAgain:           "Fly again",
            announceSector:     "Sector {n}: {name}.",
            announceHit:        "Hit. Shields left: {n} of {max}.",
            announceLastShield: "Hit. Last shield!",
            announceShield:     "Shield restored: {n} of {max}.",
            announceShieldFull: "Shields already full: bonus points.",
            announceMagnet:     "Magnet: crystals are drawn to the ship.",
            announceComplete:   "Voyage complete. {stars}. Score {score}.",
            announceLost:       "Ship lost at {p}. Score {score}.",
        },
    },
    fr: {
        labels: {
            "Skills":      "Compétences",
            "Soft Skills": "Savoir-être",
            "About":       "À propos",
            "Start Game":  "Jouer",
            "Board":       "Embarquer",
            "Lectures":    "Lectures",
            "Hobbies":     "Loisirs",
            "Hobbies & Sports": "Loisirs et sports",
            "Quick Resume": "Résumé rapide",
            "This site":   "Ce site",
            "Audit Cyber": "Audit cyber",
            "Dominion C++": "Dominion (C++)",
        },
        subtitles: {
            "about me": "à propos",
            "views":    "avis",
            "play":     "jouer",
            "links":    "liens",
            "books":    "livres",
            "loisirs":  "loisirs",
            "games · tennis": "jeux · tennis",
        },
        faces: {
            front:  "Profil",
            left:   "Expérience",
            top:    "Formation",
            bottom: "Compétences",
            right:  "Projets",
            back:   "Jeu",
        },
        faceHints: {
            front:  "Qui je suis et ce que j'aime",
            left:   "Où j'ai travaillé",
            top:    "Où j'ai étudié",
            bottom: "Ce que je sais faire",
            right:  "Ce que j'ai construit",
            back:   "Voyage spatial",
        },
        ui: {
            quickResume:    "Résumé rapide",
            hintWorld:      "Glissez pour tourner · Cliquez pour sauter · Cliquez dans le vide pour changer de face",
            hintWorldTouch: "Glissez pour tourner · Touchez pour sauter · Touchez le vide pour changer de face",
            cantReach:      "Impossible d'atteindre cet endroit",
            worldLabel:     "Cube 3D interactif : glisser pour tourner, cliquer pour sauter, touches 1 à 6 pour afficher une face",
            shipHint:       "Sautez dans le vaisseau pour jouer",
            shipBoard:      "Embarquer",
            shipBoarding:   "Embarquement…",
            shipExiting:    "Sortie du vaisseau…",
            shipAboard:     "À bord du vaisseau",
            shipAboardSr:   "À bord du vaisseau. Décoller pour jouer, ou Sortir (Échap) pour descendre.",
            shipLaunch:     "Décoller",
            shipExit:       "Sortir",
            expand:         "Afficher le panneau de la face",
            collapse:       "Masquer le panneau de la face",
            role:           "Ingénieur · 2026",
            language:       "Langue",
            close:          "Fermer",
            aboutSite:      "À propos du site",
        },
        assistant: {
            open:  "Demander à l'IA : guide du portfolio",
            short: "Demander à l'IA",
        },
        welcome: {
            role:         "Ingénieur · 2026",
            school:       "Polytech Paris-Saclay · Informatique et Ingénierie Mathématique",
            schoolShort:  "Polytech Paris-Saclay · Diplôme d'ingénieur",
            tagsLabel:    "Domaines",
            enter:        "Entrer",
            cardsHeading: "Ce que je fais",
            holdHint:     "Maintenir pour agrandir",
            releaseHint:  "Relâcher pour fermer",
            close:        "Fermer",
            linksLabel:   "En savoir plus :",
            domains: [
                {
                    id: "infra",
                    tag: "Infrastructure",
                    hook: "Des applications construites de bout en bout, de l'API au déploiement.",
                    bullets: [
                        ["SUEZ Consulting :", "évolution d'une application de suivi des appels d'offres utilisée chaque jour par une soixantaine de personnes, puis développement de son successeur, une plateforme de suivi de projets."],
                        ["Jeu 3D :", "multijoueur en temps réel, découpé en quatre services avec un backend Go et déployé avec Docker Compose."],
                        ["Ce site :", "FastAPI et PostgreSQL sous Docker, derrière un proxy inverse nginx."],
                    ],
                    links: [
                        { to: "/experience/suez", label: "Stage SUEZ" },
                        { to: "/projects/game-3d", label: "Jeu 3D" },
                    ],
                },
                {
                    id: "secperf",
                    tag: "Sécurité et performance",
                    hook: "Casser des systèmes pour apprendre à les protéger, et les rendre rapides.",
                    bullets: [
                        ["Test d'intrusion :", "une machine HackTheBox complète en équipe de trois, de la reconnaissance au root, avec quatre recommandations de remédiation."],
                        ["Applications protégées :", "nginx et l'anti-bot Anubis en frontal, authentification JWT dans l'Éco App et le jeu 3D."],
                        ["Performance :", "parcours haute performance en 5ᵉ année (HPC, CUDA, algorithmes distribués) et, dans le jeu 3D, un backend Go choisi pour ses performances."],
                    ],
                    links: [
                        { to: "/projects/cybersec", label: "Audit cyber" },
                        { to: "/education/polytech", label: "Parcours Polytech" },
                    ],
                },
                {
                    id: "ai",
                    tag: "IA",
                    hook: "De l'entraînement de modèles à l'intégration de LLM dans de vrais outils.",
                    bullets: [
                        ["NLU multilingue :", "zero-shot de l'anglais vers le français, trois modèles comparés ; meilleur F1 sur les slots : 0,88."],
                        ["SUEZ Consulting :", "une première fenêtre de conversation où le LLM interroge la base de données, et des présentations sur Copilot et l'IA générative."],
                        ["VISC, Suède :", "développement backend d'un projet de recherche associant l'IA et la visualisation interactive de données complexes."],
                    ],
                    links: [
                        { to: "/projects/nlu", label: "Projet NLU" },
                        { to: "/experience/visc", label: "Stage VISC" },
                    ],
                },
            ],
        },
        cards: {
            viewLabel:       "Affichage",
            modeCube:        "Cube",
            modeCards:       "Cartes",
            toCards:         "Passer à la vue en cartes",
            toCube:          "Passer au cube 3D",
            nowCards:        "Vue en cartes",
            nowCube:         "Vue cube 3D",
            loadingCube:     "Chargement du cube 3D…",
            cubeError:       "Le cube 3D n'a pas pu se charger.",
            retry:           "Réessayer",
            backToCards:     "Revenir aux cartes",
            cubeUnavailable: "La 3D n'est pas disponible sur cet appareil : le portfolio s'affiche en cartes.",
            sectionsLabel:   "Rubriques du portfolio",
            open:            "Ouvrir",
            gameTitle:       "Voyage spatial",
            gameDesc:        "Pilotez le vaisseau dans l'espace : évitez rochers et débris, attrapez les cristaux.",
            gamePlay:        "Jouer",
            gameNote:        "En plein écran, directement dans l'espace.",
            gameLaunching:   "Décollage…",
            switchCue:       "Vue plus simple : touchez {icon} en haut",
            desc: {
                "/about":              "Qui je suis : un ingénieur qui construit des systèmes de bout en bout.",
                "/contact":            "E-mail, LinkedIn et GitHub. Ouvert aux collaborations et aux opportunités.",
                "/hobbies":            "Lecture, jeux vidéo, échecs, jeux de cartes, tennis et natation.",
                "/reading":            "Mes lectures fantasy et les recommandations de la communauté.",
                "/ai-views":           "Un avis ancré dans la pratique : l'IA en complément de la compréhension, pas en substitut.",
                "/experience/suez":    "Stage de 6 mois : outils internes, intégration de LLM, présentations IA.",
                "/experience/visc":    "Stage de recherche de 4 mois en Suède : backend pour l'IA et la visualisation interactive.",
                "/experience/pyralis": "Stage en sécurité incendie : relevé des non-conformités et correction de plans AutoCAD.",
                "/projects/eco-app":   "Plateforme ludique d'empreinte carbone, en équipe de six : SolidJS, Go, PostgreSQL.",
                "/projects/portfolio": "Ce site : un cube 3D en Three.js, avec une physique de corps mou et une vue en cartes.",
                "/projects/game-3d":   "Jeu spatial 3D multijoueur en temps réel, en équipe de trois : Three.js, Go, WebSockets.",
                "/projects/cybersec":  "Test d'intrusion HackTheBox complet en équipe de trois, de la SSTI au root.",
                "/projects/nlu":       "Intentions et slots en zero-shot, de l'anglais au français (F1 slot 0,88).",
                "/projects/dominion":  "Le jeu de cartes Dominion en C++, avec une interface OpenGL développée de zéro.",
                "/education/polytech": "Diplôme d'ingénieur Informatique et Ingénierie Mathématique : HPC, sécurité, données, IA.",
                "/education/toeic":    "TOEIC 980 / 990 (niveau C1) en anglais, en plus du français natif.",
                "/skills":             "Python, TypeScript, Go, C++, React, Docker, PyTorch, tests d'intrusion.",
                "/soft-skills":        "Résolution de problèmes, autonomie, travail en équipe, adaptabilité, esprit critique.",
            },
        },
        game: {
            loading:            "Préparation du décollage…",
            loadError:          "Le jeu n'a pas pu se charger.",
            retryLoad:          "Réessayer",
            label:              "Voyage : pilotez le vaisseau dans l'espace, évitez les obstacles et attrapez les cristaux",
            title:              "Voyage",
            sectors:            { departure: "Départ", nebula: "Nébuleuse", belt: "Ceinture d'astéroïdes", wreck: "Champ d'épaves", comets: "Queue de comète", arrival: "Arrivée" },
            sectorsShort:       { departure: "Départ", nebula: "Nébuleuse", belt: "Ceinture", wreck: "Épaves", comets: "Comètes", arrival: "Arrivée" },
            sector:             "Secteur {n}",
            sectorShort:        "S{n}",
            progress:           "Progression du voyage",
            shields:            "Boucliers",
            shieldsOf:          "{n} sur {max}",
            crystals:           "Cristaux",
            magnet:             "Aimant",
            toastShield:        "Bouclier +1",
            toastShieldFull:    "Boucliers pleins · +50",
            toastMagnet:        "Aimant",
            hintTouch:          "Glissez n'importe où pour piloter",
            hintMouse:          "Bougez la souris ou utilisez ZQSD / flèches pour piloter",
            hintPad:            "Stick gauche pour piloter",
            hintGoal:           "Évitez les rochers, attrapez les cristaux",
            pause:              "Pause",
            paused:             "Pause",
            resume:             "Reprendre",
            restart:            "Recommencer",
            backToCube:         "Retour au cube",
            backToCards:        "Retour au portfolio",
            sound:              "Son",
            soundOn:            "Activé",
            soundOff:           "Coupé",
            mute:               "Couper le son",
            unmute:             "Activer le son",
            complete:           "Voyage terminé",
            lost:               "Vaisseau perdu à {p}",
            stars:              "{n} étoiles sur 3",
            starsOne:           "1 étoile sur 3",
            score:              "Score",
            best:               "Record",
            newBest:            "Nouveau record !",
            statCrystals:       "Cristaux",
            statNearMisses:     "Frôlements",
            statHits:           "Impacts",
            statTime:           "Durée",
            flyAgain:           "Rejouer",
            announceSector:     "Secteur {n} : {name}.",
            announceHit:        "Impact. Boucliers restants : {n} sur {max}.",
            announceLastShield: "Impact. Dernier bouclier !",
            announceShield:     "Bouclier rétabli : {n} sur {max}.",
            announceShieldFull: "Boucliers déjà pleins : points bonus.",
            announceMagnet:     "Aimant : les cristaux sont attirés vers le vaisseau.",
            announceComplete:   "Voyage terminé. {stars}. Score {score}.",
            announceLost:       "Vaisseau perdu à {p}. Score {score}.",
        },
    },
};
