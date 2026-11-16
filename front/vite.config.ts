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

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    const siteUrl = env.VITE_SITE_URL ?? "https://matys.grangaud.tech";
    return {
        plugins: [react(), copyPublicExceptIndex(), generateSeoFiles(siteUrl)],
        resolve: {
            alias: { src: path.resolve("src") },
        },
        build: {
            outDir: "dist",
            copyPublicDir: false,
        },
        ssr: {
            noExternal: [],   // keep all deps external in SSR (avoids bundling Three.js)
        },
        server: {
            port: 3000,
        },
    };
});
