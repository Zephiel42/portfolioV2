// Enemy visuals: one InstancedMesh per regular kind (shared geometry + material), the two bosses as
// plain meshes (one boss at a time), Hive plates (instanced), charger aim lines, the auto-aim reticle.
// Each kind has its own silhouette as well as its own colour (colour-blind friendly).

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ResourceTracker } from "../../world/render/ResourceTracker";
import { TUNING } from "../sim/constants";
import { CH_TELEGRAPH, type Enemy, type Sim } from "../sim/types";
import { Instanced, Xf } from "./Instanced";

export const COLORS = {
    drone: new THREE.Color("#22d3ee"),
    charger: new THREE.Color("#f97316"),
    chargerHot: new THREE.Color("#ef4444"),
    gunship: new THREE.Color("#d946ef"),
    asteroid: new THREE.Color("#7c6f64"),
    wardenHull: new THREE.Color("#1e293b"),
    wardenCore: new THREE.Color("#ef4444"),
    hive: new THREE.Color("#facc15"),
    plate: new THREE.Color("#1e293b"),
    accent: new THREE.Color("#3b82f6"),
} as const;

/** Explosion colour per kind. */
export function paletteOf(kind: Enemy["kind"]): THREE.Color {
    switch (kind) {
        case "drone":
            return COLORS.drone;
        case "charger":
            return COLORS.charger;
        case "gunship":
            return COLORS.gunship;
        case "warden":
            return COLORS.wardenCore;
        case "hive":
            return COLORS.hive;
        default:
            return ASTEROID_DUST;
    }
}
const ASTEROID_DUST = new THREE.Color("#c9b8a6");

const WHITE = new THREE.Color(2.2, 2.2, 2.2);

function std(tracker: ResourceTracker, emissive: THREE.ColorRepresentation, intensity: number, flat = false): THREE.MeshStandardMaterial {
    return tracker.track(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive, emissiveIntensity: intensity, roughness: 0.45, metalness: 0.15, flatShading: flat }));
}

function nonIndexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    n.deleteAttribute("uv");
    return n;
}

function merge(tracker: ResourceTracker, parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const g = mergeGeometries(parts.map(nonIndexed), false)!;
    g.computeVertexNormals();
    return tracker.track(g);
}

/** Low-poly rock: icosahedron with seeded vertex jitter (shared vertices stay welded). */
function rockGeometry(tracker: ResourceTracker): THREE.BufferGeometry {
    const g = new THREE.IcosahedronGeometry(1, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    let seed = 7;
    const rnd = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const map = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
        const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
        let k = map.get(key);
        if (k === undefined) {
            k = 0.78 + rnd() * 0.36;
            map.set(key, k);
        }
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
    }
    g.computeVertexNormals();
    return tracker.track(g);
}

export class EnemyMeshes {
    readonly group = new THREE.Group();
    private readonly drone: Instanced;
    private readonly charger: Instanced;
    private readonly gunship: Instanced;
    private readonly rock: Instanced;
    private readonly plates: Instanced;
    private readonly warden = new THREE.Group();
    private readonly wardenCoreMat: THREE.MeshBasicMaterial;
    private readonly wardenHullMat: THREE.MeshStandardMaterial;
    private readonly hive = new THREE.Group();
    private readonly hiveMat: THREE.MeshStandardMaterial;
    private readonly lines: THREE.LineSegments;
    private readonly linePos: THREE.BufferAttribute;
    private readonly reticle: THREE.Mesh;
    private readonly xf = new Xf();
    private readonly c = new THREE.Color();

    constructor(cap: number, tracker: ResourceTracker) {
        // Drone: flattened octahedron, teal glow.
        const droneGeo = tracker.track(new THREE.OctahedronGeometry(0.5, 0).scale(1, 0.6, 1));
        this.drone = new Instanced(droneGeo, std(tracker, COLORS.drone, 0.55, true), cap);
        // Charger: three-sided cone, nose forward (-z), two fins.
        const cone = new THREE.ConeGeometry(0.42, 1.2, 3).rotateX(-Math.PI / 2).rotateZ(Math.PI);
        const finL = new THREE.BoxGeometry(0.5, 0.05, 0.3).translate(-0.3, 0, 0.35);
        const finR = new THREE.BoxGeometry(0.5, 0.05, 0.3).translate(0.3, 0, 0.35);
        this.charger = new Instanced(merge(tracker, [cone, finL, finR]), std(tracker, COLORS.charger, 0.35, true), cap);
        // Gunship: flat wedge with two wing pods.
        const wedge = new THREE.ConeGeometry(0.75, 1.4, 3).rotateX(-Math.PI / 2).scale(1, 0.45, 1);
        const podL = new THREE.SphereGeometry(0.22, 10, 8).translate(-0.72, 0, 0.35);
        const podR = new THREE.SphereGeometry(0.22, 10, 8).translate(0.72, 0, 0.35);
        this.gunship = new Instanced(merge(tracker, [wedge, podL, podR]), std(tracker, COLORS.gunship, 0.35, true), cap);
        // Asteroids (all sizes): jittered icosahedron, flat shaded.
        const rockMat = tracker.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, flatShading: true }));
        this.rock = new Instanced(rockGeometry(tracker), rockMat, cap);
        // Hive plates.
        const plateMat = std(tracker, "#facc15", 0.08, true);
        this.plates = new Instanced(tracker.track(new THREE.BoxGeometry(1.2, 0.5, 0.45)), plateMat, TUNING.boss.hive.plates);

        // Warden: hexagonal saucer, red core, six blue running lights.
        this.wardenHullMat = tracker.track(new THREE.MeshStandardMaterial({ color: COLORS.wardenHull, roughness: 0.4, metalness: 0.5, flatShading: true }));
        const saucer = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(2, 2.15, 0.5, 6)), this.wardenHullMat);
        const dome = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(1.1, 1.6, 0.45, 6)), this.wardenHullMat);
        dome.position.y = 0.45;
        this.wardenCoreMat = tracker.track(new THREE.MeshBasicMaterial({ color: COLORS.wardenCore.clone(), toneMapped: false }));
        const core = new THREE.Mesh(tracker.track(new THREE.SphereGeometry(0.55, 16, 12)), this.wardenCoreMat);
        core.position.y = 0.75;
        const lightMat = tracker.track(new THREE.MeshBasicMaterial({ color: "#60a5fa", toneMapped: false }));
        const lightGeo = tracker.track(new THREE.SphereGeometry(0.13, 8, 6));
        for (let i = 0; i < 6; i++) {
            const l = new THREE.Mesh(lightGeo, lightMat);
            const a = (i / 6) * Math.PI * 2;
            l.position.set(Math.cos(a) * 2.05, 0.05, Math.sin(a) * 2.05);
            this.warden.add(l);
        }
        this.warden.add(saucer, dome, core);
        this.warden.visible = false;

        // Hive: amber hexagonal core.
        this.hiveMat = tracker.track(new THREE.MeshStandardMaterial({ color: COLORS.hive, emissive: "#f59e0b", emissiveIntensity: 0.35, roughness: 0.4, flatShading: true }));
        const hiveCore = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(1.8, 1.8, 1.1, 6)), this.hiveMat);
        const hiveCap = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(0.9, 1.5, 0.5, 6)), this.wardenHullMat);
        hiveCap.position.y = 0.8;
        this.hive.add(hiveCore, hiveCap);
        this.hive.visible = false;

        // Charger dash lines (telegraph).
        this.linePos = new THREE.BufferAttribute(new Float32Array(cap * 2 * 3), 3);
        this.linePos.setUsage(THREE.DynamicDrawUsage);
        const lg = tracker.track(new THREE.BufferGeometry());
        lg.setAttribute("position", this.linePos);
        this.lines = new THREE.LineSegments(
            lg,
            tracker.track(new THREE.LineBasicMaterial({ color: "#f97316", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
        );
        this.lines.frustumCulled = false;

        // Auto-aim reticle.
        this.reticle = new THREE.Mesh(
            tracker.track(new THREE.RingGeometry(0.75, 0.86, 32).rotateX(-Math.PI / 2)),
            tracker.track(new THREE.MeshBasicMaterial({ color: "#8ab8ff", transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
        );
        this.reticle.visible = false;

        this.group.add(this.drone.mesh, this.charger.mesh, this.gunship.mesh, this.rock.mesh, this.plates.mesh, this.warden, this.hive, this.lines, this.reticle);
    }

    update(sim: Sim, alpha: number, time: number, reducedMotion: boolean): void {
        this.drone.begin();
        this.charger.begin();
        this.gunship.begin();
        this.rock.begin();
        this.warden.visible = false;
        this.hive.visible = false;
        this.reticle.visible = false;
        let lines = 0;
        const lp = this.linePos.array as Float32Array;
        const p = sim.player;
        const px = p.px + (p.x - p.px) * alpha;
        const py = p.py + (p.y - p.py) * alpha;
        const items = sim.enemies.items;
        for (let i = 0; i < sim.enemies.count; i++) {
            const e = items[i];
            if (e.dead) continue;
            const x = e.px + (e.x - e.px) * alpha;
            const y = e.py + (e.y - e.py) * alpha;
            const flash = e.flash > 0;
            switch (e.kind) {
                case "drone": {
                    const a = Math.atan2(e.vy, e.vx);
                    const m = this.xf.set(x, y, 0.45, a + time * 3, 1);
                    this.drone.push(m, flash ? WHITE : COLORS.drone);
                    break;
                }
                case "charger": {
                    const tele = e.st === CH_TELEGRAPH;
                    const a = tele ? Math.atan2(e.ty - y, e.tx - x) : Math.atan2(e.vy, e.vx) || Math.atan2(py - y, px - x);
                    const m = this.xf.set(x, y, 0.45, a, 1);
                    let col: THREE.Color = COLORS.charger;
                    if (flash) col = WHITE;
                    else if (tele && (reducedMotion || Math.floor(time * 16) % 2 === 0)) col = COLORS.chargerHot;
                    this.charger.push(m, col);
                    if (tele && lines < this.linePos.count / 2) {
                        // Dash path: from the charger through the locked point to the end of the dash.
                        const dx = e.tx - x;
                        const dy = e.ty - y;
                        const l = Math.hypot(dx, dy) || 1;
                        const len = TUNING.charger.dashSpeed * TUNING.charger.dashTime;
                        const o = lines * 6;
                        lp[o] = x;
                        lp[o + 1] = 0.08;
                        lp[o + 2] = -y;
                        lp[o + 3] = x + (dx / l) * len;
                        lp[o + 4] = 0.08;
                        lp[o + 5] = -(y + (dy / l) * len);
                        lines++;
                    }
                    break;
                }
                case "gunship": {
                    const a = Math.atan2(py - y, px - x);
                    const m = this.xf.set(x, y, 0.5, a, 1);
                    const glow = e.inside && e.st === 0 && e.t0 < TUNING.gunship.telegraph;
                    this.c.copy(COLORS.gunship).multiplyScalar(glow ? 2.2 : 1);
                    this.gunship.push(m, flash ? WHITE : this.c);
                    break;
                }
                case "astL":
                case "astM":
                case "astS": {
                    const m = this.xf.tumble(x, y, 0.35, e.angle, e.angle * 0.7 + e.id, e.r);
                    this.rock.push(m, flash ? WHITE : COLORS.asteroid);
                    break;
                }
                case "warden": {
                    this.warden.visible = true;
                    this.warden.position.set(x, 0.4, -y);
                    this.warden.rotation.y = e.angle;
                    const glow = e.st === 0 ? e.t0 < TUNING.boss.warden.telegraph : e.t0 < TUNING.boss.warden.telegraph || e.t2 < 0.3;
                    this.wardenCoreMat.color.copy(COLORS.wardenCore).multiplyScalar(flash ? 2.5 : glow ? 1.8 + (reducedMotion ? 0 : 0.6 * Math.sin(time * 40)) : 0.9);
                    this.wardenHullMat.emissive.setScalar(flash ? 0.5 : 0);
                    break;
                }
                case "hive": {
                    this.hive.visible = true;
                    this.hive.position.set(x, 0.5, -y);
                    this.hive.rotation.y = e.angle;
                    this.hiveMat.emissiveIntensity = flash ? 1.4 : e.dir === 1 ? 0.6 : 0.3;
                    this.wardenHullMat.emissive.setScalar(0);
                    break;
                }
            }
            if (e.id === sim.target) {
                this.reticle.visible = true;
                this.reticle.position.set(x, 0.06, -y);
                this.reticle.scale.setScalar(Math.max(0.8, e.r * 1.4));
                this.reticle.rotation.y = reducedMotion ? 0 : time * 2;
            }
        }
        this.plates.begin();
        let hive: Enemy | null = null;
        for (let i = 0; i < sim.enemies.count; i++) if (items[i].kind === "hive" && !items[i].dead) hive = items[i];
        for (const pl of sim.plates) {
            if (!pl.alive) continue;
            const x = pl.px + (pl.x - pl.px) * alpha;
            const y = pl.py + (pl.y - pl.py) * alpha;
            const a = hive ? Math.atan2(y - hive.y, x - hive.x) : 0;
            const m = this.xf.set(x, y, 0.5, a + Math.PI / 2, 1);
            this.c.copy(COLORS.plate).multiplyScalar(1 + (pl.hp / TUNING.boss.hive.plateHp) * 0.8);
            this.plates.push(m, pl.flash > 0 ? WHITE : this.c);
        }
        this.plates.end();
        this.drone.end();
        this.charger.end();
        this.gunship.end();
        this.rock.end();
        this.lines.geometry.setDrawRange(0, lines * 2);
        this.linePos.needsUpdate = lines > 0;
    }
}
