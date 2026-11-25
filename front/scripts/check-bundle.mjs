// Fails the build if heavy lazy-only code leaked into eagerly loaded chunks:
// - three.js (WebGLRenderer) or the AI assistant engine (@mlc-ai/web-llm) in the entry chunk;
// - web-llm in the entry or the Home chunk (it must live only in the assistant's engine worker).
import fs   from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir   = path.resolve(__dirname, "../dist");
const assetsDir = path.join(distDir, "assets");

const html  = fs.readFileSync(path.join(distDir, "index.html"), "utf-8");
const match = html.match(/<script\b[^>]*type="module"[^>]*\bsrc="([^"]+)"/)
           ?? html.match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*type="module"/);
if (!match) {
    console.error("check-bundle: no <script type=module src> found in dist/index.html");
    process.exit(1);
}

// Strings that survive minification in @mlc-ai/web-llm (class and package names).
const WEBLLM_MARKERS = ["@mlc-ai", "web-llm", "MLCEngine"];
const findWebLlm = (code) => WEBLLM_MARKERS.find((m) => code.includes(m));

const entryPath = path.join(distDir, match[1].replace(/^\//, ""));
const code      = fs.readFileSync(entryPath, "utf-8");
const kb        = (Buffer.byteLength(code) / 1024).toFixed(1);
let failed = false;

if (code.includes("WebGLRenderer")) {
    console.error(`check-bundle: FAIL, entry chunk ${match[1]} (${kb} KB) contains WebGLRenderer (three.js leaked into the main bundle)`);
    failed = true;
}
const entryMarker = findWebLlm(code);
if (entryMarker) {
    console.error(`check-bundle: FAIL, entry chunk ${match[1]} contains "${entryMarker}" (web-llm leaked into the main bundle)`);
    failed = true;
}

const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith(".js"));
for (const f of jsFiles.filter((f) => /^Home-[\w-]+\.js$/.test(f))) {
    const marker = findWebLlm(fs.readFileSync(path.join(assetsDir, f), "utf-8"));
    if (marker) {
        console.error(`check-bundle: FAIL, home chunk ${f} contains "${marker}" (the assistant must load on demand)`);
        failed = true;
    }
}

// The space shooter (src/game, marked by SHOOTER_BUILD_TAG) must stay in its lazy chunk: not in the
// entry chunk, not in Home (only `import type` and a dynamic import() may reference it from there).
const SHOOTER_TAG = "cube-shooter-v1";
if (code.includes(SHOOTER_TAG)) {
    console.error(`check-bundle: FAIL, entry chunk ${match[1]} contains the space shooter ("${SHOOTER_TAG}")`);
    failed = true;
}
for (const f of jsFiles.filter((f) => /^Home-[\w-]+\.js$/.test(f))) {
    if (fs.readFileSync(path.join(assetsDir, f), "utf-8").includes(SHOOTER_TAG)) {
        console.error(`check-bundle: FAIL, home chunk ${f} contains the space shooter (it must load on boarding / Launch)`);
        failed = true;
    }
}
const shooterChunks = jsFiles.filter((f) => fs.readFileSync(path.join(assetsDir, f), "utf-8").includes(SHOOTER_TAG));
if (!shooterChunks.length) {
    console.error(`check-bundle: FAIL, no chunk contains "${SHOOTER_TAG}" (the guard would no longer see the game)`);
    failed = true;
}

const withWebLlm = jsFiles.filter((f) => findWebLlm(fs.readFileSync(path.join(assetsDir, f), "utf-8")));
const strays = withWebLlm.filter((f) => !/^worker-[\w-]+\.js$/.test(f));
if (strays.length) {
    console.error(`check-bundle: FAIL, web-llm found outside the engine worker: ${strays.join(", ")}`);
    failed = true;
}

// Card mode must not download three.js: the entry and Home may reach three only through a dynamic
// import() (the lazy WorldCanvas chunk). Follows static `import ... from "./x.js"` edges between chunks;
// dynamic import("./x.js") and the "assets/x.js" strings of Vite's preload map do not match.
const STATIC_RE = /(?:\bimport|\bexport)\s*(?:[\w$*{}\s,]*?\bfrom\s*)?["']\.\/([\w.-]+\.js)["']/g;
const staticDeps = (f) => [...fs.readFileSync(path.join(assetsDir, f), "utf-8").matchAll(STATIC_RE)].map((m) => m[1]);
function reachable(start) {
    const seen = new Set();
    const stack = [start];
    while (stack.length) {
        const f = stack.pop();
        if (seen.has(f) || !fs.existsSync(path.join(assetsDir, f))) continue;
        seen.add(f);
        stack.push(...staticDeps(f));
    }
    return seen;
}
const threeChunks = jsFiles.filter((f) => /^three-[\w-]+\.js$/.test(f));
const worldChunks = jsFiles.filter((f) => /^WorldCanvas-[\w-]+\.js$/.test(f));
const homeChunks  = jsFiles.filter((f) => /^Home-[\w-]+\.js$/.test(f));
if (!threeChunks.length || !worldChunks.length || !homeChunks.length) {
    console.error("check-bundle: FAIL, expected three-*.js, WorldCanvas-*.js and Home-*.js chunks (the three.js guard would be blind)");
    failed = true;
}
for (const f of [path.basename(entryPath), ...homeChunks]) {
    const reach = reachable(f);
    const leak = threeChunks.find((c) => reach.has(c)) ?? [...reach].find((c) => fs.readFileSync(path.join(assetsDir, c), "utf-8").includes("WebGLRenderer"));
    if (leak) {
        console.error(`check-bundle: FAIL, ${f} statically imports ${leak} (card mode would download three.js)`);
        failed = true;
    }
}
if (worldChunks.length && !worldChunks.some((w) => threeChunks.some((c) => reachable(w).has(c)))) {
    console.error("check-bundle: FAIL, the WorldCanvas chunk no longer imports the three chunk (the guard is blind)");
    failed = true;
}

if (failed) process.exit(1);
console.log(`check-bundle: OK, entry chunk ${match[1]} (${kb} KB) has no three.js and no web-llm`);
console.log(`check-bundle: OK, web-llm only in the assistant worker: ${withWebLlm.join(", ") || "(not present)"}`);
console.log(`check-bundle: OK, space shooter only in lazy chunk(s): ${shooterChunks.join(", ")}`);
console.log(`check-bundle: OK, three.js only behind the lazy WorldCanvas chunk (${worldChunks.join(", ")}); entry and Home load without it`);
