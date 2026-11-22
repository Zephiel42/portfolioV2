import { describe, expect, it } from "vitest";
import kbJson from "../knowledge/kb.generated.json";
import type { KbChunk, KnowledgeBase } from "../knowledge/types";
import { buildMessages, buildSystemPrompt, buildUserTurn, estimateTokens } from "../prompt";
import { PROMPT_TOKEN_BUDGET } from "../config";

const kb = kbJson as KnowledgeBase;
const system = buildSystemPrompt(kb);
const chunk = (path: string, text: string): KbChunk => ({ id: path, path, lang: "en", title: "T", heading: "H", text });

describe("system prompt", () => {
    it("states the grounding, citation, language and privacy rules", () => {
        expect(system).toMatch(/ONLY facts/);
        expect(system).toMatch(/don't know/);
        expect(system).toMatch(/\[\/projects\/nlu\]/);
        expect(system).toMatch(/language the question is written in/);
        expect(system).toMatch(/Never write e-mail/);
    });

    it("lists every known page and contains no contact detail", () => {
        for (const path of Object.keys(kb.pages)) expect(system).toContain(`${path}: `);
        expect(system).not.toMatch(/@|https?:\/\/|linkedin\.com|github\.com/i);
    });

    it("leaves most of the context window for retrieval and the answer", () => {
        expect(estimateTokens(system)).toBeLessThan(1200);
    });

    it("is stable across calls (prefix caching)", () => {
        expect(buildSystemPrompt(kb)).toBe(system);
    });
});

describe("messages", () => {
    it("puts the system prompt first and the context with the last question only", () => {
        const msgs = buildMessages({
            system,
            history: [{ question: "Who is he?", answer: "An engineer [/about]." }],
            question: "Et à SUEZ ?",
            chunks: [chunk("/experience/suez", "Internship at SUEZ Consulting.")],
            replyLang: "fr",
            budget: PROMPT_TOKEN_BUDGET,
        });
        expect(msgs.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
        expect(msgs[1].content).toBe("Who is he?");
        expect(msgs[3].content).toContain("[/experience/suez] T — H\nInternship at SUEZ Consulting.");
        expect(msgs[3].content).toContain("QUESTION: Et à SUEZ ?");
        expect(msgs[3].content).toMatch(/Answer in French, using only the CONTEXT/);
    });

    it("says so when nothing was retrieved", () => {
        expect(buildUserTurn("Favourite colour?", [], "en")).toContain("(no matching page content)");
    });

    it("drops old turns, then context, to stay within budget", () => {
        const long = "x".repeat(3000);
        const history = Array.from({ length: 6 }, (_, i) => ({ question: `q${i}`, answer: long }));
        const chunks = [chunk("/a", long), chunk("/b", long), chunk("/c", long)];
        const budget = estimateTokens(system) + 2500;
        const msgs = buildMessages({ system, history, question: "q?", chunks, replyLang: "en", budget });
        const total = msgs.reduce((s, m) => s + estimateTokens(m.content), 0);
        expect(total).toBeLessThanOrEqual(budget);
        const last = msgs[msgs.length - 1].content;
        expect(last).toContain("[/a]");
        expect(last).not.toContain("[/c]");
        expect(msgs.length).toBe(2); // no room left for history
    });

    it("skips turns without an answer (e.g. interrupted before any token)", () => {
        const msgs = buildMessages({ system, history: [{ question: "a", answer: "" }], question: "b", chunks: [], replyLang: "en", budget: 4000 });
        expect(msgs.length).toBe(2);
    });
});
