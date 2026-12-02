import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { PROOFS, SKILLS } from "../Skills";

// Routes declared in App.tsx (read as text: importing App would pull the 3D scene).
const appSource = readFileSync(path.resolve(__dirname, "../../../App.tsx"), "utf-8");
const appRoutes = new Set([...appSource.matchAll(/path="([^"]+)"/g)].map((m) => m[1]));

describe("skills page data", () => {
    it("only links proof to real routes", () => {
        for (const [key, proof] of Object.entries(PROOFS)) {
            expect(appRoutes.has(proof.path), `${key} -> ${proof.path}`).toBe(true);
        }
    });

    it("backs every proficient or used skill with a proof page or a note", () => {
        for (const s of SKILLS.filter((s) => s.level !== "familiar")) {
            expect(s.proof.length > 0 || !!s.note, s.name).toBe(true);
        }
    });

    it("lists each skill once", () => {
        const names = SKILLS.map((s) => s.name.toLowerCase());
        expect(new Set(names).size).toBe(names.length);
    });
});
