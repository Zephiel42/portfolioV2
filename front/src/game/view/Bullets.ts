// Projectiles and pickups. Player bullets: elongated blue-white capsules. Enemy bullets: round
// pink-magenta cores with a 1.6x halo (second InstancedMesh sharing the same instance matrices).
// Pickups: a spinning octahedron inside a ring, coloured per power-up; they blink for their last 2 s.

import * as THREE from "three";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { TUNING } from "../sim/constants";
import type { PowerKind, Sim } from "../sim/types";
import { Instanced, Xf } from "./Instanced";

export const POWER_COLORS: Record<PowerKind, THREE.Color> = {
    spread: new THREE.Color("#a78bfa"),
    rapid: new THREE.Color("#fbbf24"),
    shield: new THREE.Color("#38bdf8"),
    heal: new THREE.Color("#4ade80"),
};

const additive = (tracker: ResourceTracker, color: THREE.ColorRepresentation, opacity = 1) =>
    tracker.track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));

export class Bullets {
    readonly group = new THREE.Group();
    private readonly player: Instanced;
    private readonly enemy: Instanced;
    private readonly halo: THREE.InstancedMesh;
    private readonly gem: Instanced;
    private readonly ring: Instanced;
    private readonly xf = new Xf();
    private readonly c = new THREE.Color();

    constructor(pCap: number, eCap: number, tracker: ResourceTracker) {
        const capsule = tracker.track(new THREE.CapsuleGeometry(0.09, 0.5, 2, 8).rotateX(Math.PI / 2));
        this.player = new Instanced(capsule, additive(tracker, "#cfe1ff"), pCap, false);
        const core = tracker.track(new THREE.SphereGeometry(TUNING.enemyBullet.radius, 10, 8));
        this.enemy = new Instanced(core, additive(tracker, "#f472b6"), eCap, false);
        const haloGeo = tracker.track(new THREE.SphereGeometry(TUNING.enemyBullet.radius * 1.6, 10, 8));
        this.halo = new THREE.InstancedMesh(haloGeo, additive(tracker, "#db2777", 0.35), eCap);
        this.halo.instanceMatrix = this.enemy.mesh.instanceMatrix; // same transforms
        this.halo.frustumCulled = false;
        this.halo.count = 0;
        const gemGeo = tracker.track(new THREE.OctahedronGeometry(0.32, 0));
        const gemMat = tracker.track(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.3, flatShading: true }));
        this.gem = new Instanced(gemGeo, gemMat, TUNING.caps.pickups);
        const ringGeo = tracker.track(new THREE.TorusGeometry(TUNING.power.radius, 0.045, 6, 32).rotateX(Math.PI / 2));
        this.ring = new Instanced(ringGeo, additive(tracker, 0xffffff, 0.9), TUNING.caps.pickups);
        this.group.add(this.player.mesh, this.halo, this.enemy.mesh, this.ring.mesh, this.gem.mesh);
    }

    update(sim: Sim, alpha: number, time: number, reducedMotion: boolean): void {
        this.player.begin();
        const pb = sim.pBullets;
        for (let i = 0; i < pb.count; i++) {
            const b = pb.items[i];
            const x = b.px + (b.x - b.px) * alpha;
            const y = b.py + (b.y - b.py) * alpha;
            this.player.push(this.xf.set(x, y, 0.45, Math.atan2(b.vy, b.vx), 1));
        }
        this.player.end();

        this.enemy.begin();
        const eb = sim.eBullets;
        const pulse = reducedMotion ? 1 : 1 + 0.12 * Math.sin(time * 18);
        for (let i = 0; i < eb.count; i++) {
            const b = eb.items[i];
            const x = b.px + (b.x - b.px) * alpha;
            const y = b.py + (b.y - b.py) * alpha;
            this.enemy.push(this.xf.set(x, y, 0.45, 0, pulse));
        }
        this.enemy.end();
        this.halo.count = this.enemy.mesh.count;

        this.gem.begin();
        this.ring.begin();
        const pk = sim.pickups;
        for (let i = 0; i < pk.count; i++) {
            const k = pk.items[i];
            const x = k.px + (k.x - k.px) * alpha;
            const y = k.py + (k.y - k.py) * alpha;
            const blinking = k.life < TUNING.power.blink;
            // Blink at 6 Hz (reduced motion: dimmed instead).
            const off = blinking && !reducedMotion && Math.floor(time * 12) % 2 === 0;
            const dim = blinking && reducedMotion ? 0.45 : 1;
            const s = off ? 0.001 : 1;
            const bob = reducedMotion ? 0 : Math.sin(time * 3 + i) * 0.08;
            this.c.copy(POWER_COLORS[k.kind]).multiplyScalar(dim);
            this.gem.push(this.xf.set(x, y, 0.6 + bob, reducedMotion ? 0 : time * 2.4, s), this.c);
            this.ring.push(this.xf.set(x, y, 0.15, 0, s), this.c);
        }
        this.gem.end();
        this.ring.end();
    }
}
