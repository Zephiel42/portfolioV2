import { describe, expect, it } from "vitest";
import { VIEW_AHEAD, VIEW_BEHIND, TRACK_RADIUS, SHIP_LIMIT, SHIP_MAX_SPEED } from "../../sim/constants";
import { createVoyage } from "../../sim/director";
import { buildSectors } from "../../sim/sectors";
import { createTrack, newFrame } from "../../sim/track";
import { fbm3, hash3, valueNoise3 } from "../noise";
import { FADE_AFTER, FADE_BEFORE, LOOKS, blendLook, newRuntimeLook, newSkyBlend, skyBlend, srgb } from "../palette";
import { BAKE_STEPS, newBakeJob, planBake, type SkySlot } from "../skyPlan";
import { EMERGE_MIN, ViewWindow, emergeScale, lowerBound, maxInWindow, rangeWeight, upperBound } from "../windowing";
import { CameraRig, INTRO_BACK, RIG, baseFov, newCameraPose, newRigInput, newShipPath, shipPath, type Flight } from "../cameraRig";

describe("noise", () => {
    it("is deterministic and bounded", () => {
        expect(hash3(1, 2, 3, 4)).toBe(hash3(1, 2, 3, 4));
        expect(hash3(1, 2, 3, 4)).not.toBe(hash3(1, 2, 3, 5));
        let lo = Infinity;
        let hi = -Infinity;
        for (let i = 0; i < 2000; i++) {
            const v = valueNoise3(i * 0.37, i * 0.11, i * 0.73, 9);
            const f = fbm3(i * 0.21, i * 0.05, i * 0.33, 9, 5);
            lo = Math.min(lo, v, f);
            hi = Math.max(hi, v, f);
        }
        expect(lo).toBeGreaterThanOrEqual(-1);
        expect(hi).toBeLessThanOrEqual(1);
        expect(hi - lo).toBeGreaterThan(0.8);
    });

    it("is continuous", () => {
        for (let i = 0; i < 200; i++) {
            const x = i * 0.913;
            expect(Math.abs(valueNoise3(x, 0.4, 1.7, 3) - valueNoise3(x + 1e-4, 0.4, 1.7, 3))).toBeLessThan(1e-2);
        }
    });
});

describe("palette", () => {
    it("has one look per sector with sane values", () => {
        expect(LOOKS.length).toBe(buildSectors().length);
        for (const l of LOOKS) {
            expect(Math.hypot(...l.sky.sunDir)).toBeCloseTo(1, 6);
            expect(Math.hypot(...l.run.sunDir)).toBeCloseTo(1, 6);
            // The fog must be close to opaque where objects appear (exp2 fog at the view distance).
            const d = l.run.fogDensity * VIEW_AHEAD;
            expect(1 - Math.exp(-d * d)).toBeGreaterThan(0.9);
        }
    });

    it("converts sRGB to linear", () => {
        expect(srgb(0xffffff)).toEqual([1, 1, 1]);
        expect(srgb(0x000000)).toEqual([0, 0, 0]);
        expect(srgb(0x808080)[0]).toBeCloseTo(0.2158, 3);
        expect(srgb(0xffffff, 2)[1]).toBe(2);
    });

    it("blends runtime looks without allocating new arrays", () => {
        const out = newRuntimeLook();
        const fog = out.fogTint;
        const a = LOOKS[0].run;
        const b = LOOKS[1].run;
        blendLook(a, b, 0, out);
        expect(out.fogDensity).toBeCloseTo(a.fogDensity, 9);
        expect(out.rim[0]).toBeCloseTo(a.rim[0], 9);
        blendLook(a, b, 1, out);
        expect(out.fogDensity).toBeCloseTo(b.fogDensity, 9);
        expect(out.crystal[2]).toBeCloseTo(b.crystal[2], 9);
        blendLook(a, b, 0.5, out);
        expect(out.fogDensity).toBeCloseTo((a.fogDensity + b.fogDensity) / 2, 9);
        expect(Math.hypot(...out.sunDir)).toBeCloseTo(1, 9);
        expect(out.fogTint).toBe(fog);
        blendLook(a, b, 7, out);
        expect(out.exposure).toBeCloseTo(b.exposure, 9);
    });

    it("cross-fades sectors continuously around each boundary", () => {
        const sectors = buildSectors();
        const sb = newSkyBlend();
        let prevMix = -1;
        for (let s = -50; s < sectors[5].s1 + 400; s += 0.5) {
            skyBlend(sectors, s, sb);
            expect(sb.k).toBeGreaterThanOrEqual(0);
            expect(sb.k).toBeLessThanOrEqual(1);
            expect(sb.b === sb.a + 1 || sb.b === sb.a).toBe(true);
            // A continuous "position in the sector sequence".
            const mix = sb.a + sb.k * (sb.b - sb.a);
            if (prevMix >= 0) {
                expect(mix).toBeGreaterThanOrEqual(prevMix - 1e-9);
                expect(mix - prevMix).toBeLessThan(0.02);
            }
            prevMix = mix;
        }
        for (let j = 1; j < sectors.length; j++) {
            expect(skyBlend(sectors, sectors[j].s0 - FADE_BEFORE - 1, sb)).toEqual({ a: j - 1, b: j, k: 0 });
            expect(skyBlend(sectors, sectors[j].s0 + FADE_AFTER + 1, sb).a).toBe(j);
        }
        expect(skyBlend(sectors, 1e6, sb)).toEqual({ a: 5, b: 5, k: 0 });
    });
});

describe("sky bake plan", () => {
    const slots = (): SkySlot[] => [
        { sector: -1, step: 0 },
        { sector: -1, step: 0 },
    ];
    const job = newBakeJob();

    it("bakes the visible sector at once, then the next one step by step", () => {
        const s = slots();
        let j = planBake(s, 0, 1, 0, job)!;
        expect(j).toMatchObject({ sector: 0, now: true });
        s[j.slot] = { sector: 0, step: BAKE_STEPS };
        j = planBake(s, 0, 1, 0, job)!;
        expect(j).toMatchObject({ sector: 1, now: false });
        expect(j.slot).not.toBe(s.findIndex((x) => x.sector === 0));
        s[j.slot] = { sector: 1, step: 3 };
        expect(planBake(s, 0, 1, 0, job)).toMatchObject({ sector: 1, now: false, slot: j.slot });
        // Already fading in: finish now.
        expect(planBake(s, 0, 1, 0.2, job)).toMatchObject({ sector: 1, now: true });
        s[j.slot].step = BAKE_STEPS;
        expect(planBake(s, 0, 1, 0.5, job)).toBeNull();
    });

    it("recycles the old slot for the sector after next", () => {
        const s: SkySlot[] = [
            { sector: 0, step: BAKE_STEPS },
            { sector: 1, step: BAKE_STEPS },
        ];
        expect(planBake(s, 1, 2, 0, job)).toMatchObject({ slot: 0, sector: 2, now: false });
        expect(planBake(s, 5, 5, 0, job)).toMatchObject({ sector: 5, now: true });
    });

    it("never evicts the sector it needs next when jumping", () => {
        const s: SkySlot[] = [
            { sector: 3, step: 5 },
            { sector: 4, step: BAKE_STEPS },
        ];
        // Jump to sector 3 with 4 next: 3 is half baked in slot 0, finish it now.
        expect(planBake(s, 3, 4, 0, job)).toMatchObject({ slot: 0, sector: 3, now: true });
        // Jump to 2 with 3 next: keep 3 (slot 0), use slot 1.
        expect(planBake(s, 2, 3, 0, job)).toMatchObject({ slot: 1, sector: 2, now: true });
    });
});

describe("view window", () => {
    const keys = Float64Array.from([0, 1, 1, 2, 5, 8, 8, 9, 20]);

    it("bounds", () => {
        expect(lowerBound(keys, 1)).toBe(1);
        expect(upperBound(keys, 1)).toBe(3);
        expect(lowerBound(keys, 100)).toBe(keys.length);
        expect(upperBound(keys, -1)).toBe(0);
    });

    it("matches a brute-force range forwards, backwards and after jumps", () => {
        const w = new ViewWindow(keys);
        const brute = (s0: number, s1: number) => {
            let lo = keys.length;
            let hi = 0;
            for (let i = 0; i < keys.length; i++)
                if (keys[i] >= s0 && keys[i] <= s1) {
                    lo = Math.min(lo, i);
                    hi = Math.max(hi, i + 1);
                }
            return hi === 0 ? null : [lo, hi];
        };
        const path = [-3, -1, 0, 0.5, 1, 1.5, 3, 4.5, 7, 8, 12, 2, 0, 18, 30, -10];
        for (const s of path) {
            w.update(s, s + 3);
            const b = brute(s, s + 3);
            if (b) expect([w.lo, w.hi]).toEqual(b);
            else expect(w.hi - w.lo).toBe(0);
        }
    });

    it("sizes instanced meshes from the densest window", () => {
        expect(maxInWindow(keys, 0)).toBe(2);
        expect(maxInWindow(keys, 1)).toBe(3);
        expect(maxInWindow(keys, 4)).toBe(4);
        expect(maxInWindow(keys, 7)).toBe(6);
        expect(maxInWindow(keys, 100)).toBe(keys.length);
        expect(maxInWindow(new Float64Array(0), 10)).toBe(0);
        // The real voyage: the window never holds more obstacles than the computed capacity.
        const v = createVoyage();
        const s = Float64Array.from(v.obstacles, (o) => o.s);
        const cap = maxInWindow(s, VIEW_AHEAD + VIEW_BEHIND);
        const w = new ViewWindow(s);
        for (let x = 0; x < v.gateS; x += 7.3) {
            w.update(x - VIEW_BEHIND, x + VIEW_AHEAD);
            expect(w.hi - w.lo).toBeLessThanOrEqual(cap);
        }
        expect(cap).toBeLessThan(v.obstacles.length);
    });

    it("scales objects in from the fog", () => {
        expect(emergeScale(0)).toBe(1);
        expect(emergeScale(VIEW_AHEAD - 80)).toBe(1);
        expect(emergeScale(VIEW_AHEAD)).toBeCloseTo(EMERGE_MIN, 9);
        let prev = 2;
        for (let d = 0; d <= VIEW_AHEAD; d += 5) {
            const k = emergeScale(d);
            expect(k).toBeLessThanOrEqual(prev + 1e-12);
            prev = k;
        }
    });

    it("weights scenery over a stretch", () => {
        expect(rangeWeight(0, 100, 200, 50)).toBe(0);
        expect(rangeWeight(100, 100, 200, 50)).toBe(1);
        expect(rangeWeight(150, 100, 200, 50)).toBe(1);
        expect(rangeWeight(225, 100, 200, 50)).toBeCloseTo(0.5, 9);
        expect(rangeWeight(400, 100, 200, 50)).toBe(0);
    });
});

describe("camera rig", () => {
    const track = createTrack(7);
    const play: Flight = { mode: "play", k: 0 };

    /** Normalised device coordinates of a world point for a pose (same basis as Object3D.lookAt). */
    function ndc(pose: ReturnType<typeof newCameraPose>, aspect: number, x: number, y: number, z: number): [number, number, number] {
        let fx = pose.tx - pose.px;
        let fy = pose.ty - pose.py;
        let fz = pose.tz - pose.pz;
        const fl = Math.hypot(fx, fy, fz);
        fx /= fl;
        fy /= fl;
        fz /= fl;
        // right = forward x up
        let rx = fy * pose.uz - fz * pose.uy;
        let ry = fz * pose.ux - fx * pose.uz;
        let rz = fx * pose.uy - fy * pose.ux;
        const rl = Math.hypot(rx, ry, rz);
        rx /= rl;
        ry /= rl;
        rz /= rl;
        const ux = ry * fz - rz * fy;
        const uy = rz * fx - rx * fz;
        const uz = rx * fy - ry * fx;
        const dx = x - pose.px;
        const dy = y - pose.py;
        const dz = z - pose.pz;
        const depth = dx * fx + dy * fy + dz * fz;
        const tv = Math.tan((pose.fov * Math.PI) / 360);
        return [(dx * rx + dy * ry + dz * rz) / (depth * tv * aspect), (dx * ux + dy * uy + dz * uz) / (depth * tv), depth];
    }

    it("keeps the ship on screen anywhere in the disc, on wide and tall screens", () => {
        const f = newFrame();
        for (const aspect of [16 / 9, 4 / 3, 1, 390 / 844, 360 / 800]) {
            for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
                const rig = new CameraRig();
                const pose = newCameraPose();
                const inp = newRigInput();
                inp.s = 1500;
                inp.speed = 35;
                inp.x = Math.cos(a) * SHIP_LIMIT;
                inp.y = Math.sin(a) * SHIP_LIMIT;
                // Steady state, then also a fast dash across the disc (the spring lags).
                for (let i = 0; i < 120; i++) rig.update(track, inp, play, aspect, 1 / 60, false, pose);
                track.frameAt(inp.s, f);
                const check = () => {
                    const [nx, ny, depth] = ndc(pose, aspect, f.px + f.rx * inp.x + f.ux * inp.y, f.py + f.ry * inp.x + f.uy * inp.y, f.pz + f.rz * inp.x + f.uz * inp.y);
                    expect(depth).toBeGreaterThan(5);
                    expect(Math.abs(nx)).toBeLessThan(0.95);
                    expect(Math.abs(ny)).toBeLessThan(0.95);
                };
                check();
                // A dash straight across at the ship's top speed (the spring lags behind it).
                const x0 = inp.x;
                const y0 = inp.y;
                const n = Math.ceil(((2 * SHIP_LIMIT) / SHIP_MAX_SPEED) * 60);
                for (let i = 1; i <= n + 30; i++) {
                    const u = Math.min(1, i / n);
                    inp.x = x0 * (1 - 2 * u);
                    inp.y = y0 * (1 - 2 * u);
                    rig.update(track, inp, play, aspect, 1 / 60, false, pose);
                    track.frameAt(inp.s, f);
                    check();
                }
            }
        }
    });

    it("rides behind and above the ship, looking down the track", () => {
        const rig = new CameraRig();
        const pose = newCameraPose();
        const inp = newRigInput();
        const f = newFrame();
        for (let s = 0; s < 5000; s += 97) {
            inp.s = s;
            rig.update(track, inp, play, 16 / 9, 1 / 60, false, pose);
            track.frameAt(s, f);
            const dx = f.px - pose.px;
            const dy = f.py - pose.py;
            const dz = f.pz - pose.pz;
            expect(dx * f.tx + dy * f.ty + dz * f.tz).toBeGreaterThan(RIG.back[0] - 0.5);
            expect(-(dx * f.ux + dy * f.uy + dz * f.uz)).toBeGreaterThan(RIG.up[0] - 0.5);
            expect(Math.hypot(pose.ux, pose.uy, pose.uz)).toBeCloseTo(1, 9);
            const [nx, ny] = ndc(pose, 16 / 9, f.px, f.py, f.pz);
            expect(Math.abs(nx)).toBeLessThan(0.3);
            expect(ny).toBeLessThan(0);
        }
    });

    it("follows with a lag, settles exactly, and is stable for any dt", () => {
        const rig = new CameraRig();
        const pose = newCameraPose();
        const inp = newRigInput();
        inp.s = 800;
        rig.update(track, inp, play, 1.6, 1 / 60, false, pose);
        inp.x = 5;
        rig.update(track, inp, play, 1.6, 1 / 60, false, pose);
        expect(rig.followX).toBeGreaterThan(0);
        expect(rig.followX).toBeLessThan(5 - 1); // lags (bounded by RIG.maxLag)
        expect(5 - rig.followX).toBeLessThanOrEqual(RIG.maxLag + 1e-9);
        for (let i = 0; i < 300; i++) rig.update(track, inp, play, 1.6, 1 / 60, false, pose);
        expect(rig.followX).toBeCloseTo(5, 4);
        // No overshoot from rest (critically damped), and huge / zero / NaN steps stay finite.
        inp.x = -5;
        let min = Infinity;
        for (let i = 0; i < 300; i++) {
            rig.update(track, inp, play, 1.6, 1 / 60, false, pose);
            min = Math.min(min, rig.followX);
        }
        expect(min).toBeGreaterThan(-5 - 1e-6);
        for (const dt of [0, 0.5, 10, NaN, -1]) {
            rig.update(track, inp, play, 1.6, dt, false, pose);
            for (const v of Object.values(pose)) expect(Number.isFinite(v)).toBe(true);
        }
    });

    it("breathes its FOV with the pace, except with reduced motion", () => {
        const fovAt = (speed: number, rm: boolean) => {
            const rig = new CameraRig();
            const pose = newCameraPose();
            const inp = newRigInput();
            inp.speed = speed;
            rig.kick = 10;
            for (let i = 0; i < 400; i++) rig.update(track, inp, play, 1.6, 1 / 60, rm, pose);
            return pose.fov;
        };
        expect(fovAt(40, false)).toBeGreaterThan(fovAt(24, false) + RIG.breathe - 0.1);
        expect(fovAt(40, true)).toBeCloseTo(fovAt(24, true), 6);
        expect(fovAt(24, true)).toBeCloseTo(baseFov(1.6), 6);
        expect(baseFov(16 / 9)).toBe(RIG.fov);
        expect(baseFov(0.46)).toBeGreaterThan(RIG.fov);
        expect(baseFov(0.2)).toBe(RIG.fovMax);
    });
});

describe("ship path", () => {
    const out = newShipPath();

    it("is the sim pose while playing", () => {
        shipPath(100, 1, 2, SHIP_MAX_SPEED, 0.3, 0.1, SHIP_MAX_SPEED, { mode: "play", k: 0 }, false, out);
        expect(out).toMatchObject({ s: 100, x: 1, y: 2, roll: 0.3, pitch: 0.1 });
        expect(out.yaw).toBeLessThan(0); // moving right: nose turns right
    });

    it("swoops in from behind the camera on the intro", () => {
        shipPath(100, 0, 0, 0, 0, 0, SHIP_MAX_SPEED, { mode: "intro", k: 0 }, false, out);
        expect(out.s).toBeCloseTo(100 - INTRO_BACK, 9);
        expect(INTRO_BACK).toBeGreaterThan(RIG.back[1]);
        expect(out.y).toBeLessThan(-TRACK_RADIUS / 3);
        shipPath(100, 0, 0, 0, 0, 0, SHIP_MAX_SPEED, { mode: "intro", k: 1 }, false, out);
        expect(out.s).toBeCloseTo(100, 9);
        expect(out.y).toBeCloseTo(0, 9);
        // Reduced motion: no swoop (the host fades instead).
        shipPath(100, 0, 0, 0, 0, 0, SHIP_MAX_SPEED, { mode: "intro", k: 0 }, true, out);
        expect(out.s).toBe(100);
    });

    it("rushes ahead on the outro and climbs away when leaving", () => {
        let prev = -Infinity;
        for (let k = 0; k <= 1; k += 0.05) {
            shipPath(100, 0, 0, 0, 0, 0, SHIP_MAX_SPEED, { mode: "outro", k }, false, out);
            expect(out.s).toBeGreaterThanOrEqual(prev);
            prev = out.s;
        }
        expect(prev).toBeGreaterThan(200);
        shipPath(100, 0, 0, 0, 0, 0, SHIP_MAX_SPEED, { mode: "leaving", k: 1 }, false, out);
        expect(out.s).toBeGreaterThan(120);
        expect(out.y).toBeGreaterThan(5);
        expect(out.pitch).toBeGreaterThan(0);
    });
});
