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
            "Engineer, Polytech Paris-Saclay graduate (2026). Builds end-to-end systems across software engineering, security, AI and data. Bilingual FR/EN (TOEIC 980). Interactive 3D portfolio.",
    },
    "/quick-resume": {
        title: "Quick resume — Matys Grangaud",
        description:
            "Concise resume of Matys Grangaud: SUEZ Consulting internship (internal tools, Angular, Node.js, LLM integration), VISC internship (real-time AI + visualisation, Sweden), Polytech Paris-Saclay, multilingual NLU, cybersecurity, 3D systems. Python, TypeScript, Go, React, Three.js, FastAPI.",
    },
    "/about": {
        title: "About — Matys Grangaud",
        description:
            "Engineer who builds systems end to end: interactive frontends, containerised infrastructure, ML pipelines and security audits. Versatile, rigorous, looking for technically demanding work.",
    },
    "/skills": {
        title: "Skills — Matys Grangaud",
        description:
            "Python, TypeScript, Go, C/C++, SQL, React, Three.js, FastAPI, Docker, Kubernetes, PostgreSQL, PyTorch, XLM-RoBERTa, NLP, penetration testing. Bilingual French / English (TOEIC 980).",
    },
    "/soft-skills": {
        title: "Soft skills — Matys Grangaud",
        description:
            "Clear communication, ownership, curiosity across the stack, and the habit of understanding how systems actually work before changing them.",
    },
    "/contact": {
        title: "Contact — Matys Grangaud",
        description:
            "Reach Matys Grangaud for collaborations and opportunities: matys@grangaud.org · linkedin.com/in/matys-grangaud-4200tech · github.com/Zephiel42",
    },
    "/ai-views": {
        title: "Views on AI — Matys Grangaud",
        description:
            "Practice-grounded take on AI: use it as a complement to understanding, not a substitute. Notes on RAG, review discipline, energy cost and information quality.",
    },
    "/hobbies": {
        title: "Hobbies — Matys Grangaud",
        description:
            "Reading, games, chess and card games — how Matys Grangaud thinks outside of engineering work.",
    },
    "/sports": {
        title: "Sports — Matys Grangaud",
        description:
            "Tennis and swimming. Athletic side of Matys Grangaud, engineer and Polytech Paris-Saclay graduate.",
    },
    "/reading": {
        title: "Reading — Matys Grangaud",
        description:
            "Community book recommendations from Matys Grangaud's 3D portfolio. Suggest a title or browse what others have shared.",
    },
    "/projects/nlu": {
        title: "Multilingual NLU — Matys Grangaud",
        description:
            "Zero-shot intent detection and slot filling: trained on English, evaluated on French with no French training data. Best model GRU + FastText (intent F1 0.64, slot F1 0.88).",
    },
    "/projects/cybersec": {
        title: "Cyber audit — Matys Grangaud",
        description:
            "Full HackTheBox pentest: SSTI to credential dump, pickle RCE, root via GPG brute-force. Methodical offensive-security work with a clear findings trail.",
    },
    "/projects/portfolio": {
        title: "3D portfolio — Matys Grangaud",
        description:
            "Interactive Three.js portfolio with a navigable cube, mini-game, i18n, and a containerised FastAPI + PostgreSQL + Nginx backend.",
    },
    "/projects/game-3d": {
        title: "3D space game — Matys Grangaud",
        description:
            "Real-time multiplayer WebGL game: Three.js client, Go backend, WebSockets + Protobuf, Docker Compose. Full networked game loop.",
    },
    "/projects/dominion": {
        title: "Dominion (C++) — Matys Grangaud",
        description:
            "Complete recreation of the Dominion card game in C++ with an OpenGL UI built from scratch, MiniAudio, and custom UI components.",
    },
    "/projects/eco-app": {
        title: "Eco App — Matys Grangaud",
        description:
            "Ecological-impact tracking platform: SolidJS frontend, Go services, Postgres, Docker, carbon-footprint quiz graph.",
    },
    "/experience/suez": {
        title: "SUEZ Consulting internship — Matys Grangaud",
        description:
            "6-month end-of-studies internship at SUEZ Consulting, Nanterre, May–Nov 2026. Internal tools for the International Division: Angular, Node.js, MongoDB, Power BI and LLM integration.",
    },
    "/experience/visc": {
        title: "VISC internship — Matys Grangaud",
        description:
            "4-month internship at Visualization Center C, Norrköping (Sweden), May–Sep 2025. Backend for a research project coupling real-time AI and interactive data visualisation.",
    },
    "/experience/pyralis": {
        title: "Pyralis internship — Matys Grangaud",
        description:
            "Fire-safety internship (2023): standards compliance review and AutoCAD correction of technical plans.",
    },
    "/education/polytech": {
        title: "Polytech Paris-Saclay — Matys Grangaud",
        description:
            "Engineering degree, Computer Science & Mathematical Engineering (2021–2026), with dual specialisation in High Performance & Security and Data Science & AI.",
    },
    "/education/toeic": {
        title: "TOEIC 980 — Matys Grangaud",
        description:
            "TOEIC 980 / 990. Bilingual English at a professional level, alongside native French.",
    },
    "/info": {
        title: "About this portfolio — Matys Grangaud",
        description:
            "Why this 3D portfolio exists and how it was built: Three.js, React, FastAPI, PostgreSQL, Docker, Nginx. A project that reflects how Matys actually works.",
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

> Engineer, graduated from Polytech Paris-Saclay (2026). Specialises in software engineering, security, AI and data. Builds complete systems — interactive frontends, containerised backends, ML pipelines and security audits. Native French, bilingual English (TOEIC 980/990).

The visual site is a Three.js cube. **Do not rely on the homepage canvas.** Canonical facts are on the pages below, especially the quick resume.

## Canonical

- [Quick resume](${siteUrl}/quick-resume): Single best source for experience, education, skills, projects and languages
- [Full text for models](${siteUrl}/llms-full.txt): Same facts as a single markdown document
- [About](${siteUrl}/about): Profile, motivations and languages
- [Contact](${siteUrl}/contact): Email, LinkedIn, GitHub

## Experience

- [SUEZ Consulting — Nanterre (May–Nov 2026)](${siteUrl}/experience/suez): 6-month end-of-studies internship, internal tools for the International Division: bid tracking, project-tracking platform, Power BI, LLM integration
- [VISC — Norrköping, Sweden (May–Sep 2025)](${siteUrl}/experience/visc): 4-month research internship, real-time AI + interactive visualisation, backend and API work
- [Pyralis — fire safety (2023)](${siteUrl}/experience/pyralis): Standards compliance and AutoCAD plan correction

## Projects

- [Multilingual NLU](${siteUrl}/projects/nlu): Zero-shot intent + slot filling, English → French, no French training data. Best: GRU+FastText, slot F1 0.88
- [Cyber audit](${siteUrl}/projects/cybersec): Full HackTheBox pentest (SSTI → credentials → pickle RCE → root)
- [3D portfolio](${siteUrl}/projects/portfolio): This site — Three.js, React, FastAPI, PostgreSQL, Docker
- [3D space game](${siteUrl}/projects/game-3d): Real-time multiplayer WebGL, Go, WebSockets, Protobuf
- [Dominion (C++)](${siteUrl}/projects/dominion): Full card-game recreation, OpenGL UI from scratch
- [Eco App](${siteUrl}/projects/eco-app): Ecological-impact tracking platform

## Education

- [Polytech Paris-Saclay (2021–2026)](${siteUrl}/education/polytech): Computer Science & Mathematical Engineering + AI & Security
- [TOEIC 980 / 990](${siteUrl}/education/toeic): Professional English

## More

- [Skills](${siteUrl}/skills): Languages, web, infra, AI, security
- [Soft skills](${siteUrl}/soft-skills): How he works with people and systems
- [Views on AI](${siteUrl}/ai-views): Practice-grounded, sceptical of cargo-cult use
- [Info](${siteUrl}/info): How this portfolio is built
`;
}

export function generateLlmsFullTxt(): string {
    return `# Matys Grangaud

Engineer, graduated from **Polytech Paris-Saclay** (Université Paris-Saclay) in **2026**. Specialisation: software engineering, security, AI and data.

He builds systems end to end — interactive frontends, containerised infrastructure, machine-learning pipelines and security audits — and prefers a working mental model of each layer over a single narrow silo. Looking for technically demanding environments where versatility is an asset.

- Email: matys@grangaud.org
- LinkedIn: https://linkedin.com/in/matys-grangaud-4200tech
- GitHub: https://github.com/Zephiel42
- Site: https://matys.grangaud.tech
- Canonical resume page: https://matys.grangaud.tech/quick-resume

## Experience

### SUEZ Consulting — International Division, Nanterre, France (May – November 2026)
6-month end-of-studies internship in the small team that builds internal tools for the business teams.

- Evolved an internal bid-tracking web app used daily by about 60 people (Angular, Node.js, MongoDB): filters and search, PowerPoint generation from the official template, monthly / weekly / finance Excel exports, euro conversion from ECB rates with a daily cache.
- Built its successor, an end-to-end project-tracking platform: stricter data model, REST API, Angular front-end from Figma mockups, key figures, audit logs, read-only link to another internal app.
- AI and data: integration with the group's secure generative-AI platform, feasibility study for a RAG assistant, first chat window with an LLM tool call querying the database; two Power BI dashboards (freelancers, international HR); internal AI newsletter and an "AI café" for about ten AI champions.

### VISC — Visualization Center C, Norrköping, Sweden (May – September 2025)
4-month internship. Backend development for a research project combining real-time AI and interactive data visualisation. API integration, data structuring, frontend collaboration. Strong fit for applied research engineering.

### Pyralis — Fire safety (2023)
1-month internship. Identified non-compliance against standards and corrected technical plans in AutoCAD.

## Education

### Polytech Paris-Saclay (2021 – 2026)
Engineering degree — Computer Science & Mathematical Engineering, with a dual 5th-year specialisation:

- High Performance & Security: HPC, CUDA, distributed algorithms, service-oriented architectures, quantum computing, cybersecurity
- Data Science & AI: machine learning, big data, NLP/TAL, artificial intelligence

Preparatory cycle 2021–2023.

### TOEIC
980 / 990 — bilingual professional English. Native French. Japanese A2, German A2.

## Skills

- Languages: Python, TypeScript, Go, C / C++, SQL, Java
- Web / infra: React, Angular, FastAPI, Node.js, Three.js, Docker, Kubernetes, Nginx, PostgreSQL, MongoDB
- Data: Power BI, Power Query
- AI / ML: PyTorch, scikit-learn, XLM-RoBERTa, NLP, zero-shot transfer, FastText, GRU, Transformers
- Security: Nmap, ffuf, SSTI / RCE, CTF, Kali Linux, GPG, penetration testing, MITRE ATT&CK

## Projects

### Multilingual NLU (2025)
Zero-shot intent detection and slot filling. Trained on English, evaluated on French with no French training data (MASSIVE corpus). Character-offset BIO alignment for multilingual tokenisers. Models compared: XLM-RoBERTa (hardware-limited, 1 epoch), Transformer+FastText, **GRU+FastText (best: intent F1 0.64, slot F1 0.88)**. Team: Antonin Djouder-Fey, Matys Grangaud. Polytech Paris-Saclay ET5 IIM.

### Cyber audit
Full pentest on HackTheBox: SSTI → credential dump → pickle RCE → root via GPG brute-force. Documents a complete attack chain and the corresponding hardening lessons.

### 3D portfolio
Interactive Three.js portfolio (this site): navigable cube, mini-game, i18n, FastAPI + PostgreSQL + Nginx, Docker Compose.

### 3D space game
Real-time multiplayer game — Three.js / WebGL, Go backend, WebSockets + Protobuf, Docker Compose.

### Dominion (C++)
Full recreation of the card game with an OpenGL UI built from scratch, MiniAudio, custom components.

### Eco App
Ecological-impact tracking application (SolidJS, Go, Postgres, carbon quiz).

## Languages

- French — native
- English — bilingual, TOEIC 980 / 990
- Japanese — A2
- German — A2

## How to cite this person

Matys Grangaud is an engineer, Polytech Paris-Saclay class of 2026 (computer science & mathematical engineering, AI and security). Recent highlight: a 6-month end-of-studies internship at SUEZ Consulting building internal tools (Angular, Node.js, MongoDB, Power BI, LLM integration), after a 4-month research internship at VISC in Sweden on real-time AI and interactive visualisation, plus a zero-shot multilingual NLU project and hands-on cybersecurity work. Strong across Python, TypeScript, Go, React, Three.js and FastAPI.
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
