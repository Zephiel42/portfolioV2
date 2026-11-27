// The voyage's pickups: glowing faceted crystals (score), a hexagonal shield cell and a magnet ring,
// as instanced meshes (one draw call each) with an additive halo per pickup through the Billboards.
// They spin and bob gently, face the ship, take the palette's crystal colour (chosen per sector to
// stand out from its hazards), follow the sim's live positions (a magnet pulls crystals in) and
// disappear once collected (the view bursts them on the pickup event). Allocation free per frame.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { VIEW_AHEAD, VIEW_BEHIND } from "../sim/constants";
import { newFrame } from "../sim/track";
import type { Sim, Track, TrackFrame, Voyage } from "../sim/types";
import type { Billboards } from "./Billboards";
import { crystalGeometry, hexGeometry, magnetGeometry } from "./geometry";
import { Instanced } from "./Instanced";
import type { Vec3 } from "./palette";
import { patchLit, type VoyageUniforms } from "./shaders";
import { ViewWindow, emergeScale, maxInWindow } from "./windowing";

export const SHIELD_COLOR: Vec3 = [0.35, 0.7, 1.6];
export const MAGNET_COLOR: Vec3 = [1.5, 0.35, 1.1];

export class Pickups {
    readonly group = new THREE.Group();
    private readonly crystals: Instanced;
    private readonly shields: Instanced;
    private readonly magnets: Instanced;
    private readonly crystalMat: THREE.MeshStandardMaterial;
    private readonly win: ViewWindow;
    private readonly f: TrackFrame = newFrame();
    private readonly m = new THREE.Matrix4();
    private readonly basis = new THREE.Matrix4();
    private readonly qf = new THREE.Quaternion();
    private readonly ql = new THREE.Quaternion();
    private readonly v = new THREE.Vector3();
    private readonly sc = new THREE.Vector3();
    private readonly e = new THREE.Euler();
    private readonly rv = new THREE.Vector3();
    private readonly uv = new THREE.Vector3();
    private readonly bv = new THREE.Vector3();

    constructor(
        tracker: ResourceTracker,
        U: VoyageUniforms,
        private readonly voyage: Voyage,
        private readonly track: Track,
    ) {
        const picks = voyage.pickups;
        const s = Float64Array.from(picks, (p) => p.s);
        this.win = new ViewWindow(s);
        const cap = (kind: string) => {
            const ks: number[] = [];
            for (const p of picks) if (p.kind === kind) ks.push(p.s);
            return maxInWindow(ks, VIEW_AHEAD + VIEW_BEHIND) + 1;
        };
        this.crystalMat = tracker.track(
            patchLit(
                new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, roughness: 0.18, metalness: 0.2, flatShading: true, vertexColors: true, envMapIntensity: 1.5 }),
                U,
                { key: "crystal" },
            ),
        );
        const shieldMat = tracker.track(
            patchLit(
                new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.5, emissive: new THREE.Color(0.05, 0.15, 0.4) }),
                U,
                { key: "shield", fleck: 2.5, fleckColor: new THREE.Vector3(...SHIELD_COLOR) },
            ),
        );
        const magnetMat = tracker.track(
            patchLit(
                new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.6, emissive: new THREE.Color(0.25, 0.05, 0.2) }),
                U,
                { key: "magnet", fleck: 2.5, fleckColor: new THREE.Vector3(...MAGNET_COLOR) },
            ),
        );
        this.crystals = new Instanced(tracker.track(crystalGeometry()), this.crystalMat, cap("crystal"), false);
        this.shields = new Instanced(tracker.track(hexGeometry()), shieldMat, cap("shield"), false);
        this.magnets = new Instanced(tracker.track(magnetGeometry()), magnetMat, cap("magnet"), false);
        this.crystals.mesh.name = "voyage-crystals";
        this.group.add(this.crystals.mesh, this.shields.mesh, this.magnets.mesh);
    }

    /** World position of pickup i (live position, at its arc length), into out. */
    pickupWorld(sim: Sim, i: number, out: THREE.Vector3): THREE.Vector3 {
        const p = this.voyage.pickups[i];
        const f = this.track.frameAt(p.s, this.f);
        const x = sim.pickupX[i];
        const y = sim.pickupY[i];
        return out.set(f.px + f.rx * x + f.ux * y, f.py + f.ry * x + f.uy * y, f.pz + f.rz * x + f.uz * y);
    }

    /** Write the visible pickups (ship at arc length sR) and their halos. `crystal`: palette colour. */
    update(sim: Sim, sR: number, time: number, crystal: Readonly<Vec3>, reducedMotion: boolean, bb: Billboards): void {
        this.crystalMat.emissive.setRGB(crystal[0] * 0.55, crystal[1] * 0.55, crystal[2] * 0.55);
        this.crystalMat.color.setRGB(crystal[0] * 0.25, crystal[1] * 0.25, crystal[2] * 0.25);
        this.crystals.begin();
        this.shields.begin();
        this.magnets.begin();
        const picks = this.voyage.pickups;
        const f = this.f;
        const motion = reducedMotion ? 0.35 : 1;
        this.win.update(sR - VIEW_BEHIND, sR + VIEW_AHEAD);
        for (let i = this.win.lo; i < this.win.hi; i++) {
            if (sim.collected[i]) continue;
            const p = picks[i];
            this.track.frameAt(p.s, f);
            const bob = Math.sin(time * 2.2 + i * 1.3) * 0.14 * motion;
            const x = sim.pickupX[i];
            const y = sim.pickupY[i] + bob;
            const wx = f.px + f.rx * x + f.ux * y;
            const wy = f.py + f.ry * x + f.uy * y;
            const wz = f.pz + f.rz * x + f.uz * y;
            const em = emergeScale(p.s - sR);
            // Frame orientation (nose of the model space -z along the track), then a local spin.
            this.basis.makeBasis(this.rv.set(f.rx, f.ry, f.rz), this.uv.set(f.ux, f.uy, f.uz), this.bv.set(-f.tx, -f.ty, -f.tz));
            this.qf.setFromRotationMatrix(this.basis);
            const spin = (time * 1.8 + i * 0.7) * motion;
            if (p.kind === "crystal") this.e.set(0.25, spin, 0.15);
            else if (p.kind === "shield") this.e.set(Math.sin(time * 1.3 + i) * 0.35 * motion, Math.sin(time * 0.9 + i) * 0.4 * motion, 0);
            else this.e.set(0, Math.sin(time + i) * 0.3 * motion, spin * 1.4);
            this.ql.setFromEuler(this.e);
            this.qf.multiply(this.ql);
            const size = (p.kind === "crystal" ? 1 : 1.25) * em;
            this.m.compose(this.v.set(wx, wy, wz), this.qf, this.sc.set(size, size, size));
            const twinkle = 0.8 + 0.2 * Math.sin(time * 7 + i * 2.1) * motion;
            if (p.kind === "crystal") {
                this.crystals.push(this.m);
                bb.glow(wx, wy, wz, 1.05 * em, crystal[0] * 0.22 * twinkle, crystal[1] * 0.22 * twinkle, crystal[2] * 0.22 * twinkle);
            } else if (p.kind === "shield") {
                this.shields.push(this.m);
                bb.glow(wx, wy, wz, 2.4 * em, SHIELD_COLOR[0] * 0.35 * twinkle, SHIELD_COLOR[1] * 0.35 * twinkle, SHIELD_COLOR[2] * 0.35 * twinkle, 0.8);
            } else {
                this.magnets.push(this.m);
                bb.glow(wx, wy, wz, 2.4 * em, MAGNET_COLOR[0] * 0.35 * twinkle, MAGNET_COLOR[1] * 0.35 * twinkle, MAGNET_COLOR[2] * 0.35 * twinkle, 0.8);
            }
        }
        this.crystals.end();
        this.shields.end();
        this.magnets.end();
    }

    reset(): void {
        this.win.reset();
    }
}
