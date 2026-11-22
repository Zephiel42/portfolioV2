// Main-thread view of web-llm's Cache API storage ("cache" backend), so the drawer can say
// "ready instantly" or delete a model without starting the 6 MB engine worker.
// Keys are the absolute artifact URLs; web-llm uses the scopes below.
import { modelLibUrl, modelUrl, type ModelSpec } from "../config";

const SCOPES = ["webllm/model", "webllm/config", "webllm/wasm"] as const;

async function openIfExists(name: string): Promise<Cache | null> {
    if (typeof caches === "undefined") return null;
    try {
        return (await caches.has(name)) ? await caches.open(name) : null;
    } catch {
        return null; // storage blocked (private mode, policies)
    }
}

/** Same test as web-llm's hasModelInCache: the tensor manifest and every shard it lists are cached. */
export async function isModelCached(spec: ModelSpec, origin: string): Promise<boolean> {
    const cache = await openIfExists("webllm/model");
    if (!cache) return false;
    const base = modelUrl(origin, spec);
    try {
        const manifest = await cache.match(new URL("tensor-cache.json", base).href);
        if (!manifest) return false;
        const { records } = (await manifest.json()) as { records: { dataPath: string }[] };
        for (const r of records) {
            if (!(await cache.match(new URL(r.dataPath, base).href))) return false;
        }
        return true;
    } catch {
        return false;
    }
}

/** Removes every cached artifact of this model (weights, tokenizer, config, library). */
export async function deleteModelFromCache(spec: ModelSpec, origin: string): Promise<void> {
    const prefix = modelUrl(origin, spec);
    const lib = modelLibUrl(origin, spec);
    for (const scope of SCOPES) {
        const cache = await openIfExists(scope);
        if (!cache) continue;
        for (const req of await cache.keys()) {
            if (req.url.startsWith(prefix) || req.url === lib) await cache.delete(req);
        }
    }
}

/** Checks the server actually hosts this model (a missing /llm volume must not look like a broken GPU). */
export async function isModelServed(spec: ModelSpec, origin: string): Promise<boolean> {
    try {
        const res = await fetch(new URL("mlc-chat-config.json", modelUrl(origin, spec)).href, { method: "HEAD" });
        const type = res.headers.get("content-type") ?? "";
        // An SPA fallback answering index.html with 200 would otherwise look like success.
        return res.ok && !type.includes("text/html");
    } catch {
        return false;
    }
}

/** Free browser storage in bytes, when the browser tells. */
export async function freeStorageBytes(): Promise<number | null> {
    try {
        const est = await navigator.storage?.estimate?.();
        if (!est || est.quota === undefined) return null;
        return est.quota - (est.usage ?? 0);
    } catch {
        return null;
    }
}
