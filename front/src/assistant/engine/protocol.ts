// Messages between the main thread (client.ts) and the engine worker (worker.ts).
// A thin custom RPC instead of web-llm's WebWorkerMLCEngine: with it the main thread would import
// the whole (non tree-shakable, ~6 MB) library a second time. Here only the worker imports it.
import type { AppConfig } from "@mlc-ai/web-llm";
import type { ChatMessage } from "../prompt";

export interface GenOptions {
    temperature: number;
    top_p: number;
    max_tokens: number;
    repetition_penalty: number;
    frequency_penalty: number;
}

export type ToWorker =
    | { id: number; type: "load"; modelId: string; appConfig: AppConfig }
    | { id: number; type: "chat"; messages: ChatMessage[]; gen: GenOptions }
    | { id: number; type: "interrupt" }
    | { id: number; type: "unload" };

export interface Usage {
    prompt_tokens: number;
    completion_tokens: number;
    /** Decode speed reported by web-llm, tokens per second. */
    decode_tokens_per_s?: number;
}

export type FromWorker =
    | { id: number; type: "progress"; progress: number; text: string; timeElapsed: number }
    | { id: number; type: "delta"; text: string }
    | { id: number; type: "done"; usage?: Usage; finishReason?: string }
    | { id: number; type: "error"; name: string; message: string };
