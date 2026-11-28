import { describe, expect, it } from "vitest";
import { htmlToLines } from "../knowledge/extract";

describe("knowledge extraction", () => {
    it("drops blocks marked data-kb-skip and keeps the rest", () => {
        const html = '<p>Kept text.</p><section data-kb-skip=""><h2>References</h2><ol><li>Turing (1950)</li></ol></section><p>Also kept.</p>';
        const text = htmlToLines(html).join("\n");
        expect(text).toContain("Kept text.");
        expect(text).toContain("Also kept.");
        expect(text).not.toContain("Turing");
        expect(text).not.toContain("References");
    });
});
