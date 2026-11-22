// Main-thread side of the engine: owns the worker, matches replies to requests.
// Module-level singleton: the drawer can unmount while a download continues in the background.
import { buildAppConfig, GENERATION, type ModelSpec } from "../config";
import type { ChatMessage } from "../prompt";
import type { FromWorker, ToWorker, Usage } from "./protocol";

export class EngineError extends Error {
    constructor(name: string, message: string) {
        super(message);
        this.name = name;
    }
}

interface Pending {
    resolve: (v: { usage?: Usage; finishReason?: string }) => void;
    reject: (e: Error) => void;
    onProgress?: (p: { progress: number; text: string }) => void;
    onDelta?: (text: string) => void;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export class EngineClient {
    private worker: Worker | null = null;
    private nextId = 1;
    private pending = new Map<number, Pending>();
    loadedModel: string | null = null;

    private ensureWorker(): Worker {
        if (this.worker) return this.worker;
        // Vite bundles this as a separate same-origin module worker (worker-src 'self').
        const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "assistant-engine" });
        w.onmessage = (e: MessageEvent<FromWorker>) => this.onMessage(e.data);
        w.onerror = (e) => this.failAll(new EngineError("WorkerError", e.message || "The assistant worker crashed."));
        this.worker = w;
        return w;
    }

    private onMessage(m: FromWorker) {
        const p = this.pending.get(m.id);
        if (!p) return;
        switch (m.type) {
            case "progress":
                p.onProgress?.({ progress: m.progress, text: m.text });
                break;
            case "delta":
                p.onDelta?.(m.text);
                break;
            case "done":
                this.pending.delete(m.id);
                p.resolve({ usage: m.usage, finishReason: m.finishReason });
                break;
            case "error":
                this.pending.delete(m.id);
                p.reject(new EngineError(m.name, m.message));
                break;
        }
    }

    private failAll(err: Error) {
        for (const p of this.pending.values()) p.reject(err);
        this.pending.clear();
        this.loadedModel = null;
    }

    private request(msg: DistributiveOmit<ToWorker, "id">, handlers: Omit<Pending, "resolve" | "reject"> = {}) {
        const id = this.nextId++;
        const worker = this.ensureWorker();
        return new Promise<{ usage?: Usage; finishReason?: string }>((resolve, reject) => {
            this.pending.set(id, { resolve, reject, ...handlers });
            worker.postMessage({ ...msg, id } as ToWorker);
        });
    }

    /** Downloads (or reads from cache) and compiles the model. Progress is 0..1. */
    async load(spec: ModelSpec, onProgress: (p: { progress: number; text: string }) => void): Promise<void> {
        if (this.loadedModel === spec.id) return;
        this.loadedModel = null;
        await this.request({ type: "load", modelId: spec.id, appConfig: buildAppConfig(location.origin) }, { onProgress });
        this.loadedModel = spec.id;
    }

    chat(messages: ChatMessage[], onDelta: (text: string) => void) {
        return this.request({ type: "chat", messages, gen: { ...GENERATION } }, { onDelta });
    }

    /** Stops the current answer; the chat promise then resolves with what was generated so far. */
    interrupt(): void {
        if (this.worker) void this.request({ type: "interrupt" }).catch(() => undefined);
    }

    async unload(): Promise<void> {
        if (!this.worker) return;
        await this.request({ type: "unload" }).catch(() => undefined);
        this.loadedModel = null;
    }

    /** Kills the worker (cancels a download; frees GPU memory). Cached files stay. */
    dispose(): void {
        this.worker?.terminate();
        this.worker = null;
        this.failAll(new EngineError("AbortError", "Cancelled."));
    }
}

export const engineClient = new EngineClient();
