import { describe, expect, it } from "vitest";
import { buildLadder, FrameGovernor, type PerfStep } from "../governor";
import { classifyGpu } from "../gpu";

const brief = (s: PerfStep) => `${s.dpr}${s.msaa ? "+msaa" : ""}${s.low ? " low" : ""}`;

/** Feed `seconds` of frames `ms` apart; returns how many times the step changed. */
function run(g: FrameGovernor, ms: number, seconds: number): number {
    let changes = 0;
    for (let t = 0; t < seconds * 1000; t += ms) if (g.sample(ms)) changes++;
    return changes;
}

describe("buildLadder", () => {
    it("goes MSAA off, then resolution down to 1, then low quality, then down to 0.75", () => {
        expect(buildLadder({ maxDpr: 2, high: true, msaa: true }).map(brief)).toEqual([
            "2+msaa", "2", "1.75", "1.5", "1.25", "1", "1 low", "0.75 low",
        ]);
        expect(buildLadder({ maxDpr: 1, high: true, msaa: true }).map(brief)).toEqual(["1+msaa", "1", "1 low", "0.75 low"]);
    });

    it("skips MSAA on touch devices and the high part when starting low", () => {
        expect(buildLadder({ maxDpr: 1.5, high: true, msaa: false }).map(brief)).toEqual(["1.5", "1.25", "1", "1 low", "0.75 low"]);
        expect(buildLadder({ maxDpr: 1, high: false, msaa: true }).map(brief)).toEqual(["1 low", "0.75 low"]);
    });

    it("handles pixel ratios that are not multiples of the step", () => {
        expect(buildLadder({ maxDpr: 1.1, high: true, msaa: false }).map(brief)).toEqual(["1.1", "1", "1 low", "0.75 low"]);
        expect(buildLadder({ maxDpr: 0.9, high: true, msaa: false }).map(brief)).toEqual(["0.9", "0.9 low", "0.75 low"]);
    });
});

describe("FrameGovernor", () => {
    const desktop = () => new FrameGovernor(buildLadder({ maxDpr: 1, high: true, msaa: true }));

    it("keeps full quality at a steady 60 fps, with the odd dropped frame", () => {
        const g = desktop();
        for (let i = 0; i < 600; i++) g.sample(i % 40 === 0 ? 33.4 : 16.7);
        expect(g.index).toBe(0);
    });

    it("steps down when a 60 Hz display only gets ~45 fps, and settles once it is smooth", () => {
        const g = desktop();
        run(g, 16.7, 1); // the refresh rate is learnt from smooth frames
        expect(run(g, 22, 2.6)).toBe(1); // about 2 s of sustained slowness per step
        expect(brief(g.step)).toBe("1");
        // Still slow without MSAA: on to the low pipeline.
        run(g, 22, 3);
        expect(brief(g.step)).toBe("1 low");
        // Smooth now: it stays there (no flicker back to the high pipeline).
        run(g, 16.7, 10);
        expect(brief(g.step)).toBe("1 low");
    });

    it("takes two steps at once when frames are very slow", () => {
        const g = desktop();
        run(g, 16.7, 1);
        run(g, 50, 2);
        expect(g.index).toBe(2);
    });

    it("ignores a single slow second (another app, a page load)", () => {
        const g = desktop();
        run(g, 16.7, 1);
        run(g, 30, 0.75);
        run(g, 16.7, 5);
        expect(g.index).toBe(0);
    });

    it("does not degrade on a smooth 48 Hz panel", () => {
        const g = desktop();
        run(g, 20.8, 10);
        expect(g.index).toBe(0);
    });

    it("steps down a machine stuck at 30 fps from its very first frame", () => {
        const g = desktop();
        run(g, 33.3, 10);
        expect(g.step.low).toBe(true);
    });

    it("still measures a machine below 4 fps", () => {
        const g = desktop();
        run(g, 300, 12);
        expect(g.index).toBeGreaterThan(0);
    });

    it("ignores stalls and duplicate callbacks", () => {
        const g = desktop();
        for (let i = 0; i < 100; i++) {
            g.sample(16.7);
            g.sample(1500);
            g.sample(0.5);
        }
        expect(g.index).toBe(0);
    });

    it("climbs back up the resolution on a fast high-refresh display, not across MSAA", () => {
        const g = new FrameGovernor(buildLadder({ maxDpr: 2, high: true, msaa: true }));
        run(g, 6.9, 0.5); // 144 Hz
        run(g, 25, 8);
        const low = g.index;
        expect(low).toBeGreaterThan(2);
        run(g, 6.9, 30);
        expect(g.index).toBeLessThan(low);
        expect(g.step.msaa).toBe(false);
    });
});

describe("classifyGpu", () => {
    it("spots software renderers", () => {
        for (const n of [
            "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
            "llvmpipe (LLVM 15.0.7, 256 bits)",
            "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)",
        ]) expect(classifyGpu(n)).toBe("software");
    });

    it("flags old and entry-level integrated graphics", () => {
        for (const n of [
            "ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0, D3D11)",
            "ANGLE (Intel, Intel(R) HD Graphics 500 Direct3D11 vs_5_0 ps_5_0, D3D11)",
            "ANGLE (Intel, Intel(R) UHD Graphics 600 Direct3D11 vs_5_0 ps_5_0, D3D11)",
            "Mesa Intel(R) HD Graphics (BDW GT2)",
        ]) expect(classifyGpu(n)).toBe("weak");
    });

    it("leaves recent chips to the governor", () => {
        for (const n of [
            "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)",
            "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)",
            "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)",
            "Apple M1",
            "Intel(R) HD Graphics 620",
            "",
        ]) expect(classifyGpu(n)).toBe("ok");
    });
});
