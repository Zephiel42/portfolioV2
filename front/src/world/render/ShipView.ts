// The spaceship on the game face: a friendly little shuttle lying on its launch deck, nose to +v
// (away from the viewer), rear hatch and engines facing the viewer. Animated, so it is NOT part of
// the merged PropsView meshes (the deck under it is: PropsView "spaceship").
//
// Prop-local frame (same as PropsView): x = U, y = n (up), z = -V (towards the viewer). The hull stays
// inside its box collider (w 2.8 x h 0.9 x d 2.4), apart from small ghost details (tail fin tip,
// antenna), the open ramp lying on the floor and the engine flames.
//
// Hand-off for the space arena (take-off / landing): `root` is a cube-local Object3D whose local +y
// is the face normal. Lifting `root.position` along that axis (see `normal`) flies the whole ship
// (hull, hatch, engines, pilot) off the cube; `setLegs(0..1)` folds the landing legs.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FACE_FRAMES, FACE_META } from "../layout/faceFrames";
import type { ShapeLayout } from "../layout/worldLayout";
import type { ShipVisuals } from "../engine/shipState";
import { propFrame } from "./PropsView";
import type { ResourceTracker } from "./ResourceTracker";

/** Hatch pivot (prop-local): bottom edge of the rear door. */
const HINGE = new THREE.Vector3(0, 0.1, 1.11);
const DOOR_W = 0.5;
const DOOR_H = 0.52;
/** Door angle when fully open (rad): lies almost flat as a ramp. */
const DOOR_OPEN = 1.42;
/** Where the little cube disappears (prop-local, just inside the hatch). */
const HATCH_POINT = new THREE.Vector3(0, 0.3, 0.95);
const ENGINE_X = 0.8;
const ENGINE_Y = 0.3;
const ENGINE_Z = 1.13;

type MatKey = "hull" | "accent" | "dark" | "light";

class Parts {
    readonly geos: Record<MatKey, THREE.BufferGeometry[]> = { hull: [], accent: [], dark: [], light: [] };

    add(key: MatKey, geo: THREE.BufferGeometry, m: THREE.Matrix4): void {
        const g = geo.index ? geo.toNonIndexed() : geo;
        if (g !== geo) geo.dispose();
        g.deleteAttribute("uv");
        g.applyMatrix4(m);
        this.geos[key].push(g);
    }

    merge(key: MatKey): THREE.BufferGeometry | null {
        const list = this.geos[key];
        if (!list.length) return null;
        const g = mergeGeometries(list, false);
        for (const p of list) p.dispose();
        return g;
    }
}

const M = (p: [number, number, number], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));

/** Thin horizontal plate from a 2D outline in the (x, z) plane, `t` thick, top at y. */
function plate(points: [number, number][], t: number): THREE.ExtrudeGeometry {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
    // Shape (x, y) -> (x, z); extrusion goes down (-y).
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    return g;
}

/** Thin vertical plate from a 2D outline in the (z, y) plane, `t` thick, centred on x = 0. */
function fin(points: [number, number][], t: number): THREE.ExtrudeGeometry {
    const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
    // Shape (x, y) -> (z, y); extrusion along x, centred.
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(t / 2, 0, 0)));
    return g;
}

export class ShipView {
    /** Cube-local root (moves on take-off). Local +y = face normal. */
    readonly root = new THREE.Group();
    /** Cube-local point where the little cube enters the ship. */
    readonly hatch = new THREE.Vector3();
    /** Face normal (cube-local unit vector): the take-off direction. */
    readonly normal: THREE.Vector3;
    private readonly hull = new THREE.Group();
    private readonly door = new THREE.Group();
    private readonly legs: THREE.Mesh | null;
    private readonly pilot: THREE.Mesh;
    private readonly flames: THREE.Mesh[] = [];
    private readonly engineMat: THREE.MeshBasicMaterial;
    private readonly flameMat: THREE.MeshBasicMaterial;
    private readonly blinkMat: THREE.MeshBasicMaterial;
    private readonly hatchLightMat: THREE.MeshBasicMaterial;
    private readonly engineCold = new THREE.Color("#3a2d55");
    private readonly engineHot = new THREE.Color("#7df9ff");
    private readonly accent: THREE.Color;
    /** Parked pose of `root` (cube-local), for take-off / landing. */
    private readonly basePos = new THREE.Vector3();
    /** Extra engine thrust 0..1 (take-off / arena): longer, brighter flames. */
    thrust = 0;

    constructor(shape: ShapeLayout, tracker: ResourceTracker, opts: { shadows?: boolean } = {}) {
        const accentHex = shape.color ?? FACE_META[shape.face].bg;
        this.accent = new THREE.Color(accentHex);
        const n = FACE_FRAMES[shape.face].n;
        this.normal = new THREE.Vector3(n.x, n.y, n.z);

        const frame = propFrame(shape, new THREE.Matrix4());
        frame.decompose(this.root.position, this.root.quaternion, this.root.scale);
        this.basePos.copy(this.root.position);
        this.hatch.copy(HATCH_POINT).applyMatrix4(frame);
        this.root.name = "spaceship";

        const hullMat = tracker.track(new THREE.MeshStandardMaterial({ color: "#eeeaff", roughness: 0.32, metalness: 0.18 }));
        const accentMat = tracker.track(new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4, metalness: 0.1, emissive: accentHex, emissiveIntensity: 0.18 }));
        const darkMat = tracker.track(new THREE.MeshStandardMaterial({ color: "#2a2147", roughness: 0.55, metalness: 0.3 }));
        const lightMat = tracker.track(new THREE.MeshBasicMaterial({ color: "#c9f6ff", toneMapped: false }));
        const glassMat = tracker.track(
            new THREE.MeshStandardMaterial({ color: "#7fe8ff", roughness: 0.08, metalness: 0.2, emissive: "#1f7f9c", emissiveIntensity: 0.55, transparent: true, opacity: 0.55, depthWrite: false }),
        );
        this.engineMat = tracker.track(new THREE.MeshBasicMaterial({ color: this.engineCold.clone(), toneMapped: false }));
        this.flameMat = tracker.track(
            new THREE.MeshBasicMaterial({ color: "#8fe9ff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
        );
        this.blinkMat = tracker.track(new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false }));
        this.hatchLightMat = tracker.track(new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false }));

        // ── Static hull (merged per material) ────────────────────────────────────────────
        const p = new Parts();
        const alongZ: [number, number, number] = [Math.PI / 2, 0, 0];
        // Fuselage (axis along z) and nose cone (pointing -z, away from the viewer).
        p.add("hull", new THREE.CylinderGeometry(0.42, 0.42, 1.55, 24, 1), M([0, 0.47, 0.32], alongZ, [1.04, 1, 1]));
        p.add("hull", new THREE.ConeGeometry(0.42, 0.72, 24, 1), M([0, 0.47, -0.81], [-Math.PI / 2, 0, 0], [1.04, 1, 1]));
        // Accent bands around the fuselage and a nose tip.
        p.add("accent", new THREE.CylinderGeometry(0.43, 0.43, 0.1, 24, 1), M([0, 0.47, -0.2], alongZ, [1.04, 1, 1]));
        p.add("accent", new THREE.CylinderGeometry(0.435, 0.435, 0.06, 24, 1), M([0, 0.47, 1.06], alongZ, [1.04, 1, 1]));
        p.add("accent", new THREE.ConeGeometry(0.12, 0.2, 16, 1), M([0, 0.47, -1.08], [-Math.PI / 2, 0, 0]));
        // Swept wings (both sides) with accent tips.
        for (const sx of [-1, 1]) {
            const pts: [number, number][] = [
                [sx * 0.3, -0.05],
                [sx * 1.32, 0.62],
                [sx * 1.32, 0.98],
                [sx * 0.3, 0.98],
            ];
            p.add("hull", plate(pts, 0.06), M([0, 0.34, 0]));
            p.add("accent", new THREE.BoxGeometry(0.08, 0.08, 0.42), M([sx * 1.34, 0.31, 0.8]));
            // Engine pods under the wings: body, intake cone, dark nozzle.
            p.add("hull", new THREE.CylinderGeometry(0.17, 0.17, 1.0, 16, 1), M([sx * ENGINE_X, ENGINE_Y, 0.6], alongZ));
            p.add("accent", new THREE.ConeGeometry(0.17, 0.26, 16, 1), M([sx * ENGINE_X, ENGINE_Y, -0.03], [-Math.PI / 2, 0, 0]));
            p.add("dark", new THREE.CylinderGeometry(0.15, 0.12, 0.08, 16, 1, true), M([sx * ENGINE_X, ENGINE_Y, ENGINE_Z - 0.03], alongZ));
        }
        // Tail fin (small ghost above the collider top) and a short antenna on the nose.
        p.add("accent", fin([[0.55, 0.85], [1.02, 0.85], [1.04, 1.12], [0.92, 1.12]], 0.05), new THREE.Matrix4());
        p.add("dark", new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6, 1), M([0.14, 0.92, -0.62]));
        // Rear: dark hatch opening (behind the door) with a lit frame.
        p.add("dark", new THREE.BoxGeometry(DOOR_W + 0.04, DOOR_H + 0.02, 0.012), M([0, HINGE.y + DOOR_H / 2, HINGE.z - 0.01]));
        // Landing legs are a separate mesh (they fold on take-off).
        const legGeos: THREE.BufferGeometry[] = [];
        for (const [x, z] of [[-0.55, 0.85], [0.55, 0.85], [0, -0.55]] as const) {
            const g = new THREE.CylinderGeometry(0.03, 0.04, 0.22, 8, 1).toNonIndexed();
            g.deleteAttribute("uv");
            g.applyMatrix4(M([x, 0.11, z]));
            legGeos.push(g);
            const foot = new THREE.CylinderGeometry(0.07, 0.07, 0.02, 10, 1).toNonIndexed();
            foot.deleteAttribute("uv");
            foot.applyMatrix4(M([x, 0.01, z]));
            legGeos.push(foot);
        }
        const legGeo = mergeGeometries(legGeos, false);
        for (const g of legGeos) g.dispose();
        this.legs = legGeo ? new THREE.Mesh(tracker.track(legGeo), darkMat) : null;
        if (this.legs) this.root.add(this.legs);

        const mats: Record<MatKey, THREE.Material> = { hull: hullMat, accent: accentMat, dark: darkMat, light: lightMat };
        for (const key of Object.keys(mats) as MatKey[]) {
            const g = p.merge(key);
            if (!g) continue;
            tracker.track(g);
            const mesh = new THREE.Mesh(g, mats[key]);
            mesh.castShadow = mesh.receiveShadow = !!opts.shadows && key !== "light";
            mesh.name = `ship-${key}`;
            this.hull.add(mesh);
        }

        // Cockpit canopy (glass, a squashed half dome) with the little pilot inside.
        const canopy = new THREE.Mesh(tracker.track(new THREE.SphereGeometry(0.27, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2)), glassMat);
        canopy.position.set(0, 0.64, -0.3);
        canopy.scale.set(1, 0.95, 1.65);
        canopy.renderOrder = 3;
        this.pilot = new THREE.Mesh(
            tracker.track(new THREE.BoxGeometry(0.17, 0.17, 0.17)),
            tracker.track(new THREE.MeshStandardMaterial({ color: "#e63946", roughness: 0.38, emissive: "#3a0508", emissiveIntensity: 0.6 })),
        );
        this.pilot.position.set(0, 0.72, -0.28);
        this.pilot.visible = false;
        this.hull.add(canopy, this.pilot);

        // Engine nozzles (glow when boarded) and flames (additive cones towards the viewer).
        const disc = tracker.track(new THREE.CircleGeometry(0.12, 18));
        const flameGeo = tracker.track(new THREE.ConeGeometry(0.11, 1, 14, 1, true).translate(0, 0.5, 0));
        for (const sx of [-1, 1]) {
            const d = new THREE.Mesh(disc, this.engineMat);
            d.position.set(sx * ENGINE_X, ENGINE_Y, ENGINE_Z);
            const f = new THREE.Mesh(flameGeo, this.flameMat);
            // Wide end at the nozzle, tip along local +y: turn +y to +z so it trails towards the viewer.
            f.position.set(sx * ENGINE_X, ENGINE_Y, ENGINE_Z + 0.01);
            f.rotation.x = Math.PI / 2;
            f.scale.set(1, 0.001, 1);
            f.visible = false;
            f.renderOrder = 4;
            this.flames.push(f);
            this.hull.add(d, f);
        }
        // Wingtip blinkers.
        const blinkGeo = tracker.track(new THREE.SphereGeometry(0.045, 10, 8));
        for (const sx of [-1, 1]) {
            const b = new THREE.Mesh(blinkGeo, this.blinkMat);
            b.position.set(sx * 1.34, 0.38, 0.62);
            this.hull.add(b);
        }

        // Rear hatch: pivots on its bottom edge; open = a ramp lying towards the boarding pad.
        this.door.position.copy(HINGE);
        // Accent (slightly emissive): the hatch faces away from the sun and must still read as a door.
        const doorPanel = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(DOOR_W, DOOR_H, 0.035)), accentMat);
        doorPanel.position.set(0, DOOR_H / 2, 0);
        doorPanel.castShadow = !!opts.shadows;
        // Ramp lights on the inner face (it faces up when the door is open) and a stripe outside.
        const strip = tracker.track(new THREE.BoxGeometry(0.05, DOOR_H * 0.8, 0.01));
        for (const x of [-0.15, 0.15]) {
            const s = new THREE.Mesh(strip, this.hatchLightMat);
            s.position.set(x, DOOR_H / 2, -0.022);
            this.door.add(s);
        }
        const outer = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(DOOR_W * 0.9, 0.06, 0.01)), lightMat);
        outer.position.set(0, DOOR_H * 0.78, 0.022);
        this.door.add(doorPanel, outer);
        this.hull.add(this.door);

        this.root.add(this.hull);
        this.update({ cubeIn: 0, cubeScale: 1, cubeVisible: true, door: 0, glow: 0 }, 0, false);
    }

    /** Apply the boarding visuals (shipState.shipVisuals) and idle animation. */
    update(v: ShipVisuals, t: number, animate: boolean): void {
        this.door.rotation.x = (1 - v.door) * DOOR_OPEN;
        this.pilot.visible = !v.cubeVisible;
        const pulse = animate ? 0.5 + 0.5 * Math.sin(t * 9) : 0.6;

        this.engineMat.color.copy(this.engineCold).lerp(this.engineHot, v.glow * (0.8 + 0.2 * pulse));
        this.flameMat.opacity = Math.min(1, 0.75 * v.glow + 0.25 * this.thrust);
        const len = Math.max(v.glow, this.thrust) * (0.32 + 0.9 * this.thrust + (animate ? 0.06 * Math.sin(t * 31) + 0.04 * Math.sin(t * 17) : 0.05));
        for (const f of this.flames) {
            f.visible = v.glow > 0.02;
            f.scale.set(1, Math.max(0.001, len), 1);
        }
        // Hatch ramp lights: bright while open, dim once closed.
        this.hatchLightMat.color.copy(this.accent).multiplyScalar(1.6 - v.door);
        // Wingtip blink (steady with reduced motion).
        const blink = animate ? (Math.sin(t * 3.1) > 0.6 ? 1.8 : 0.35) : 1;
        this.blinkMat.color.copy(this.accent).multiplyScalar(blink);
        // Gentle hover once the engines are on (stays inside the collider).
        this.hull.position.y = animate ? v.glow * 0.025 * (1 + Math.sin(t * 2.2)) : 0;
    }

    /** Take-off / landing: lift the whole ship `lift` u along the face normal (0 = parked). */
    setLift(lift: number): void {
        this.root.position.copy(this.basePos).addScaledVector(this.normal, lift);
        this.setLegs(1 - Math.min(1, Math.max(0, lift / 0.6)));
    }

    /**
     * Copy of the hull for the space arena (door closed, pilot aboard, no legs), centred on its origin,
     * nose to -z. Shares geometries and materials with this view: never dispose them separately.
     */
    createModel(): { group: THREE.Group; setThrust(k: number): void } {
        const hull = this.hull.clone(true);
        hull.position.set(0, -0.47, 0);
        hull.traverse((o) => {
            o.castShadow = o.receiveShadow = false;
        });
        const flames: THREE.Mesh[] = [];
        hull.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh && m.material === this.flameMat) flames.push(m);
            if (m.isMesh && m.geometry === this.pilot.geometry) m.visible = true;
        });
        const group = new THREE.Group();
        group.name = "arena-ship";
        group.add(hull);
        return {
            group,
            setThrust: (k: number) => {
                const len = 0.35 + 0.85 * Math.max(0, Math.min(1, k));
                for (const f of flames) {
                    f.visible = true;
                    f.scale.set(1, len, 1);
                }
            },
        };
    }

    /** Landing legs: 1 = down (parked), 0 = folded (flying). */
    setLegs(k: number): void {
        if (!this.legs) return;
        const s = Math.max(0.001, Math.min(1, k));
        this.legs.scale.set(1, s, 1);
        this.legs.visible = k > 0.01;
    }
}
