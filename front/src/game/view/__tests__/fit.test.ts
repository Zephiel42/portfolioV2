import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GameView } from "../GameView";

describe("arena camera fit", () => {
    for (const [w, h] of [
        [1280, 800],
        [600, 900],
    ]) {
        it(`shows the whole arena tightly at ${w}x${h}`, () => {
            const hw = w / h >= 0.9 ? 16 : 9;
            const hh = w / h >= 0.9 ? 10 : 14;
            const v = new GameView({ hw, hh, quality: "low", particles: 10, enemyCap: 4, pBulletCap: 4, eBulletCap: 4, shipModel: null });
            // Repeated resizes (the engine resizes the takeover on install and on every layout change)
            // must give the same fit: a stale far plane once pushed the camera out to the cap.
            v.resize(w * 2, h);
            v.resize(w, h);
            v.resize(w, h);
            const p = new THREE.Vector3();
            let maxX = 0;
            let maxY = 0;
            for (const [x, z] of [
                [-hw, -hh],
                [hw, -hh],
                [hw, hh],
                [-hw, hh],
            ]) {
                p.set(x, 0, z).project(v.camera);
                maxX = Math.max(maxX, Math.abs(p.x));
                maxY = Math.max(maxY, Math.abs(p.y));
            }
            expect(Math.max(maxX, maxY)).toBeLessThanOrEqual(1);
            expect(Math.max(maxX, maxY)).toBeGreaterThan(0.85);
            v.dispose();
        });
    }
});
