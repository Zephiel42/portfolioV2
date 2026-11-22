# AI guide (client-side assistant)

A chat drawer on the cube page (`/`) that answers questions about the portfolio: profile, experience,
projects, skills and education. A small language model runs **in the visitor's browser** (WebLLM on
WebGPU). Nothing a visitor types leaves the device, and every file comes from this site's own origin.

## How it works

```
ChatLauncher (home chunk, tiny)
  └─ click ─► import("./index")  ← lazy chunk: drawer, session, retrieval, knowledge base (~93 kB)
                 └─ "Start" ─► new Worker(engine/worker.ts)  ← separate file: @mlc-ai/web-llm (~6.1 MB, 2.2 MB gzip)
                                  └─ downloads /llm/<model>/… once, then reads it from the Cache API
```

For each question:

1. **Retrieval** (`retrieval.ts`): BM25 over the knowledge base, with FR/EN accent folding,
   stopwords, light stemming and a bilingual synonym table (stage ⇄ internship, compétences ⇄ skills…).
   It picks the top 4 chunks, at most 2 per page, and boosts chunks in the conversation language.
   - English and French copies of the same section count once (the reply-language copy is kept).
   - Past the first two, a result must score at least 55 % of the best one; `/quick-resume`
     summaries must reach 80 %, so a sentence naming every job does not leak into a SUEZ question.
   - Overview chunks (one line per project, internship or degree, with its path) are matched only
     when the whole question is about a category ("what are his projects?", "liste ses stages").
2. **Answerability gate** (`isAnswerable`): if the retrieved pages do not cover the question's
   words, the model is not called. The guide says it did not find the information and links
   related pages. This catches "favourite colour?", "GPA?" and off-topic or prompt-injection requests.
3. **Prompt** (`prompt.ts`):
   - The system prompt holds the rules (grounded answers only, say "I don't know", cite `[/path]`,
     reply in the question's language, no e-mails or URLs), a short profile, and the list of pages.
   - The retrieved excerpts go only into the current user turn, followed by a short reminder of the rules.
   - Past turns are re-sent as the bare question and answer, without their excerpts, to save context.
     Because of that, web-llm cannot reuse its KV cache across turns: every question prefills the
     system prompt, history and question again (about 1–1.4k tokens). This costs some latency on
     slow GPUs, in exchange for more room for page content.
   - Older turns are dropped first, then the least relevant excerpts, so the prompt stays within
     the 4k context.
4. **Citations** (`citations.ts`): `[/path]`, `[/a, /b]`, `[label](/path)` and bare known paths are
   parsed, and each is checked against the known routes. Unknown paths are removed, and e-mail
   addresses or URLs become a link to `/contact`. Valid citations render as chips that open the page
   in the embedded panel. If the model cites nothing, the retrieved pages appear as "Related pages".

The **knowledge base** (`knowledge/kb.generated.json`, about 63 kB) is built by
`knowledge/kb.test.ts`:

- It renders every content page in English and French, the same way the prerender does.
- It splits each page by heading and strips the "close panel" hints, e-mails, URLs and domains.
- It adds hand-written chunks for `/contact`, `/reading`, `/quick-resume` and site navigation, plus
  the English fact sheet from `seo.ts` and generated overviews of projects, experience and education.
- The test also checks the result:
  - every path is a real route in `App.tsx` and `PAGE_META`;
  - every citable route has content in both languages;
  - no e-mail address or URL;
  - the size stays within budget.

**After editing page text**, refresh the knowledge base:

```bash
npx vitest run -u src/assistant/knowledge
```

A plain `npm test` fails while the knowledge base is out of date.

## Models

These are pinned in `models.json`, the single source for the browser code and the fetch script.

| Model (MLC build) | Download | VRAM | Used when |
|---|---|---|---|
| Qwen2.5-1.5B-Instruct q4f16_1 | 882 MB | ~1.6 GB | default (desktop, GPU with `shader-f16`) |
| Qwen2.5-1.5B-Instruct q4f32_1 | 882 MB | ~1.9 GB | default size, GPU without `shader-f16` |
| Qwen2.5-0.5B-Instruct q4f16_1 | 291 MB | ~0.95 GB | "Light" model: touch devices, ≤ 4 GB RAM, or after a GPU memory error |
| Qwen2.5-0.5B-Instruct q4f32_1 | 291 MB | ~1.1 GB | light, no `shader-f16` |

How a model is chosen:

- `engine/capabilities.ts` checks for `navigator.gpu`, gets a high-performance adapter, then checks
  `shader-f16` and the device class.
- The visitor can switch between Standard and Light. The choice is remembered in `localStorage`.
- `@mlc-ai/web-llm` is pinned to **0.2.89**, which uses the model libraries from `v0_2_87/base`.
  `__tests__/config.test.ts` fails if a web-llm upgrade changes that family or the library names.
- When upgrading web-llm, update `models.json` (library commit and SRI hashes), then run the fetch
  script again.

## Serving the model files

The files are not in git and not in the Docker image. Download them into `<repo>/llm-models/`
(gitignored):

```bash
cd front
npm run fetch-llm -- --dry-run          # list every file and its size, download nothing
npm run fetch-llm                       # all 4 variants, ~2.3 GB
npm run fetch-llm -- --models=1.5B      # only the standard size (f16 + f32), ~1.76 GB
npm run fetch-llm -- --verify           # re-hash what is already there
```

The script fetches exactly what web-llm 0.2.89 reads:

- `mlc-chat-config.json`, `tokenizer.json`, `tensor-cache.json`, and every shard that
  `tensor-cache.json` lists, from `huggingface.co/mlc-ai/<id>/resolve/<pinned commit>/`;
- the WebGPU library from `binary-mlc-llm-libs` at a pinned commit.

It checks every shard against its Hugging Face LFS sha256, the small config and tokenizer files
against their git blob SHA-1, and every library against its SRI hash. It resumes partial downloads
(a `.part` that is already complete is just verified and moved into place), skips files that are already complete, and sends a generic User-Agent
with no personal data.

Layout, served as `/llm/...`:

```
llm-models/
  Qwen2.5-1.5B-Instruct-q4f16_1-MLC/resolve/<sha>/{mlc-chat-config.json, tokenizer.json, tensor-cache.json, params_shard_*.bin}
  …
  libs/v0_2_87/<libsRepoCommit, first 10 chars>/Qwen2-1.5B-Instruct-q4f16_1_cs1k-webgpu.wasm …
```

- **Production:**
  - `docker-compose.yml` bind-mounts `./llm-models` read-only into the `front` container at
    `/usr/share/nginx/llm`.
  - `front/nginx.conf` serves `location ^~ /llm/`:
    - a real 404 for a missing file, never the SPA's `index.html`, which the browser cache would store;
    - `Cache-Control: immutable` for one year, which is safe because every path contains a commit
      (the weights' Hugging Face commit, or the libraries' `binary-mlc-llm-libs` commit prefix);
    - explicit types: `application/wasm`, `application/json`, `application/octet-stream` for `.bin`;
    - gzip off, GET/HEAD only. Range requests are supported by nginx.
  - The mount uses `create_host_path: false`: run `npm run fetch-llm` (as your normal user) **before**
    `docker compose up`, otherwise Compose refuses to start `front`. This stops Docker from creating a
    root-owned empty `llm-models/` that the fetch script could not write to later. The files must be
    world-readable (the default umask is fine).
  - The public proxy (`nginx/nginx.conf`) limits `/llm/` to 4 parallel connections per IP and throttles
    a client to 20 MB/s after its first 50 MB, so one visitor cannot drain the server's bandwidth
    by looping downloads.
  - Fetch the files on the server, then restart nothing: nginx reads the mounted directory directly.
- **Dev (`npm start`):** a small Vite middleware serves `/llm/` from `../llm-models`, or from
  `LLM_MODELS_DIR`.
- **Without the files:** the drawer says the assistant is "not installed on this server yet" and
  links the main pages.

## Content Security Policy

The reverse proxy's CSP (`nginx/nginx.conf`) needs a single addition: `'wasm-unsafe-eval'` in
`script-src`, which lets WebAssembly compile. `eval()` stays blocked. Everything else is already
covered:

- the worker is a same-origin `/assets/worker-*.js` (`worker-src 'self'`);
- the model files are same-origin (`connect-src 'self'`).

No third-party origin is contacted at runtime. web-llm's built-in Hugging Face and GitHub URLs are
used only when no `appConfig` is passed, and `config.ts` always passes one.

## States of the drawer

| State | When |
|---|---|
| checking | probing WebGPU, the browser cache and the server files |
| unsupported | no secure context, no WebGPU, or no adapter: the reason is shown, with links to pages |
| unavailable | the server does not host the selected model |
| idle | model choice, size warning (MB), privacy note, low-storage warning, **Start**. If the model is cached, "ready almost instantly" |
| loading | progress bar (`role=progressbar`), MB downloaded, **Cancel**. Shards already fetched stay cached, so the next Start resumes |
| ready / generating | streaming answer, **Stop**, starter questions, clear conversation |
| error | network, storage, GPU-memory or GPU error, **Try again**, and "Use the light model" when it applies |

Other behaviour:

- "Delete the downloaded model" (two clicks to confirm) removes every cached artifact of all four
  variants.
- Accessibility:
  - non-modal `role="dialog"`; focus moves in on open and returns to the launcher on close;
  - Escape closes the drawer, but closes the page panel first when one is open on top;
  - one `aria-live` announcement when an answer starts and one when it is complete, never token by token.

## Bundle guarantees

`scripts/check-bundle.mjs`, which runs as the last step of `npm run build`, fails the build in any
of these cases:

- the entry chunk contains three.js or web-llm markers (`@mlc-ai`, `web-llm`, `MLCEngine`);
- the `Home-*.js` chunk contains web-llm;
- web-llm appears in any file other than the `worker-*.js` engine worker.

SSR and prerender never import `src/assistant/*`: only the lazily loaded `Home` does.

## Limits

- Small on-device models make mistakes. The 0.5B model in particular rambles and can merge facts
  from different pages. The gate, the prompt and the citation filter reduce this but cannot rule it
  out, so the drawer tells visitors to check the cited pages.
- WebGPU is needed: recent Chrome and Edge on desktop, Safari 26+, and Android Chrome on recent GPUs.
  Firefox only has it on some platforms. Elsewhere the drawer shows links instead.
- The first download is large (291 MB or 882 MB), even though it happens only once.
- `/reading` content (community book list) is loaded at runtime, so the guide only knows what the page is for.
