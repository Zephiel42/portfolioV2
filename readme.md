# Portfolio - Matys Grangaud

Interactive 3D portfolio built around a big cube you can rotate (hold and drag). A small, slightly jelly cube lives on it with real per-face gravity: click a spot to jump there, click the void to jump onto another face. Each face is a section of the portfolio; standing on a glowing pad opens the corresponding page. First-time visitors land on `/welcome`.

**Stack:** React + Three.js · FastAPI · PostgreSQL · Nginx · Docker Compose

---

## Architecture

```text
Internet
   │
   ▼
Nginx (80 → 443 redirect, TLS termination)
   ├── /static/, /         → front  (React/Vite, port 3000)
   ├── /api/               → core   (FastAPI, port 5002)
   └── /ws                 → core   (WebSocket)

Anubis (PoW bot protection) sits in front of core on the Docker network.

Networks:
  public   — nginx, front, anubis, core
  internal — core, database  (no external routing)
```

| Service    | Role                       |
| ---------- | -------------------------- |
| `nginx`    | Reverse proxy + TLS        |
| `front`    | React SPA (Three.js scene) |
| `core`     | FastAPI REST API           |
| `database` | PostgreSQL                 |
| `anubis`   | PoW bot mitigation         |

---

## Cube faces

| Face   | Section    | Theme / props                                  | Pads                                                        |
| ------ | ---------- | ---------------------------------------------- | ----------------------------------------------------------- |
| Front  | Profile    | house, mailbox, arcade, books, robot           | About, Contact, Hobbies & Sports, Reading, AI               |
| Left   | Experience | office tower, glass pyramid, water tower       | VISC, Pyralis, SUEZ                                         |
| Top    | Education  | school, mountain                               | Polytech, TOEIC                                             |
| Bottom | Skills     | server rack, skill pyramid                     | Skills, Soft Skills                                         |
| Right  | Projects   | construction site, crane, crates               | Eco App, 3D Game, Dominion C++, Cyber Audit, NLU, Portfolio |
| Back   | Game       | launch deck with the boarding spaceship        | none (board the ship, then Launch)                          |

The quick resume and "About this site" (`/info`) are buttons in the top bar, not pads. `/sports` redirects to `/hobbies`, which now covers both.

Every face has a painted emblem and title (`front/src/world/render/FaceArtView.ts`). Its props are box and pyramid colliders dressed as themed objects (`front/src/world/render/PropsView.ts`): the little cube stands on the flat tops and slowly glides down the slopes. The layout is static, in `front/src/world/layout/worldLayout.ts`. The physics is custom TypeScript in `front/src/world/physics/` (`npm test` in `front/`).

The **Game** face holds a parked spaceship: jump onto the pad behind it (or click it, or the Board button) and the cube climbs aboard; **Launch** starts *Voyage*, a three-minute flight through a procedural 3D space at a fixed pace (nebula, asteroid belt, station wreck, comet tail, then an arrival gate). The player only moves the ship across its trail to dodge rocks, debris and meteors and to catch crystals and the odd shield or magnet: mouse or WASD / arrows on a computer, drag anywhere on a phone. The game is a lazy chunk in `front/src/game/` (pure, tested simulation in `sim/`, three.js view in `view/`, host, input, synthesized audio and React UI) that draws through the cube world's renderer; `npm run build` checks it stays out of the entry chunk. Debug URL: `/?skip&mode=cube&launch=arena&sector=3&demo=8&autopilot`.

The **Reading** pad opens a community book-recommendation page.

---

## Getting started

### 1. Secrets

Copy the example env file and fill in your values (or generate them):

```bash
cp .env.example .env
# then edit .env — replace both change_me values
# tip: openssl rand -hex 32
```

The `.env` file is gitignored. It must be present before running Docker Compose.

### 2. TLS certificates

Place your certificates in `certificats/`:

```text
certificats/certif.pem
certificats/certif-key.pem
```

For local dev you can generate a self-signed cert:

```bash
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout certificats/certif-key.pem \
  -out certificats/certif.pem
```

### 3. Run

```bash
docker compose up -d --build
```

Build and restart a single service (e.g. after editing the backend):

```bash
docker compose up -d --build core
```

Stop everything:

```bash
docker compose down
```

Wipe the database volume too:

```bash
docker compose down -v
```

### 4. Optional: AI guide model files

The cube page has an AI guide that runs in the visitor's browser (WebGPU). Its model files, about
2.3 GB for all four variants, are served from `./llm-models`. That folder is gitignored and
mounted read-only into the `front` container. Create it before `docker compose up`, either by running
the fetch below or with `mkdir llm-models`. Docker will not create it, so that it never ends up owned
by root. While it is empty, the guide says it is not installed yet. The public proxy limits `/llm/` to
4 connections per IP and 20 MB/s after the first 50 MB.

```bash
cd front && npm run fetch-llm -- --dry-run   # list the files
cd front && npm run fetch-llm                # download them into ../llm-models
```

Details: [front/src/assistant/README.md](front/src/assistant/README.md).

---

## API

All endpoints are under `/api/`. Reads are public. The two writes stay public because the scene and the reading page call them from the browser, and they are capped:

| Method | Path                         | Limits                                                                 |
| ------ | ---------------------------- | ---------------------------------------------------------------------- |
| GET    | `/api/objects?face=<face>`   | Legacy: the current front no longer calls it (layout is static).       |
| PATCH  | `/api/objects/{id}/position` | Movable objects only. `x`/`z` in ±25. 300 req/min/IP. Body ≤ 1 KB.   |
| GET    | `/api/books`                 | Top 20. Titles and authors are returned as plain text.                |
| POST   | `/api/books`                 | Title ≤ 100, author ≤ 80. 5 req/min and 40 req/hour per IP. 300 rows. |
| GET    | `/health`                    | —                                                                      |

```bash
curl -X PATCH https://your-domain/api/objects/3/position \
  -H "Content-Type: application/json" \
  -d '{"x": 1.5, "z": -2.0}'
```
