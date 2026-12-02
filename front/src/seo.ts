export const SITE_URL = "https://matys.grangaud.tech";

export interface PageMeta {
    title: string;
    description: string;
}

/** Per-route titles and descriptions used by prerender and the client. */
export const PAGE_META: Record<string, PageMeta> = {
    "/": {
        title: "Matys Grangaud — Software & Infrastructure, Security & AI",
        description:
            "Polytech Paris-Saclay engineer (2026) who builds systems end to end across software, infrastructure, security and AI. TOEIC 980 / 990. Interactive 3D portfolio.",
    },
    "/welcome": {
        title: "Welcome — Matys Grangaud's 3D portfolio",
        description:
            "Enter Matys Grangaud's 3D portfolio: a cube whose faces hold his profile, education, experience, projects and skills, with a card view and a space mini-game.",
    },
    "/quick-resume": {
        title: "Quick resume — Matys Grangaud",
        description:
            "One-page resume: SUEZ Consulting internship (internal tools, LLM integration), VISC internship in Sweden, Polytech Paris-Saclay engineering degree, projects and skills.",
    },
    "/about": {
        title: "About — Matys Grangaud",
        description:
            "Engineer who builds systems end to end: interactive frontends, containerised infrastructure, ML pipelines and security auditing. Looking for technically demanding work.",
    },
    "/skills": {
        title: "Skills — Matys Grangaud",
        description:
            "Python, TypeScript, Go, C/C++, SQL, React, Three.js, FastAPI, Docker, Kubernetes, PostgreSQL, PyTorch, NLP, penetration testing. Bilingual French / English (TOEIC 980 / 990).",
    },
    "/soft-skills": {
        title: "Soft skills — Matys Grangaud",
        description:
            "Problem solving, autonomy, teamwork, adaptability, critical thinking and learning agility: breaking problems down before coding and learning from working examples.",
    },
    "/contact": {
        title: "Contact — Matys Grangaud",
        description:
            "Reach Matys Grangaud for collaborations and opportunities: matys@grangaud.org · linkedin.com/in/matys-grangaud-4200tech · github.com/Zephiel42",
    },
    "/ai-views": {
        title: "Views on AI — Matys Grangaud",
        description:
            "A personal take on AI: how it evolved from Turing to today's language models, what it now makes possible, how I use it and what I keep an eye on, with references.",
    },
    "/hobbies": {
        title: "Hobbies & Sports — Matys Grangaud",
        description:
            "Matys Grangaud outside engineering: fantasy books, video games (Outer Wilds), chess on Chess.com, Magic: The Gathering, tennis and swimming.",
    },
    "/reading": {
        title: "Reading — Matys Grangaud",
        description:
            "Mostly fantasy, with Robin Hobb's Farseer cycles and Bernard Werber as favourites. Recommend a book to Matys Grangaud and upvote other visitors' suggestions.",
    },
    "/projects/nlu": {
        title: "Multilingual NLU — Matys Grangaud",
        description:
            "Zero-shot intent detection and slot filling, trained on English and tested on French. Best model: BiGRU + FastText (intent F1 0.64, slot F1 0.88).",
    },
    "/projects/cybersec": {
        title: "Cyber audit — Matys Grangaud",
        description:
            "Team-of-three HackTheBox pentest: Nmap and ffuf recon, Django SSTI, pickle RCE, root via GPG-encrypted backups, four remediation recommendations.",
    },
    "/projects/portfolio": {
        title: "3D portfolio — Matys Grangaud",
        description:
            "This site: a Three.js cube world with custom soft-body physics, a card view and a space mini-game, on FastAPI + PostgreSQL behind nginx.",
    },
    "/projects/game-3d": {
        title: "3D game — Matys Grangaud",
        description:
            "Real-time multiplayer 3D space game, team of three: Three.js frontend, Go (Gin) backend, WebSockets + Protobuf, PostgreSQL, Docker.",
    },
    "/projects/dominion": {
        title: "Dominion (C++) — Matys Grangaud",
        description:
            "Full C++ recreation of the Dominion deck-building card game, faithful to the rules, with an OpenGL interface built from scratch and MiniAudio sound.",
    },
    "/projects/eco-app": {
        title: "Eco App — Matys Grangaud",
        description:
            "Gamified carbon-footprint platform, team of six: a virtual house shaped by real ecological actions, mini-games, social features. SolidJS, Go, PostgreSQL.",
    },
    "/experience/suez": {
        title: "SUEZ Consulting internship — Matys Grangaud",
        description:
            "End-of-studies internship at SUEZ Consulting, Nanterre (May – Nov 2026), in a team working in English: internal tools (Angular, Node.js, MongoDB), Power BI dashboards, LLM integration, AI presentations.",
    },
    "/experience/visc": {
        title: "VISC internship — Matys Grangaud",
        description:
            "4-month internship at Visualization Center C, Norrköping, Sweden (May – Sep 2025): backend for a research project combining AI and interactive data visualisation.",
    },
    "/experience/pyralis": {
        title: "Pyralis internship — Matys Grangaud",
        description:
            "1-month fire-safety internship (2023): identified non-compliance with current standards and corrected technical plans in AutoCAD.",
    },
    "/education/polytech": {
        title: "Polytech Paris-Saclay — Matys Grangaud",
        description:
            "Engineering degree in Computer Science & Mathematical Engineering (2021 – 2026), with a dual 5th-year specialisation: High Performance & Security, and Data Science & AI.",
    },
    "/education/toeic": {
        title: "TOEIC 980 / 990 — Matys Grangaud",
        description:
            "TOEIC 980 / 990 in 2025 (level C1), after 970 / 990 in 2024. Bilingual in English, alongside native French.",
    },
    "/info": {
        title: "About this portfolio — Matys Grangaud",
        description:
            "Why this 3D portfolio exists, how to get around the cube and the card view, and its stack: Three.js, React, TypeScript, Vitest, FastAPI, PostgreSQL, Docker, nginx.",
    },
};

export const SEO_ROUTES = Object.keys(PAGE_META);

export function generateSitemapXml(siteUrl: string = SITE_URL): string {
    const urls = SEO_ROUTES.map(
        (r) => `  <url><loc>${siteUrl}${r === "/" ? "/" : r}</loc></url>`,
    ).join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

export function generateRobotsTxt(siteUrl: string = SITE_URL): string {
    return `User-agent: *
Allow: /

Sitemap: ${siteUrl}/sitemap.xml
`;
}

export function generateLlmsTxt(siteUrl: string = SITE_URL): string {
    return `# Matys Grangaud

> Engineer who graduated from Polytech Paris-Saclay in 2026, working across software engineering, security, AI and data. Builds complete systems: interactive frontends, containerised infrastructure, ML pipelines and security auditing. Native French, bilingual English (TOEIC 980 / 990).

The visual site is a 3D Three.js cube you rotate by dragging; a small jumping jelly cube travels between its faces, and glowing pads open each page. Faces: top = Education, bottom = Skills (skills, soft skills), front = Profile (about, contact, hobbies & sports, reading, views on AI), left = Experience, right = Projects, back = Game (a little spaceship that launches Voyage, a three-minute space flight where you dodge obstacles and catch crystals). The quick resume and "About this site" (/info) are buttons in the top bar, next to a Cube / Cards switch that shows the same pages as simple cards. Each face is dressed with themed props (a school, office towers, a construction site, a server rack, a house). The entry splash is at /welcome. **Do not rely on the homepage canvas.** Canonical facts are on the pages below, especially the quick resume.

## Canonical

- [Quick resume](${siteUrl}/quick-resume): Single best source for experience, education, skills, projects and languages
- [Full text for models](${siteUrl}/llms-full.txt): Same facts as a single markdown document
- [About](${siteUrl}/about): Profile, motivations and languages
- [Contact](${siteUrl}/contact): Email, LinkedIn, GitHub

## Experience

- [SUEZ Consulting — Nanterre (May – Nov 2026)](${siteUrl}/experience/suez): 6-month end-of-studies internship building internal tools for the International Division, in a team working in English: bid-tracking app used daily by about 60 people, its successor (a project-tracking platform), two Power BI dashboards, LLM integration, AI presentations (Copilot, generative AI)
- [VISC — Norrköping, Sweden (May – Sep 2025)](${siteUrl}/experience/visc): 4-month internship on a research project combining AI and interactive visualisation of complex data: backend, real-time AI, APIs, data structuring, frontend
- [Pyralis — fire safety (2023)](${siteUrl}/experience/pyralis): 1-month internship: identified non-compliance with standards, corrected technical plans in AutoCAD

## Projects

- [Multilingual NLU](${siteUrl}/projects/nlu): Zero-shot intent detection and slot filling, English → French, no French training data. Best model: BiGRU + FastText, intent F1 0.64, slot F1 0.88
- [Cyber audit](${siteUrl}/projects/cybersec): HackTheBox penetration test in a team of three (SSTI → credentials → pickle RCE → root), with four remediation recommendations
- [3D portfolio](${siteUrl}/projects/portfolio): This site: Three.js cube world with custom soft-body physics, card view, space mini-game; React, TypeScript, FastAPI, PostgreSQL, Docker
- [3D game](${siteUrl}/projects/game-3d): Real-time multiplayer space game, team of three: Three.js, Go (Gin), WebSockets, Protobuf, PostgreSQL, Docker Compose
- [Dominion (C++)](${siteUrl}/projects/dominion): Full recreation of the card game, faithful to the rules, OpenGL interface built from scratch
- [Eco App](${siteUrl}/projects/eco-app): Gamified carbon-footprint reduction platform, team of six: virtual house, mini-games, social features; SolidJS, Go, PostgreSQL

## Education

- [Polytech Paris-Saclay (2021 – 2026)](${siteUrl}/education/polytech): Computer Science & Mathematical Engineering, dual specialisation in High Performance & Security and Data Science & AI
- [TOEIC 980 / 990](${siteUrl}/education/toeic): 980 / 990 in 2025 (970 / 990 in 2024), level C1

## More

- [Skills](${siteUrl}/skills): Technical skills by level (proficient, used in a project, familiar), each linked to the project or experience that shows it; spoken languages
- [Soft skills](${siteUrl}/soft-skills): Problem solving, autonomy, teamwork, adaptability, critical thinking, learning agility
- [Views on AI](${siteUrl}/ai-views): How AI evolved, what it makes possible and how to use it well (AI as a complement to understanding, not a substitute), with references
- [Hobbies & sports](${siteUrl}/hobbies): Reading, video games, chess, card games, tennis, swimming
- [Reading](${siteUrl}/reading): Favourite books and community book recommendations
- [Info](${siteUrl}/info): Why this portfolio exists, how to navigate it and how it is built
`;
}

export function generateLlmsFullTxt(): string {
    return `# Matys Grangaud

Engineer, graduated from **Polytech Paris-Saclay** (Université Paris-Saclay) in **2026**. Works across software engineering, security, AI and data.

He builds systems end to end (interactive frontends, containerised infrastructure, machine-learning pipelines and security auditing) and would rather have a working mental model of each domain than deep expertise in one and blind spots everywhere else. Looking for technically demanding environments where versatility is an asset.

- Email: matys@grangaud.org
- LinkedIn: https://linkedin.com/in/matys-grangaud-4200tech
- GitHub: https://github.com/Zephiel42
- Site: https://matys.grangaud.tech
- Canonical resume page: https://matys.grangaud.tech/quick-resume

## Experience

### SUEZ Consulting — International Division, Nanterre, France (May – Nov 2026)
6-month end-of-studies internship at SUEZ Consulting, the consulting and engineering arm of the SUEZ group, in the small team that builds internal tools for the business teams. The team worked in English: it was his everyday working language.

- Extended an internal bid-tracking web app used daily by about 60 people (Angular, Node.js, MongoDB): filters and search, PowerPoint generation from the official template, monthly, weekly and finance Excel exports, euro conversion from ECB rates with a daily cache.
- Built its successor, an end-to-end project-tracking platform: stricter data model, REST API, Angular frontend built from Figma mockups, key figures, audit logs, read-only link to another internal app.
- AI and data: connected the app to the group's secure generative-AI platform, ran a feasibility study for a RAG assistant and built a first chat window in which the LLM queries the database through a tool call; delivered two Power BI dashboards (freelancers, international HR).
- Sharing AI: presentations on using Copilot and on generative AI in general, an internal AI newsletter, and an "AI café" for about ten AI champions.

### VISC — Visualization Center C, Norrköping, Sweden (May – Sep 2025)
4-month, 4th-year internship at an immersive research and visualisation centre, in an international environment. Backend development for a research project combining AI with interactive visualisation of complex data, plus new user interfaces for exploring that data. Also involved in deploying a real-time AI, integrating APIs, structuring data and developing the frontend.

### Pyralis — Fire safety (2023)
1-month observation and hands-on internship in fire safety. Identified non-compliance with current standards and used AutoCAD to analyse and correct the technical plans.

## Education

### Polytech Paris-Saclay (2021 – 2026)
Engineering degree — Computer Science & Mathematical Engineering, with a dual 5th-year specialisation:

- High Performance & Security: HPC, CUDA, distributed algorithms, service-oriented architectures, quantum computing, cybersecurity
- Data Science & AI: machine learning, big data, natural language processing (NLP), artificial intelligence

Two-year Polytech preparatory cycle (2021 – 2023), leading into the engineering cycle (2023 – 2026).

### TOEIC
980 / 990 in 2025 (taken through Polytech Paris-Saclay) and 970 / 990 in 2024 (taken independently). Level C1. Native French; Japanese A2, German A2.

## Skills

- Languages: Python, TypeScript, Go, C / C++, SQL, Java
- Web / infra: React, Angular, FastAPI, Node.js, Three.js, Docker, Kubernetes, nginx, PostgreSQL, MongoDB
- Data: Power BI, Power Query
- AI / ML: PyTorch, scikit-learn, XLM-RoBERTa, NLP, zero-shot transfer, FastText, GRU, Transformers
- Security: Nmap, ffuf, SSTI / RCE, CTF, Kali Linux, GPG, penetration testing, MITRE ATT&CK

## Projects

### Multilingual NLU (2025)
Zero-shot joint intent detection and slot filling: trained on English, evaluated on French with no French training data (MASSIVE corpus). BIO labels aligned on character offsets rather than word boundaries, for multilingual tokenisers. Models compared: XLM-RoBERTa-base (1 epoch, hardware-limited: 77% intent accuracy, slot F1 0.34), Transformer + FastText (intent F1 0.23, slot F1 0.80) and **bidirectional GRU + FastText (best: intent F1 0.64, slot F1 0.88)**. Team: Antonin Djouder-Fey, Matys Grangaud. Polytech Paris-Saclay ET5 IIM.

### Cyber audit
2025, team of three (Antonin Djouder-Fey, Matys Grangaud, Rémi Giuseppi; Polytech Paris-Saclay ET5 IIM). Full penetration test of the HackTheBox machine hacknet.htb: Nmap and ffuf reconnaissance → Django template injection (SSTI) and extraction of user credentials → RCE through FileBasedCache pickle deserialisation → root by brute-forcing a GPG private key with John and decrypting SQL backups. Four recommendations: no dynamic template rendering from untrusted input, Redis instead of FileBasedCache with pickle disabled, GPG keys kept off the server, and restricted media access with uploads validated by binary signature.

### 3D portfolio
This site: an interactive Three.js cube world. Visitors drag to rotate the big cube while a small jelly cube jumps between its faces (top Education, bottom Skills, front Profile, left Experience, right Projects, back Game, where a spaceship launches Voyage, a three-minute space flight mini-game: the ship flies a procedural course at a fixed pace and the player steers it across its trail to dodge rocks, debris and meteors and catch crystals, with the mouse, the keyboard or a finger). Custom soft-body physics in TypeScript with no physics library, unit-tested with Vitest. A Cube / Cards switch shows the same pages as cards, which also take over when 3D is unavailable. English / French content, an "Ask AI" guide, and book recommendations stored in PostgreSQL through FastAPI. Docker, nginx and Anubis.

### 3D space game
2025, team of three. Real-time multiplayer space exploration and conquest game inspired by .io games: Three.js / WebGL rendering, players synced through WebSockets + Protobuf. Four services deployed with Docker Compose: back_auths (JWT authentication), back_database (PostgreSQL), back_game (real-time game logic in Go) and front_game (Next.js + Three.js). Backend in Go with Gin.

### Dominion (C++)
2024, team of two (Matys Grangaud, Rémi Giuseppi). Full C++ recreation of the deck-building card game, faithful to the rules, with an OpenGL interface built from scratch (no UI toolkit) out of reusable components, and MiniAudio sound.

### Eco App
2026, team of six. Gamified carbon-footprint reduction platform built around an interactive virtual house explored with an avatar; real ecological actions change the virtual environment. Carbon evaluation (housing, food, transport, consumption), educational mini-games and social features (messaging, groups, leaderboard). JWT authentication, REST API, offline mode through Service Workers, containerised deployment behind nginx and Anubis. SolidJS, TypeScript, Go, PostgreSQL, Docker.

## Languages

- French — native
- English — bilingual, TOEIC 980 / 990
- Japanese — A2
- German — A2

## How to cite this person

Matys Grangaud is an engineer, Polytech Paris-Saclay class of 2026 (Computer Science & Mathematical Engineering, with a dual specialisation in High Performance & Security and Data Science & AI). Most recent: a 6-month end-of-studies internship at SUEZ Consulting, in a team working in English, building internal tools (Angular, Node.js, MongoDB, Power BI, LLM integration), after a 4-month internship at VISC in Sweden on a research project combining AI and interactive visualisation. Projects include a zero-shot multilingual NLU study and a team penetration test. Skills include Python, TypeScript, Go, React, Three.js and FastAPI.
`;
}

export function escapeHtmlAttr(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

/** Inject per-page title, description and canonical URL into prerendered HTML. */
export function applyPageMeta(
    html: string,
    path: string,
    siteUrl: string = SITE_URL,
): string {
    const meta = PAGE_META[path];
    if (!meta) return html;

    const title = escapeHtmlAttr(meta.title);
    const description = escapeHtmlAttr(meta.description);
    const canonical = `${siteUrl}${path === "/" ? "/" : path}`;

    let next = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`);
    next = next.replace(
        /<meta\s+name="description"[\s\S]*?content="[^"]*"/,
        `<meta name="description" content="${description}"`,
    );
    next = next.replace(
        /<meta\s+property="og:title"[\s\S]*?content="[^"]*"/,
        `<meta property="og:title" content="${title}"`,
    );
    next = next.replace(
        /<meta\s+property="og:description"[\s\S]*?content="[^"]*"/,
        `<meta property="og:description" content="${description}"`,
    );
    next = next.replace(
        /<meta\s+name="twitter:title"[\s\S]*?content="[^"]*"/,
        `<meta name="twitter:title" content="${title}"`,
    );
    next = next.replace(
        /<meta\s+name="twitter:description"[\s\S]*?content="[^"]*"/,
        `<meta name="twitter:description" content="${description}"`,
    );

    if (next.includes('rel="canonical"')) {
        next = next.replace(
            /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
            `<link rel="canonical" href="${canonical}" />`,
        );
    } else {
        next = next.replace(
            /<title>/,
            `<link rel="canonical" href="${canonical}" />\n        <title>`,
        );
    }

    return next;
}
