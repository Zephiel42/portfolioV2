// Physics world: owns the soft body, the colliders built from a generic layout description,
// pads, the fixed-step accumulator, jump scheduling and the event queue. Pure (no three, no DOM).

import { faceToLocal, localToFace, type FaceId } from "../layout/faceFrames";
import { DT, HALF_S, LAUNCH_DELAY, MAX_FRAME_DT, MAX_STEPS_PER_FRAME, PARTICLES, SUBSTEPS, SUB_DT } from "./constants";
import { faceOf, gravityXYZ } from "./gravity";
import { planJump, type JumpFailReason, type JumpPlan, type JumpResult, type JumpSplit } from "./launch";
import { PadTrigger, type PadDesc, type PadEvent } from "./pads";
import { buildColliders, buildFeatureSegments, type FeatureSegment, type ShapeCollider, type ShapeDesc } from "./sdf";
import { SoftBody, alignRotationVector, type Quat, type SoftBodyParams } from "./softBody";
import { scheduleGravity, type GravitySchedule } from "./trajectory";
import type { Vec3 } from "./vec3";

export interface WorldLayoutDesc {
    shapes: readonly ShapeDesc[];
    pads: readonly PadDesc[];
}

export type PhysicsEvent =
    | { type: "land"; face: FaceId; position: Vec3; impact: number }
    | { type: "faceChange"; from: FaceId; to: FaceId }
    | { type: "launch"; plan: JumpPlan }
    | { type: "jumpFail"; reason: JumpFailReason }
    | PadEvent;

export type JumpRequest =
    | { status: "scheduled"; plan: JumpPlan | JumpSplit }
    | { status: "buffered" }
    | { status: "failed"; reason: JumpFailReason };

export interface PhysicsSnapshot {
    /** Particle positions before / after the last fixed step (27*3 floats each). */
    prev: Float32Array;
    curr: Float32Array;
    /** Interpolation factor between prev and curr (accumulator / DT). */
    alpha: number;
    /** Current (non-interpolated) centroid. */
    centroid: Vec3;
    /** Best-fit rotation of the body, [x,y,z,w]. */
    quat: Quat;
    face: FaceId;
    grounded: boolean;
    airborne: boolean;
    sleeping: boolean;
    /** 0..1 squash amount while a launch is pending (for the 60 ms anticipation). */
    squash: number;
}

export interface PhysicsWorldOptions {
    start?: { face: FaceId; u: number; v: number };
    body?: Partial<SoftBodyParams>;
}

interface PendingLaunch {
    result: JumpPlan | JumpSplit;
    target: Vec3;
    timer: number;
}

/** Steps without ground contact before a contact counts as a landing. */
const MIN_AIR_STEPS = 18;

export class PhysicsWorld {
    readonly body: SoftBody;
    readonly colliders: ShapeCollider[];
    readonly segments: FeatureSegment[];
    readonly pads: PadTrigger;
    readonly padDescs: readonly PadDesc[];
    face: FaceId;
    /** Simulated time (s). */
    time = 0;

    private acc = 0;
    private events: PhysicsEvent[] = [];
    private readonly prevPos = new Float32Array(PARTICLES * 3);
    private readonly currPos = new Float32Array(PARTICLES * 3);
    private pending: PendingLaunch | null = null;
    private buffered: Vec3 | null = null;
    /** Final target of a split (opposite-face) jump, planned again after the first hop. */
    private continuation: Vec3 | null = null;
    private flying = false;
    private airSteps = 0;
    private flightSteps = 0;
    /** Scheduled gravity of the current flight (cross-face jumps), and its end time. */
    private flightGravity: GravitySchedule | null = null;
    private scheduleEnd = 0;
    private readonly scheduleFn = (k: number, out: Vec3) =>
        scheduleGravity(this.flightGravity!, (this.flightSteps * SUBSTEPS + k) * SUB_DT, out);
    private lastImpact = 0;

    constructor(layout: WorldLayoutDesc, opts: PhysicsWorldOptions = {}) {
        this.colliders = buildColliders(layout.shapes);
        this.segments = buildFeatureSegments(this.colliders);
        this.padDescs = layout.pads;
        this.pads = new PadTrigger(layout.pads);
        this.body = new SoftBody(opts.body);
        const s = opts.start ?? { face: "top" as FaceId, u: 0, v: 0 };
        this.face = s.face;
        this.reset(s.face, s.u, s.v);
    }

    /** Place the body at rest on (face, u, v) (on top of whatever is there). */
    reset(face: FaceId, u: number, v: number, heightAboveFace = HALF_S + 0.002): void {
        this.body.reset(faceToLocal(face, u, v, heightAboveFace), FACE_QUATS[face]);
        this.face = face;
        this.pending = null;
        this.buffered = null;
        this.continuation = null;
        this.flying = false;
        this.flightGravity = null;
        this.airSteps = 0;
        this.acc = 0;
        // Two silent steps so contacts / grounded state are known immediately.
        this.body.step(this.colliders, this.segments);
        this.body.step(this.colliders, this.segments);
        this.copyPositions(this.currPos);
        this.prevPos.set(this.currPos);
        this.pads.reset();
    }

    get airborne(): boolean {
        return this.flying || !this.body.grounded;
    }

    get grounded(): boolean {
        return !this.flying && this.body.grounded;
    }

    /** True while a launch is scheduled (squash phase). */
    get launching(): boolean {
        return this.pending !== null;
    }

    /** Is the body able to jump right now. */
    canJump(): boolean {
        return !this.flying && this.pending === null && this.body.grounded;
    }

    /** Advance by a frame dt using the fixed-step accumulator. Returns the events of this call. */
    step(dt: number): PhysicsEvent[] {
        if (!(dt > 0)) dt = 0;
        this.acc += Math.min(dt, MAX_FRAME_DT);
        let n = 0;
        while (this.acc >= DT && n < MAX_STEPS_PER_FRAME) {
            this.stepFixed();
            this.acc -= DT;
            n++;
        }
        if (this.acc >= DT) this.acc = this.acc % DT; // drop the backlog (spiral-of-death guard)
        return this.drainEvents();
    }

    /** Run exactly one fixed step (DT). Events accumulate until step() or drainEvents(). */
    stepFixed(): void {
        this.prevPos.set(this.currPos);
        this.time += DT;

        // Pending launch (squash delay).
        if (this.pending) {
            this.pending.timer -= DT;
            if (this.pending.timer <= 1e-9) this.launch();
        }

        if (this.flightGravity && this.flightSteps * DT > this.scheduleEnd) this.flightGravity = null;
        const info = this.body.step(this.colliders, this.segments, this.flightGravity ? this.scheduleFn : undefined);
        this.copyPositions(this.currPos);
        if (info.impact > this.lastImpact) this.lastImpact = info.impact;

        // Landing detection.
        if (info.groundedRaw) {
            if ((this.flying && this.flightSteps >= 3) || (!this.flying && this.airSteps >= MIN_AIR_STEPS)) {
                const wasFlying = this.flying;
                if (wasFlying) this.body.stickLanding(this.body.groundNormal);
                this.flying = false;
                this.flightGravity = null;
                this.events.push({
                    type: "land",
                    face: this.currentFace(),
                    position: this.body.centroid(),
                    impact: this.lastImpact,
                });
                this.onLanded(wasFlying);
            }
            this.airSteps = 0;
            this.lastImpact = 0;
        } else {
            this.airSteps++;
        }
        if (this.flying) this.flightSteps++;
        // A short airborne spell (past coyote time but under MIN_AIR_STEPS) ends without a "land"
        // event: consume any buffered target as soon as jumping is possible again, so it never
        // lingers and fires after some later landing.
        if (this.buffered && this.canJump()) {
            const b = this.buffered;
            this.buffered = null;
            this.schedule(b);
        }

        // Face tracking.
        const f = this.currentFace();
        if (f !== this.face) {
            this.events.push({ type: "faceChange", from: this.face, to: f });
            this.face = f;
        }

        // Pads.
        const c = this.body.centroid();
        const local = localToFace(this.face, c);
        const vel = this.body.velocity();
        const padEvents = this.pads.update(DT, {
            face: this.face,
            u: local.u,
            v: local.v,
            h: local.h,
            grounded: !this.flying && this.pending === null && info.groundedRaw,
            speed: Math.hypot(vel.x, vel.y, vel.z),
        });
        for (const e of padEvents) this.events.push(e);
    }

    drainEvents(): PhysicsEvent[] {
        const e = this.events;
        this.events = [];
        return e;
    }

    /** Solve a jump without side effects (preview). `target` = landing centroid. */
    previewJump(target: Vec3): JumpResult {
        return planJump(this.body.centroid(), target, this.jumpContext());
    }

    /**
     * Request a jump to `target` (landing centroid, i.e. surface point + HALF_S * normal).
     * While airborne the request is buffered until landing (no double jump).
     */
    jumpTo(target: Vec3): JumpRequest {
        if (!this.canJump()) {
            this.buffered = { ...target };
            return { status: "buffered" };
        }
        this.continuation = null;
        this.buffered = null;
        return this.schedule(target);
    }

    /** Drop buffered / continuation targets and a pending launch. */
    cancelJump(): void {
        this.buffered = null;
        this.continuation = null;
        this.pending = null;
    }

    snapshot(out?: PhysicsSnapshot): PhysicsSnapshot {
        const s: PhysicsSnapshot = out ?? {
            prev: new Float32Array(PARTICLES * 3),
            curr: new Float32Array(PARTICLES * 3),
            alpha: 0,
            centroid: { x: 0, y: 0, z: 0 },
            quat: [0, 0, 0, 1],
            face: this.face,
            grounded: false,
            airborne: false,
            sleeping: false,
            squash: 0,
        };
        s.prev.set(this.prevPos);
        s.curr.set(this.currPos);
        s.alpha = Math.min(1, Math.max(0, this.acc / DT));
        this.body.centroid(s.centroid);
        const q = this.body.q;
        s.quat[0] = q[0]; s.quat[1] = q[1]; s.quat[2] = q[2]; s.quat[3] = q[3];
        s.face = this.face;
        s.grounded = this.grounded;
        s.airborne = this.airborne;
        s.sleeping = this.body.sleeping;
        s.squash = this.pending ? 1 - Math.max(0, this.pending.timer) / LAUNCH_DELAY : 0;
        return s;
    }

    /** Live particle positions (27*3, do not mutate). */
    particlePositions(): Float64Array {
        return this.body.x;
    }

    /** Clear pad progress; pads the body is standing on stay disarmed until it leaves them. */
    resetPads(): void {
        const c = this.body.centroid();
        const l = localToFace(this.face, c);
        this.pads.reset({ face: this.face, u: l.u, v: l.v, h: l.h, grounded: true, speed: 0 });
    }

    // -------------------------------------------------------------------------------------

    private jumpContext() {
        return {
            colliders: this.colliders,
            offsets: this.body.offsets(),
            startFace: this.face,
            avoid: (face: FaceId, u: number, v: number) =>
                this.padDescs.some((p) => p.face === face && Math.hypot(p.u - u, p.v - v) < p.r + 0.6),
        };
    }

    private schedule(target: Vec3): JumpRequest {
        const res = planJump(this.body.centroid(), target, this.jumpContext());
        if (res.kind === "fail") {
            this.events.push({ type: "jumpFail", reason: res.reason });
            return { status: "failed", reason: res.reason };
        }
        this.pending = { result: res, target: { ...target }, timer: LAUNCH_DELAY };
        this.body.wake();
        return { status: "scheduled", plan: res };
    }

    private launch(): void {
        const p = this.pending!;
        this.pending = null;
        let plan = p.result.kind === "split" ? p.result.first : p.result;
        if (p.result.kind === "split") this.continuation = p.result.target;
        // Re-plan if the body drifted (e.g. gliding on a slope) during the squash.
        const c = this.body.centroid();
        if (Math.hypot(c.x - plan.start.x, c.y - plan.start.y, c.z - plan.start.z) > 0.02) {
            const res = planJump(c, plan.target, this.jumpContext());
            if (res.kind === "jump") plan = res;
            else if (res.kind === "split") plan = res.first;
            else {
                this.continuation = null;
                this.buffered = null;
                this.events.push({ type: "jumpFail", reason: res.reason });
                return;
            }
        }
        // Spin so the body arrives flat (e.g. when launched tilted from a slope).
        const rv = alignRotationVector(this.body.q);
        const w = 1 / Math.max(plan.T, 0.2);
        this.body.setVelocity(plan.v0, { x: rv.x * w, y: rv.y * w, z: rv.z * w });
        this.body.clearGrounded();
        this.flightGravity = plan.gravity ?? null;
        this.scheduleEnd = plan.T + 1;
        this.flying = true;
        this.flightSteps = 0;
        this.airSteps = 0;
        this.lastImpact = 0;
        this.events.push({ type: "launch", plan });
    }

    private onLanded(_wasFlying: boolean): void {
        const next = this.continuation ?? this.buffered;
        this.continuation = null;
        this.buffered = null;
        if (next) this.schedule(next);
    }

    private currentFace(): FaceId {
        const c = this.body.centroid();
        const g = gravityXYZ(c.x, c.y, c.z, { x: 0, y: 0, z: 0 });
        return faceOf({ x: -g.x, y: -g.y, z: -g.z }, this.face);
    }

    private copyPositions(out: Float32Array): void {
        const x = this.body.x;
        for (let i = 0; i < x.length; i++) out[i] = x[i];
    }
}

/** Rotation taking +y to each face normal (rest orientation of the body on that face). */
const FACE_QUATS: Record<FaceId, Quat> = (() => {
    const s = Math.SQRT1_2;
    return {
        top: [0, 0, 0, 1],
        bottom: [1, 0, 0, 0],
        right: [0, 0, -s, s],
        left: [0, 0, s, s],
        front: [s, 0, 0, s],
        back: [-s, 0, 0, s],
    };
})();
