export type Lang = "en" | "fr";

export type WelcomeDomainId = "infra" | "secperf" | "ai";

export interface WelcomeDomain {
    id:      WelcomeDomainId;
    /** Short tag shown under the name (also the card's heading). */
    tag:     string;
    hook:    string;
    /** What I can do in this area: [bold lead, how / where it is proven]. */
    bullets: [string, string][];
    /** Tools and technologies, shown as chips in the expanded view. */
    stack:   string[];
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
    stackLabel:   string;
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
    /** One-line description of each face (HUD and card headers; not painted on the cube). */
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
            stackLabel:   "Tools",
            holdHint:     "Hold to expand",
            releaseHint:  "Release to close",
            close:        "Close",
            domains: [
                {
                    id: "secperf",
                    tag: "Security & Performance",
                    hook: "Security and speed built in from the start, then tested from the attacker's side.",
                    bullets: [
                        ["Secure by design:", "least privilege and defence in depth: services isolated on private networks, containers running as non-root, read-only mounts, JWT authentication and secrets kept out of Git."],
                        ["Hardening:", "on this site, a strict Content-Security-Policy and HSTS, modern TLS only, per-route rate limiting, and Anubis filtering bots before they reach the backend."],
                        ["Performance:", "a 5th-year HPC track (parallel programming, CUDA, distributed algorithms) and, on this site, a 3D world that runs on phones: on-demand loading under a size budget, prerendered pages, GPU instancing."],
                        ["Penetration testing:", "checking it all from the attacker's side, from reconnaissance (Nmap, ffuf) to exploitation (SSTI, RCE) and privilege escalation, mapped to MITRE ATT&CK, with remediation steps."],
                    ],
                    stack: ["CSP / HSTS", "JWT", "Anubis", "CUDA", "C / C++", "Kali Linux", "Nmap", "ffuf", "MITRE ATT&CK"],
                    links: [
                        { to: "/education/polytech", label: "Polytech track" },
                        { to: "/projects/cybersec", label: "Cyber audit" },
                    ],
                },
                {
                    id: "ai",
                    tag: "AI",
                    hook: "From training models to putting LLMs to work in real tools.",
                    bullets: [
                        ["Training & evaluation:", "multilingual language understanding in PyTorch: three models compared on zero-shot transfer from English to French, best slot F1 of 0.88."],
                        ["LLMs in real tools:", "at SUEZ Consulting, a chat window where the LLM queries the database, a feasibility study for a document-search assistant (RAG), and talks on Copilot and generative AI."],
                        ["On-device AI:", "a guide for this site that runs an open model directly in the visitor's browser (WebGPU) and answers from the site's own pages."],
                        ["Research:", "at VISC in Sweden, backend development for a research project combining AI with interactive visualisation of complex data."],
                    ],
                    stack: ["PyTorch", "Transformers", "XLM-RoBERTa", "FastText", "RAG", "WebGPU", "Spark"],
                    links: [
                        { to: "/projects/nlu", label: "NLU project" },
                        { to: "/experience/visc", label: "VISC internship" },
                        { to: "/ai-views", label: "My views on AI" },
                    ],
                },
                {
                    id: "infra",
                    tag: "Infrastructure",
                    hook: "I design, deploy and run services myself, from a single container to a full self-hosted stack.",
                    bullets: [
                        ["Containers & orchestration:", "multi-service apps packaged with Docker and wired with Docker Compose (isolated networks, health checks, start-up order), like my real-time multiplayer 3D game split into four services; Kubernetes when one machine is no longer enough."],
                        ["Self-hosting & networking:", "this site runs on my own Linux server: nginx reverse proxy, TLS certificates issued and renewed automatically with Let's Encrypt, and a database on a private network the internet cannot reach."],
                        ["Backends & data:", "REST APIs in FastAPI, Node.js or Go, on PostgreSQL or MongoDB, from the schema to deployment."],
                    ],
                    stack: ["Docker", "Docker Compose", "Kubernetes", "nginx", "Linux", "Let's Encrypt", "FastAPI", "Go", "Node.js", "PostgreSQL", "MongoDB"],
                    links: [
                        { to: "/projects/game-3d", label: "3D game" },
                        { to: "/info", label: "How this site is built" },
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
                "/ai-views":           "How AI evolved, what it now makes possible and how to use it well.",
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
            stackLabel:   "Outils",
            domains: [
                {
                    id: "secperf",
                    tag: "Sécurité et performance",
                    hook: "La sécurité et la rapidité pensées dès la conception, puis éprouvées du côté de l'attaquant.",
                    bullets: [
                        ["Sécurité dès la conception :", "moindre privilège et défense en profondeur : services isolés sur des réseaux privés, conteneurs sans droits root, montages en lecture seule, authentification JWT et secrets tenus hors de Git."],
                        ["Durcissement :", "sur ce site, une Content-Security-Policy stricte et HSTS, TLS moderne uniquement, limitation de débit par route, et Anubis qui filtre les bots avant le backend."],
                        ["Performance :", "un parcours HPC en 5ᵉ année (programmation parallèle, CUDA, algorithmes distribués) et, sur ce site, un monde 3D qui tourne sur téléphone : chargement à la demande sous budget de taille, pages pré-rendues, instanciation GPU."],
                        ["Test d'intrusion :", "tout vérifier du côté de l'attaquant, de la reconnaissance (Nmap, ffuf) à l'exploitation (SSTI, RCE) et à l'élévation de privilèges, relié à MITRE ATT&CK, avec des recommandations de remédiation."],
                    ],
                    stack: ["CSP / HSTS", "JWT", "Anubis", "CUDA", "C / C++", "Kali Linux", "Nmap", "ffuf", "MITRE ATT&CK"],
                    links: [
                        { to: "/education/polytech", label: "Parcours Polytech" },
                        { to: "/projects/cybersec", label: "Audit cyber" },
                    ],
                },
                {
                    id: "ai",
                    tag: "IA",
                    hook: "De l'entraînement de modèles à l'intégration de LLM dans de vrais outils.",
                    bullets: [
                        ["Entraînement et évaluation :", "compréhension du langage multilingue avec PyTorch : trois modèles comparés en transfert zero-shot de l'anglais vers le français ; meilleur F1 sur les slots : 0,88."],
                        ["Des LLM dans de vrais outils :", "chez SUEZ Consulting, une fenêtre de conversation où le LLM interroge la base de données, une étude de faisabilité d'un assistant de recherche documentaire (RAG) et des présentations sur Copilot et l'IA générative."],
                        ["IA embarquée :", "un guide pour ce site qui fait tourner un modèle ouvert directement dans le navigateur du visiteur (WebGPU) et répond à partir des pages du site."],
                        ["Recherche :", "chez VISC, en Suède, développement backend d'un projet de recherche associant l'IA et la visualisation interactive de données complexes."],
                    ],
                    stack: ["PyTorch", "Transformers", "XLM-RoBERTa", "FastText", "RAG", "WebGPU", "Spark"],
                    links: [
                        { to: "/projects/nlu", label: "Projet NLU" },
                        { to: "/experience/visc", label: "Stage VISC" },
                        { to: "/ai-views", label: "Mon regard sur l'IA" },
                    ],
                },
                {
                    id: "infra",
                    tag: "Infrastructure",
                    hook: "Je conçois, déploie et fais tourner des services moi-même, du simple conteneur à une infrastructure auto-hébergée complète.",
                    bullets: [
                        ["Conteneurs et orchestration :", "applications multi-services empaquetées avec Docker et assemblées avec Docker Compose (réseaux isolés, contrôles de santé, ordre de démarrage), comme mon jeu 3D multijoueur en temps réel découpé en quatre services ; Kubernetes quand une seule machine ne suffit plus."],
                        ["Auto-hébergement et réseau :", "ce site tourne sur mon propre serveur Linux : proxy inverse nginx, certificats TLS émis et renouvelés automatiquement avec Let's Encrypt, et une base de données sur un réseau privé inaccessible depuis Internet."],
                        ["Backends et données :", "API REST en FastAPI, Node.js ou Go, sur PostgreSQL ou MongoDB, du schéma au déploiement."],
                    ],
                    stack: ["Docker", "Docker Compose", "Kubernetes", "nginx", "Linux", "Let's Encrypt", "FastAPI", "Go", "Node.js", "PostgreSQL", "MongoDB"],
                    links: [
                        { to: "/projects/game-3d", label: "Jeu 3D" },
                        { to: "/info", label: "Comment ce site est construit" },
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
                "/ai-views":           "Comment l'IA a évolué, ce qu'elle permet et comment bien s'en servir.",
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
