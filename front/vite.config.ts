import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import path from "path";
import {
    applyPageMeta,
    generateLlmsFullTxt,
    generateLlmsTxt,
    generateRobotsTxt,
    generateSitemapXml,
} from "./src/seo";

function generateSeoFiles(siteUrl: string) {
    return {
        name: "generate-seo-files",
        apply: "build" as const,
        closeBundle() {
            const outDir = path.resolve("dist");
            fs.mkdirSync(outDir, { recursive: true });
            fs.writeFileSync(path.join(outDir, "sitemap.xml"), generateSitemapXml(siteUrl));
            fs.writeFileSync(path.join(outDir, "robots.txt"), generateRobotsTxt(siteUrl));
            fs.writeFileSync(path.join(outDir, "llms.txt"), generateLlmsTxt(siteUrl));
            fs.writeFileSync(path.join(outDir, "llms-full.txt"), generateLlmsFullTxt());

            const indexPath = path.join(outDir, "index.html");
            if (fs.existsSync(indexPath)) {
                const html = fs.readFileSync(indexPath, "utf-8");
                fs.writeFileSync(indexPath, applyPageMeta(html, "/", siteUrl));
            }
        },
    };
}

// Vite copies public/ to dist/ AFTER writing the built index.html, which
// would overwrite it with the plain public/index.html placeholder.
// This plugin disables the built-in copy and handles it manually,
// skipping public/index.html so the built one is preserved.
function copyPublicExceptIndex() {
    const skip = new Set([
        "index.html",
        "sitemap.xml",
        "robots.txt",
        "llms.txt",
        "llms-full.txt",
    ]);
    return {
        name: "copy-public-except-index",
        apply: "build" as const,
        closeBundle() {
            const publicDir = path.resolve("public");
            const outDir = path.resolve("dist");
            if (!fs.existsSync(publicDir)) return;

            function copyDir(src: string, dest: string) {
                fs.mkdirSync(dest, { recursive: true });
                for (const item of fs.readdirSync(src)) {
                    if (src === publicDir && skip.has(item)) continue;
                    const srcPath = path.join(src, item);
                    const destPath = path.join(dest, item);
                    if (fs.statSync(srcPath).isDirectory()) {
                        copyDir(srcPath, destPath);
                    } else {
                        fs.copyFileSync(srcPath, destPath);
                    }
                }
            }
            copyDir(publicDir, outDir);
        },
    };
}

// Dev only: serves the self-hosted AI assistant model files (fetched by scripts/fetch-llm.mjs into
// ../llm-models, outside git and outside the Docker build context) under /llm/, like nginx does in
// production. A missing file is a real 404: web-llm would otherwise cache the SPA's index.html.
function serveLlmModels(dir: string) {
    const types: Record<string, string> = {
        ".wasm": "application/wasm",
        ".json": "application/json",
        ".bin": "application/octet-stream",
    };
    return {
        name: "serve-llm-models",
        apply: "serve" as const,
        configureServer(server: { middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void } }) {
            const root = path.resolve(dir);
            server.middlewares.use((req, res, next) => {
                const url: string = req.url ?? "";
                if (!url.startsWith("/llm/")) return next();
                const rel = decodeURIComponent(url.slice("/llm/".length).split("?")[0]);
                const file = path.resolve(root, rel);
                if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
                    res.statusCode = 404;
                    res.end("Not found");
                    return;
                }
                res.setHeader("Content-Type", types[path.extname(file)] ?? "application/octet-stream");
                res.setHeader("Content-Length", fs.statSync(file).size);
                res.setHeader("Cache-Control", "no-cache");
                if (req.method === "HEAD") return res.end();
                fs.createReadStream(file).pipe(res);
            });
        },
    };
}

export default defineConfig(({ mode, isSsrBuild }) => {
    const env = loadEnv(mode, process.cwd(), "");
    const siteUrl = env.VITE_SITE_URL ?? "https://matys.grangaud.tech";
    return {
        plugins: [
            react(),
            copyPublicExceptIndex(),
            generateSeoFiles(siteUrl),
            serveLlmModels(env.LLM_MODELS_DIR ?? "../llm-models"),
        ],
        // The assistant's engine worker (src/assistant/engine/worker.ts) is emitted as an ES module
        // (the default iife format cannot code-split).
        worker: {
            format: "es" as const,
        },
        resolve: {
            alias: { src: path.resolve("src") },
        },
        build: {
            outDir: "dist",
            copyPublicDir: false,
            // Split three.js into its own chunk so it stays out of the entry bundle.
            // Not applied to the SSR build (deps are external there).
            rollupOptions: isSsrBuild
                ? undefined
                : { output: { manualChunks: { three: ["three"] } } },
        },
        ssr: {
            noExternal: [],   // keep all deps external in SSR (avoids bundling Three.js)
        },
        server: {
            port: 3000,
        },
    };
});
