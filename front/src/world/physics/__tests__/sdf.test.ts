import { describe, expect, it } from "vitest";
import { faceToLocal } from "../../layout/faceFrames";
import { buildColliders, makeHit, pyramidHeightForSlope, sdBox, sdPyramid, sdScene } from "../sdf";

describe("sdBox", () => {
    it("distances outside, inside and at corners", () => {
        expect(sdBox(2, 0, 0, 1, 1, 1)).toBeCloseTo(1, 12);
        expect(sdBox(0, 0.5, 0, 1, 1, 1)).toBeCloseTo(-0.5, 12);
        expect(sdBox(2, 2, 2, 1, 1, 1)).toBeCloseTo(Math.sqrt(3), 12);
        expect(sdBox(1, 0, 0, 1, 2, 3)).toBeCloseTo(0, 12);
    });
});

describe("sdPyramid", () => {
    const w = 2;
    const h = pyramidHeightForSlope(w, 38);
    it("height matches the slope", () => {
        expect(Math.atan2(h, w / 2) * (180 / Math.PI)).toBeCloseTo(38, 9);
    });
    it("apex, base and inside", () => {
        expect(sdPyramid(0, h + 1, 0, w, h)).toBeCloseTo(1, 6);
        expect(sdPyramid(0, -0.5, 0, w, h)).toBeCloseTo(0.5, 6);
        expect(sdPyramid(0, h * 0.3, 0, w, h)).toBeLessThan(0);
        expect(sdPyramid(3, 0, 0, w, h)).toBeCloseTo(2, 6); // beside the base edge
    });
    it("distance to a slope equals the offset along the slope normal", () => {
        const a = (38 * Math.PI) / 180;
        const nx = Math.sin(a), ny = Math.cos(a);
        // point on the +x slope, centre line, half way up
        const sx = w / 4, sy = h / 2;
        for (const off of [0.05, 0.3, 0.6]) {
            expect(sdPyramid(sx + nx * off, sy + ny * off, 0, w, h)).toBeCloseTo(off, 6);
        }
    });
});

describe("sdScene", () => {
    const cols = buildColliders([
        { face: "right", u: 1, v: -1, kind: "box", w: 1, h: 0.8 },
        { face: "top", u: 0, v: 0, kind: "pyramid", w: 2, h: pyramidHeightForSlope(2, 38) },
    ]);
    it("returns big cube distance far from shapes", () => {
        const hit = sdScene(cols, 0, 0, 7, makeHit());
        expect(hit.d).toBeCloseTo(2, 6);
        expect(hit.shapeId).toBe(-1);
        expect(hit.mat).toBe("face");
        expect(hit.n.z).toBeCloseTo(1, 6);
    });
    it("box placed in a face frame", () => {
        const p = faceToLocal("right", 1, -1, 0.8 + 0.25);
        const hit = sdScene(cols, p.x, p.y, p.z);
        expect(hit.d).toBeCloseTo(0.25, 6);
        expect(hit.shapeId).toBe(0);
        expect(hit.mat).toBe("box");
        expect(hit.n.x).toBeCloseTo(1, 4);
    });
    it("pyramid slope normal is tilted 38°", () => {
        const h = pyramidHeightForSlope(2, 38);
        const a = (38 * Math.PI) / 180;
        // +U = +x on top face; slope point at half height, offset 0.1 outward
        const p = { x: 0.5 + Math.sin(a) * 0.1, y: 5 + h / 2 + Math.cos(a) * 0.1, z: 0 };
        const hit = sdScene(cols, p.x, p.y, p.z);
        expect(hit.shapeId).toBe(1);
        expect(hit.mat).toBe("pyramid");
        expect(hit.d).toBeCloseTo(0.1, 5);
        expect(hit.n.x).toBeCloseTo(Math.sin(a), 3);
        expect(hit.n.y).toBeCloseTo(Math.cos(a), 3);
        expect(hit.n.z).toBeCloseTo(0, 3);
    });
});
