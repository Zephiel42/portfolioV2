import { describe, expect, it, vi } from "vitest";
import { MODE_KEY, likelyCube, parseMode, readStoredMode, resolveInitialMode, writeStoredMode } from "../viewMode";

const memory = (init: Record<string, string> = {}) => {
    const data = new Map(Object.entries(init));
    return {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        data,
    };
};
const throwing = {
    getItem: () => {
        throw new Error("blocked");
    },
    setItem: () => {
        throw new Error("blocked");
    },
};

describe("parseMode", () => {
    it("accepts the two modes in any case", () => {
        expect(parseMode("cards")).toBe("cards");
        expect(parseMode("CUBE")).toBe("cube");
        expect(parseMode(" Cards ")).toBe("cards");
    });
    it("rejects null and junk", () => {
        expect(parseMode(null)).toBeNull();
        expect(parseMode(undefined)).toBeNull();
        expect(parseMode("")).toBeNull();
        expect(parseMode("list")).toBeNull();
    });
});

describe("resolveInitialMode", () => {
    const yes = () => true;
    it("the URL param beats storage", () => {
        expect(resolveInitialMode({ param: "cards", stored: "cube", launch: false, webgl: yes })).toEqual({ mode: "cards", forced: false });
        expect(resolveInitialMode({ param: "cube", stored: "cards", launch: false, webgl: yes })).toEqual({ mode: "cube", forced: false });
    });
    it("uses storage without a param", () => {
        expect(resolveInitialMode({ param: null, stored: "cards", launch: false, webgl: yes }).mode).toBe("cards");
    });
    it("defaults to the cube", () => {
        expect(resolveInitialMode({ param: null, stored: null, launch: false, webgl: yes })).toEqual({ mode: "cube", forced: false });
    });
    it("?launch needs the cube, even over param=cards", () => {
        expect(resolveInitialMode({ param: "cards", stored: "cards", launch: true, webgl: yes }).mode).toBe("cube");
    });
    it("without WebGL, forces cards (even for param=cube)", () => {
        expect(resolveInitialMode({ param: "cube", stored: null, launch: false, webgl: () => false })).toEqual({ mode: "cards", forced: true });
        expect(resolveInitialMode({ param: null, stored: null, launch: true, webgl: () => false })).toEqual({ mode: "cards", forced: true });
    });
    it("does not probe WebGL when the candidate is cards", () => {
        const webgl = vi.fn(() => true);
        resolveInitialMode({ param: null, stored: "cards", launch: false, webgl });
        expect(webgl).not.toHaveBeenCalled();
    });
});

describe("stored mode", () => {
    it("round-trips through storage", () => {
        const s = memory();
        expect(readStoredMode(s)).toBeNull();
        writeStoredMode("cards", s);
        expect(s.data.get(MODE_KEY)).toBe("cards");
        expect(readStoredMode(s)).toBe("cards");
    });
    it("ignores junk values", () => {
        expect(readStoredMode(memory({ [MODE_KEY]: "grid" }))).toBeNull();
    });
    it("never throws on blocked storage", () => {
        expect(readStoredMode(throwing)).toBeNull();
        expect(() => writeStoredMode("cube", throwing)).not.toThrow();
    });
    it("works without any storage (node)", () => {
        expect(readStoredMode()).toBeNull();
        expect(() => writeStoredMode("cube")).not.toThrow();
    });
});

describe("likelyCube (prefetch decision)", () => {
    const yes = () => true;
    it("follows the param, then storage, then the cube default", () => {
        expect(likelyCube("", memory(), yes)).toBe(true);
        expect(likelyCube("", memory({ [MODE_KEY]: "cards" }), yes)).toBe(false);
        expect(likelyCube("?mode=cube", memory({ [MODE_KEY]: "cards" }), yes)).toBe(true);
        expect(likelyCube("?skip&mode=cards", memory(), yes)).toBe(false);
        expect(likelyCube("?launch=arena&mode=cards", memory(), yes)).toBe(true);
    });
    it("never prefetches the cube without WebGL (cards are forced)", () => {
        let probes = 0;
        const no = () => (probes++, false);
        expect(likelyCube("", memory(), no)).toBe(false);
        expect(likelyCube("?launch", memory(), no)).toBe(false);
        expect(likelyCube("?mode=cube", memory(), no)).toBe(false);
        expect(probes).toBe(3);
        // No probe when the visit starts in cards anyway.
        expect(likelyCube("?mode=cards", memory(), no)).toBe(false);
        expect(likelyCube("", memory({ [MODE_KEY]: "cards" }), no)).toBe(false);
        expect(probes).toBe(3);
    });
    it("is false without a DOM (default probe)", () => {
        expect(likelyCube("", memory())).toBe(false);
    });
});
