// Scene-building checks that need three.js but no WebGL: the procedural geometry, the instancing
// capacities over a whole voyage, the effect pools, event handling and disposal.

import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { DT, VIEW_AHEAD } from "../../sim/constants";
import { createSim, stepSim } from "../../sim/sim";
import { autopilot } from "../../sim/autopilot";
import { paceS } from "../../sim/track";
import type { SimEvent, SimInput } from "../../sim/types";
import { ResourceTracker } from "../../../world/render/ResourceTracker";
import { Billboards } from "../Billboards";
import {
    asteroidGeometry,
    chipGeometry,
    crystalGeometry,
    dartGeometry,
    debrisGeometry,
    gateGeometry,
    hexGeometry,
    iceGeometry,
    magnetGeometry,
    stationGeometry,
    trussGeometry,
} from "../geometry";
import { GameView } from "../GameView";
import { Hazards } from "../Hazards";
import { Particles } from "../Particles";
import { Pickups } from "../Pickups";
import { Scenery } from "../Scenery";
import { createVoyageUniforms } from "../shaders";

function checkAttributes(g: THREE.BufferGeometry): void {
    const pos = g.getAttribute("position");
    expect(pos).toBeTruthy();
    for (const name of ["normal", "color", "aFleck"]) {
        const a = g.getAttribute(name);
        expect(a, name).toBeTruthy();
        expect(a.count).toBe(pos.count);
    }
    const arr = pos.array as ArrayLike<number>;
    for (let i = 0; i < arr.length; i++) expect(Number.isFinite(arr[i])).toBe(true);
}

describe("procedural geometry", () => {
    it("asteroids have a mean radius of 1 and stay lumpy but bounded", () => {
        for (const seed of [1, 2, 3, 99]) {
            const g = asteroidGeometry(seed, 3);
            checkAttributes(g);
            const p = g.getAttribute("position");
            let sum = 0;
            let max = 0;
            let min = Infinity;
            const v = new THREE.Vector3();
            for (let i = 0; i < p.count; i++) {
                const r = v.fromBufferAttribute(p, i).length();
                sum += r;
                max = Math.max(max, r);
                min = Math.min(min, r);
            }
            const mean = sum / p.count;
            expect(mean).toBeGreaterThan(0.85);
            expect(mean).toBeLessThan(1.15);
            expect(max).toBeLessThan(1.6);
            expect(min).toBeGreaterThan(0.4);
            expect(max - min).toBeGreaterThan(0.15);
            g.dispose();
        }
    });

    it("ice, debris, truss and pickups have every attribute and the documented size", () => {
        for (const g of [iceGeometry(5), debrisGeometry(0, 1), debrisGeometry(1, 2), debrisGeometry(2, 3)]) {
            checkAttributes(g);
            g.computeBoundingSphere();
            expect(g.boundingSphere!.radius).toBeCloseTo(1.15, 2);
            g.dispose();
        }
        const t = trussGeometry();
        checkAttributes(t);
        t.computeBoundingBox();
        expect(t.boundingBox!.max.x).toBeLessThan(1.2);
        expect(t.boundingBox!.min.x).toBeGreaterThan(-1.2);
        expect(t.boundingBox!.max.y).toBeLessThan(1.25);
        t.dispose();
        for (const g of [crystalGeometry(), hexGeometry(), magnetGeometry(), chipGeometry(4), stationGeometry(7), gateGeometry(9.4), dartGeometry()]) {
            checkAttributes(g);
            g.dispose();
        }
    });
});

describe("instancing over a whole voyage", () => {
    it("never overflows a bucket, and writes only finite transforms", () => {
        const sim = createSim();
        const U = createVoyageUniforms();
        const T = new ResourceTracker();
        const hz = new Hazards(T, U, { quality: "high", voyage: sim.voyage, track: sim.track });
        const pk = new Pickups(T, U, sim.voyage, sim.track);
        const sc = new Scenery(T, U, sim.voyage, sim.track, "high");
        const bb = new Billboards(1400, U, T);
        let maxGlows = 0;
        let seen = 0;
        const meshes = [...hz.group.children, ...pk.group.children] as THREE.InstancedMesh[];
        for (let t = 0; t < sim.voyage.gateT + 5; t += 0.37) {
            const sR = paceS(t);
            sim.t = t;
            sim.s = sR;
            bb.begin();
            hz.update(sim, t, sR, t, bb);
            pk.update(sim, sR, t, [1, 1, 1], false, bb);
            sc.update(sR, 0.016, t, false, bb);
            sc.updateClouds(sR, bb);
            bb.end();
            maxGlows = Math.max(maxGlows, bb.count);
            for (const m of meshes) {
                expect(m.count).toBeLessThanOrEqual(m.instanceMatrix.count);
                seen += m.count;
                const arr = m.instanceMatrix.array;
                for (let i = 0; i < m.count * 16; i++) if (!Number.isFinite(arr[i])) throw new Error(`NaN in ${m.name}`);
            }
        }
        expect(seen).toBeGreaterThan(1000);
        expect(maxGlows).toBeLessThan(bb.capacity);
        T.dispose();
    });
});

describe("effects", () => {
    it("particles burst, age and die without leaking slots", () => {
        const p = new Particles(50);
        let n = 0;
        const rand = () => ((n = (n * 1103515245 + 12345) >>> 0) / 4294967296);
        p.burst(0, 0, 0, 0, 0, -30, 80, 1, 1, 1, 5, 0.5, 0.1, 0.04, rand);
        expect(p.alive).toBe(50);
        for (let i = 0; i < 120; i++) p.update(1 / 60);
        expect(p.alive).toBe(0);
    });
});

describe("GameView without WebGL", () => {
    const stubRenderer = { getSize: (v: THREE.Vector2) => v.set(1280, 720) } as unknown as THREE.WebGLRenderer;

    it("builds, reacts to every event type, resets and disposes", () => {
        const sim = createSim();
        for (const quality of ["high", "low"] as const) {
            const view = new GameView({ renderer: stubRenderer, quality, reducedMotion: quality === "low", touch: false, ship: null, voyage: sim.voyage, track: sim.track });
            // Fly a few seconds with the autopilot and feed every event to the view.
            const input: SimInput = { mode: "none", tx: 0, ty: 0, ax: 0, ay: 0 };
            for (let i = 0; i < 60 * 8; i++) {
                autopilot(sim, input);
                stepSim(sim, input, DT);
                for (let k = 0; k < sim.nEvents; k++) view.onEvent(sim.events[k], sim);
            }
            const ev = (type: SimEvent["type"], id = 0, value = 0): SimEvent => ({ type, id, value });
            for (const e of [ev("hit", 3, 2), ev("nearMiss", 4, 0.5), ev("pickup", 0, 0), ev("pickup", 1, 1), ev("pickup", 2, 2), ev("sector", 1), ev("gate", 0, 1), ev("destroyed"), ev("complete"), ev("magnetEnd")]) {
                expect(() => view.onEvent(e, sim)).not.toThrow();
            }
            view.setIntro(0.5);
            view.setOutro(0.5);
            view.setLeaving(0.5);
            view.clearFlight();
            view.setWarp(0.3);
            view.resize(390, 844);
            view.reset();
            view.setQuality(quality === "high" ? "low" : "high");
            expect(view.scene.children.length).toBeGreaterThan(5);
            view.dispose();
            expect(view.scene.children.length).toBe(0);
            view.dispose(); // idempotent
        }
        expect(VIEW_AHEAD).toBeGreaterThan(0);
    });

    it("follows the frame-rate governor down, never above the quality it was built with", () => {
        const sim = createSim();
        const high = new GameView({ renderer: stubRenderer, quality: "high", reducedMotion: false, touch: false, ship: null, voyage: sim.voyage, track: sim.track });
        high.setPerf(true, false);
        expect(high.highPipeline).toBe(true);
        high.setPerf(false, false); // MSAA off: still the high pipeline
        expect(high.highPipeline).toBe(true);
        high.setPerf(false, true);
        expect(high.highPipeline).toBe(false);
        high.dispose();

        const low = new GameView({ renderer: stubRenderer, quality: "low", reducedMotion: false, touch: false, ship: null, voyage: sim.voyage, track: sim.track });
        low.setPerf(true, false);
        expect(low.highPipeline).toBe(false);
        low.dispose();
    });
});
