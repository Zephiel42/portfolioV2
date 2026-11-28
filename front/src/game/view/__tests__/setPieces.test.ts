// The view-only set pieces and the easter eggs: where they sit (never in the flyable disc, each in its
// sector), the Haskell comet's erratic but always-clear path, their geometry, and the renderers run
// over a whole voyage without WebGL.

import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { TRACK_RADIUS } from "../../sim/constants";
import { createVoyage } from "../../sim/director";
import { sectorAt } from "../../sim/sectors";
import { createTrack, newFrame, paceS } from "../../sim/track";
import type { Track } from "../../sim/types";
import { ResourceTracker } from "../../../world/render/ResourceTracker";
import { Billboards } from "../Billboards";
import { COMET_MAX_R, COMET_MIN_AHEAD, COMET_MIN_R, COMET_T0, COMET_T1, cometPose, newCometPose } from "../cometPath";
import { HaskellComet } from "../HaskellComet";
import {
    CLEARANCE,
    CONTAINER_DRIFT,
    CONTAINER_R,
    FERRIS_CLEARANCE,
    FERRIS_H,
    FERRIS_PORTRAIT,
    MOON_R,
    SET_PIECES,
    discGap,
    placePiece,
    planSetPieces,
    scatterContainers,
} from "../setPlan";
import {
    cargoContainer,
    cometNucleus,
    crystalAsteroid,
    deadSatellite,
    derelictCruiser,
    ferrisBody,
    ferrisClaw,
    haskellLogo,
    jellyfish,
    monolith,
    planetoid,
    ringSegment,
    stoneRing,
} from "../setPieceGeometry";
import { SetPieces } from "../SetPieces";
import { createVoyageUniforms } from "../shaders";

const SEEDS = [7, 1, 2, 3, 42, 1234];

function setup(seed: number): {
    track: Track;
    voyage: ReturnType<typeof createVoyage>;
} {
    const voyage = createVoyage(seed);
    return { voyage, track: createTrack(seed) };
}

describe("set piece placement", () => {
    it("keeps every piece clear of the flyable disc, in its sector, on several seeds", () => {
        for (const seed of SEEDS) {
            const { track } = setup(seed);
            const plan = planSetPieces(track);
            expect(plan.length).toBe(SET_PIECES.length);
            for (const p of plan) {
                const spec = SET_PIECES.find((s) => s.id === p.id)!;
                expect(sectorAt(spec.t), p.id).toBe(sectorAt(p.t));
                expect(Number.isFinite(p.px + p.py + p.pz)).toBe(true);
                if (spec.centred) continue;
                const gap = discGap(track, p.px, p.py, p.pz, p.s, 700) - p.radius;
                expect(gap, `${p.id} seed ${seed}`).toBeGreaterThanOrEqual((p.id === "ferris" ? FERRIS_CLEARANCE : CLEARANCE) - 0.01);
            }
        }
    });

    it("puts the pieces in their sectors (wrecks in the wreck field, Ferris at the departure...)", () => {
        const sector = (id: string) => sectorAt(SET_PIECES.find((s) => s.id === id)!.t);
        expect(sector("ferris")).toBe(0);
        for (const id of ["jellyA", "jellyB", "jellyC", "arch", "monolith"]) expect(sector(id), id).toBe(1);
        for (const id of ["crystalA", "crystalB"]) expect(sector(id), id).toBe(2);
        for (const id of ["cruiser", "satellite", "ringSegment"]) expect(sector(id), id).toBe(3);
        expect(sector("nucleus")).toBe(4);
    });

    it("stands Ferris on his moon, claws up, outside the disc but close enough to see (landscape and portrait)", () => {
        for (const seed of SEEDS) {
            const { track } = setup(seed);
            for (const p of [planSetPieces(track).find((q) => q.id === "ferris")!, placePiece(track, FERRIS_PORTRAIT, FERRIS_CLEARANCE)]) {
                const f = p.frame;
                // His feet on the moon's top, his body up to FERRIS_H above them, half as wide either side.
                const g = newFrame();
                let nearest = Infinity;
                for (const [dx, dy] of [
                    [0, MOON_R],
                    [0, MOON_R + FERRIS_H],
                    [FERRIS_H * 0.5, MOON_R + FERRIS_H * 0.6],
                    [-FERRIS_H * 0.5, MOON_R + FERRIS_H * 0.6],
                ]) {
                    const x = p.px + f.rx * dx + f.ux * dy;
                    const y = p.py + f.ry * dx + f.uy * dy;
                    const z = p.pz + f.rz * dx + f.uz * dy;
                    nearest = Math.min(nearest, discGap(track, x, y, z, p.s, 600, g));
                }
                expect(nearest).toBeGreaterThan(1);
                // Beside the flight lane (not behind the ship on screen), but near enough to read.
                expect(nearest).toBeLessThan(20);
                // The moon itself clear of the disc too.
                expect(discGap(track, p.px, p.py, p.pz, p.s, 700) - p.radius).toBeGreaterThanOrEqual(FERRIS_CLEARANCE - 0.01);
            }
        }
        // Portrait: tucked in closer to the lane than the landscape placement (narrow field of view).
        const { track } = setup(7);
        const land = planSetPieces(track).find((q) => q.id === "ferris")!;
        const port = placePiece(track, FERRIS_PORTRAIT, FERRIS_CLEARANCE);
        expect(Math.abs(port.x)).toBeLessThan(Math.abs(land.x));
    });

    it("centres the stone ring on a straight stretch, its blocks well outside the disc", () => {
        const { track } = setup(7);
        const p = planSetPieces(track).find((q) => q.id === "arch")!;
        expect(Math.hypot(p.x, p.y)).toBe(0);
        // Inner faces of the blocks (radius 17 - 2.2) stay clear of the disc at the ring's arc length...
        expect(17 - 2.2 - TRACK_RADIUS).toBeGreaterThan(CLEARANCE);
        // ...and the track barely bends while it passes through the ring (5 u deep).
        const f = newFrame();
        for (const d of [-4, 4]) {
            track.frameAt(p.s + d, f);
            const off = Math.hypot(f.px - (p.px + p.frame.tx * d), f.py - (p.py + p.frame.ty * d), f.pz - (p.pz + p.frame.tz * d));
            expect(off).toBeLessThan(0.3);
        }
    });

    it("scatters cargo containers through the wreck field, clear even as they drift", () => {
        for (const seed of SEEDS) {
            const { track, voyage } = setup(seed);
            const c = scatterContainers(track, voyage, 24);
            expect(c.count).toBeGreaterThanOrEqual(16);
            const wreck = voyage.sectors[3];
            const g = newFrame();
            for (let i = 0; i < c.count; i++) {
                if (i > 0) expect(c.s[i]).toBeGreaterThanOrEqual(c.s[i - 1]);
                expect(c.t[i]).toBeGreaterThan(wreck.t0);
                expect(c.t[i]).toBeLessThan(wreck.t1);
                expect(Math.hypot(c.drift[i * 3], c.drift[i * 3 + 1], c.drift[i * 3 + 2])).toBeLessThanOrEqual(CONTAINER_DRIFT + 1e-6);
                for (const dt of [-10, 10]) {
                    const x = c.pos[i * 3] + c.drift[i * 3] * dt;
                    const y = c.pos[i * 3 + 1] + c.drift[i * 3 + 1] * dt;
                    const z = c.pos[i * 3 + 2] + c.drift[i * 3 + 2] * dt;
                    expect(discGap(track, x, y, z, c.s[i], 300, g) - CONTAINER_R).toBeGreaterThan(CLEARANCE - 0.01);
                }
            }
        }
    });
});

describe("the Haskell comet", () => {
    it("only flies in the comets sector, once", () => {
        const P = newCometPose();
        expect(sectorAt(COMET_T0)).toBe(4);
        expect(sectorAt(COMET_T1)).toBe(4);
        for (const t of [0, 60, COMET_T0 - 0.01, COMET_T1 + 0.01, 175]) {
            cometPose(t, P);
            expect(P.active).toBe(false);
            expect(P.fade).toBe(0);
        }
        cometPose((COMET_T0 + COMET_T1) / 2, P);
        expect(P.active).toBe(true);
        expect(P.fade).toBe(1);
    });

    it("never enters the flyable disc and stays ahead of the camera", () => {
        const { track } = setup(7);
        const P = newCometPose();
        const f = newFrame();
        const g = newFrame();
        for (const calm of [false, true]) {
            for (let t = COMET_T0; t <= COMET_T1; t += 1 / 30) {
                cometPose(t, P, calm);
                expect(P.radius).toBeGreaterThanOrEqual(COMET_MIN_R);
                expect(P.radius).toBeLessThanOrEqual(COMET_MAX_R);
                expect(P.ahead).toBeGreaterThanOrEqual(COMET_MIN_AHEAD);
                expect(P.s).toBeCloseTo(paceS(t) + P.ahead, 6);
                track.frameAt(P.s, f);
                const x = f.px + f.rx * P.x + f.ux * P.y;
                const y = f.py + f.ry * P.x + f.uy * P.y;
                const z = f.pz + f.rz * P.x + f.uz * P.y;
                expect(discGap(track, x, y, z, P.s, 60, g)).toBeGreaterThan(3);
            }
        }
    });

    it("moves erratically: many reversals, darts back and forth, loops around the track", () => {
        const P = newCometPose();
        const dt = 1 / 60;
        let prevA = NaN;
        let prevAhead = NaN;
        let prevDA = 0;
        let prevDS = 0;
        let turnsA = 0;
        let turnsS = 0;
        let travelled = 0;
        let minA = Infinity;
        let maxA = -Infinity;
        for (let t = COMET_T0 + 1.6; t <= COMET_T1 - 1.8; t += dt) {
            cometPose(t, P);
            if (!Number.isNaN(prevA)) {
                const dA = P.angle - prevA;
                const dS = P.ahead - prevAhead;
                if (dA * prevDA < 0) turnsA++;
                if (dS * prevDS < 0) turnsS++;
                travelled += Math.abs(dA);
                prevDA = dA;
                prevDS = dS;
            }
            prevA = P.angle;
            prevAhead = P.ahead;
            minA = Math.min(minA, P.ahead);
            maxA = Math.max(maxA, P.ahead);
        }
        // An 8 s show: still several reversals both ways in its few seconds of play.
        expect(turnsA).toBeGreaterThanOrEqual(4);
        expect(turnsS).toBeGreaterThanOrEqual(4);
        // At least a full loop's worth of turning around the track, and big darts along it.
        expect(travelled).toBeGreaterThan(2 * Math.PI);
        expect(maxA - minA).toBeGreaterThan(60);
    });
});

describe("set piece geometry", () => {
    const check = (g: THREE.BufferGeometry, attrs: string[], maxR: number): void => {
        const pos = g.getAttribute("position");
        for (const a of attrs) {
            const at = g.getAttribute(a);
            expect(at, a).toBeTruthy();
            expect(at.count).toBe(pos.count);
        }
        const arr = pos.array as ArrayLike<number>;
        for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) throw new Error("NaN position");
        g.computeBoundingSphere();
        expect(g.boundingSphere!.radius).toBeLessThanOrEqual(maxR);
        g.dispose();
    };
    const lit = ["normal", "color", "aFleck"];
    const spec = (id: string) => SET_PIECES.find((s) => s.id === id)!.radius;

    it("builds every piece within its planned bounding radius, with every attribute", () => {
        for (const light of [false, true]) {
            check(derelictCruiser(3, light), lit, spec("cruiser"));
            check(ringSegment(4, light), lit, spec("ringSegment"));
        }
        check(deadSatellite(5), lit, spec("satellite"));
        check(crystalAsteroid(6, 13, 4), lit, spec("crystalA"));
        check(crystalAsteroid(7, 8, 3), lit, spec("crystalB"));
        check(cometNucleus(8, 22, 3), lit, spec("nucleus"));
        check(monolith(9), lit, spec("monolith"));
        check(stoneRing(10, 17), lit, 30);
        check(cargoContainer(), lit, CONTAINER_R);
        check(planetoid(11, 4), lit, 1.05);
        check(ferrisBody(16), lit, 4);
        check(ferrisClaw(1, 16), lit, 3.5);
        check(ferrisClaw(-1, 16), lit, 3.5);
        check(jellyfish(12, 8), ["normal", "aPart", "aT"], 6);
        check(haskellLogo(10.8, 0.9, 4.5), ["color"], 11.8);
    });

    it("draws the Haskell logo in its three purples on a darker disc", () => {
        const g = haskellLogo(10.8, 0.9, 1);
        const col = g.getAttribute("color");
        const seen = new Set<string>();
        for (let i = 0; i < col.count; i++) seen.add(`${col.getX(i).toFixed(3)},${col.getY(i).toFixed(3)},${col.getZ(i).toFixed(3)}`);
        // Disc, rim, and the three logo colours.
        expect(seen.size).toBe(5);
        g.dispose();
    });
});

describe("set pieces and the comet over a whole voyage (no WebGL)", () => {
    it("shows a few pieces at a time, writes finite lights, and flies the comet only in its window", () => {
        const { track, voyage } = setup(7);
        const U = createVoyageUniforms();
        const T = new ResourceTracker();
        for (const quality of ["high", "low"] as const) {
            const sp = new SetPieces(T, U, voyage, track, quality);
            const comet = new HaskellComet(T, U, track, quality);
            const bb = new Billboards(1600, U, T);
            const cam = new THREE.PerspectiveCamera();
            let maxVisible = 0;
            let cometFrames = 0;
            let seenFerris = false;
            for (let t = 0; t < voyage.gateT + 4; t += 0.25) {
                const s = paceS(t);
                const f = track.frameAt(s - 10, newFrame());
                cam.position.set(f.px, f.py + 3, f.pz);
                cam.lookAt(f.px + f.tx * 20, f.py + f.ty * 20, f.pz + f.tz * 20);
                bb.begin();
                sp.update(s, t, t, false, bb);
                comet.update(t, t, cam, false, bb);
                bb.end();
                maxVisible = Math.max(maxVisible, sp.visibleCount);
                if (comet.active) {
                    cometFrames++;
                    expect(t).toBeGreaterThanOrEqual(COMET_T0);
                    expect(t).toBeLessThanOrEqual(COMET_T1);
                    expect(Number.isFinite(comet.head.x + comet.head.y + comet.head.z)).toBe(true);
                }
                if (sp.group.getObjectByName("voyage-set-ferris")!.visible) seenFerris = true;
                expect(bb.count).toBeLessThan(200);
                const arr = (bb.mesh.geometry.getAttribute("iPos").array as Float32Array).subarray(0, bb.count * 3);
                for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) throw new Error(`NaN glow at t=${t}`);
            }
            expect(maxVisible).toBeGreaterThanOrEqual(2);
            expect(maxVisible).toBeLessThanOrEqual(5);
            expect(cometFrames).toBeGreaterThan(20);
            expect(seenFerris).toBe(true);
            // A jump back (Retry) is fine.
            sp.reset();
            bb.begin();
            sp.update(0, 0, 0, true, bb);
            bb.end();
        }
        T.dispose();
    });
});
