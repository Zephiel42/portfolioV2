import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createTrack } from "../../sim/track";
import { ResourceTracker } from "../../../world/render/ResourceTracker";
import { Billboards } from "../Billboards";
import { newShipPath } from "../cameraRig";
import { FADE_TIME, LANDING_TIME, TAKEOFF_TIME, landingPose, takeoffPose } from "../Flight";
import { createVoyageUniforms } from "../shaders";
import { ShipRig } from "../ShipRig";

describe("exhaust ribbons", () => {
    it("stay a short plume whatever the frame rate (no stretched quads to stale points)", () => {
        const track = createTrack(7);
        const T = new ResourceTracker();
        const U = createVoyageUniforms();
        const rig = new ShipRig(T, U, null);
        const bb = new Billboards(64, U, T);
        const cam = new THREE.PerspectiveCamera();
        const path = newShipPath();
        const fx = { thrust: 1, invuln: 0, magnet: 0, reducedMotion: false };
        const v = new THREE.Vector3();
        const n = new THREE.Vector3();
        // Sparse frames (headless browsers): 0.1 s and 20 u per frame, plus sideways jumps.
        for (const [ds, dt] of [
            [20, 0.1],
            [0.6, 1 / 60],
            [35, 0.1],
        ] as const) {
            for (let i = 0; i < 40; i++) {
                path.s += ds;
                path.x = Math.sin(i) * 4;
                rig.pose(track, path);
                cam.position.copy(rig.root.position).add(v.set(0, 3, 9));
                bb.begin();
                rig.update(dt, fx, cam, bb);
                bb.end();
                const pos = rig.exhaust.geometry.getAttribute("position");
                // One ribbon per nozzle: the two pods and the main engine.
                const ribbons = 3;
                const per = pos.count / ribbons;
                for (let t = 0; t < ribbons; t++) {
                    n.fromBufferAttribute(pos, t * per).add(v.fromBufferAttribute(pos, t * per + 1)).multiplyScalar(0.5);
                    for (let k = 0; k < per; k++) expect(v.fromBufferAttribute(pos, t * per + k).distanceTo(n)).toBeLessThan(2.2);
                }
            }
        }
        rig.reset();
        expect(rig.exhaust.visible).toBe(false);
        T.dispose();
    });
});

describe("flight timelines", () => {
    it("take off from the cube into the voyage", () => {
        expect(takeoffPose(0, false).world).toBe(true);
        expect(takeoffPose(TAKEOFF_TIME, false)).toMatchObject({ world: false, voyageK: 1, done: true });
        let prev = -1;
        for (let t = 0; t <= TAKEOFF_TIME; t += 0.05) {
            const k = takeoffPose(t, false).voyageK;
            expect(k).toBeGreaterThanOrEqual(prev - 1e-12);
            prev = k;
        }
        expect(takeoffPose(FADE_TIME, true).done).toBe(true);
    });

    it("land back on the cube", () => {
        expect(landingPose(0, false)).toMatchObject({ world: false, voyageK: 0 });
        expect(landingPose(LANDING_TIME, false)).toMatchObject({ world: true, done: true });
        expect(landingPose(FADE_TIME, true).done).toBe(true);
    });
});
