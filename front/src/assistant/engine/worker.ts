// Engine worker: the only module that imports @mlc-ai/web-llm. Runs WebGPU inference off the main
// thread so the UI (and the 3D scene) never freeze. Bundled by Vite as a same-origin module worker.
import { MLCEngine } from "@mlc-ai/web-llm";
import type { FromWorker, ToWorker } from "./protocol";

// Typed locally: the project compiles against the DOM lib, not the webworker lib.
const scope = self as unknown as {
    postMessage(message: FromWorker): void;
    onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
};
const engine = new MLCEngine();
const post = (m: FromWorker) => scope.postMessage(m);
// web-llm clears its interrupt signal when a generation starts (after taking the model lock, before
// prefill), so a Stop sent in that window would be lost. Remember it here and re-apply it.
let stopRequested = false;

scope.onmessage = async ({ data: m }: MessageEvent<ToWorker>) => {
    try {
        switch (m.type) {
            case "load": {
                engine.setAppConfig(m.appConfig);
                engine.setInitProgressCallback((r) =>
                    post({ id: m.id, type: "progress", progress: r.progress, text: r.text, timeElapsed: r.timeElapsed }),
                );
                await engine.reload(m.modelId);
                post({ id: m.id, type: "done" });
                break;
            }
            case "chat": {
                stopRequested = false;
                const stream = await engine.chat.completions.create({
                    messages: m.messages,
                    stream: true,
                    stream_options: { include_usage: true },
                    ...m.gen,
                });
                let finishReason: string | undefined;
                let usage: Extract<FromWorker, { type: "done" }>["usage"];
                let reapplied = false;
                for await (const chunk of stream) {
                    if (stopRequested && !reapplied) {
                        // Stop pressed before or during prefill: stop at the next decode step.
                        reapplied = true;
                        await engine.interruptGenerate();
                    }
                    const choice = chunk.choices[0];
                    const text = choice?.delta?.content ?? "";
                    if (text && !stopRequested) post({ id: m.id, type: "delta", text });
                    if (choice?.finish_reason) finishReason = choice.finish_reason;
                    if (chunk.usage) {
                        usage = {
                            prompt_tokens: chunk.usage.prompt_tokens,
                            completion_tokens: chunk.usage.completion_tokens,
                            decode_tokens_per_s: chunk.usage.extra?.decode_tokens_per_s,
                        };
                    }
                }
                if (stopRequested) finishReason = "abort";
                post({ id: m.id, type: "done", usage, finishReason });
                break;
            }
            case "interrupt":
                // Each decode step yields to the event loop, so this lands while a stream is running.
                stopRequested = true;
                await engine.interruptGenerate();
                post({ id: m.id, type: "done" });
                break;
            case "unload":
                await engine.unload();
                post({ id: m.id, type: "done" });
                break;
        }
    } catch (e) {
        const err = e as Error;
        post({ id: m.id, type: "error", name: err?.name ?? "Error", message: String(err?.message ?? e) });
    }
};
