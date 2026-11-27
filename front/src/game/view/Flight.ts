// Take-off and landing timelines (pure functions of time): where the cube's ship is, how far the
// voyage ship is through its arrival / departure (voyageK, fed to GameView.setIntro / setLeaving), how
// opaque the warp overlay is, and which scene is drawn (the cube world or the voyage).
// Reduced motion: a 0.3 s fade.

export const TAKEOFF_TIME = 2.2;
export const LANDING_TIME = 2.0;
export const FADE_TIME = 0.3;
/** How far the ship rises off the cube (u). */
export const LIFT = 9;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
    const t = clamp01(x);
    return t * t * (3 - 2 * t);
};
const easeInCubic = (x: number) => clamp01(x) ** 3;
const easeOutCubic = (x: number) => 1 - (1 - clamp01(x)) ** 3;

export interface FlightPose {
    /** Draw the cube world (true) or the voyage (false). */
    world: boolean;
    /** Cube ship: lift along the face normal, camera follow, flames. */
    lift: number;
    follow: number;
    thrust: number;
    /** Voyage ship progress 0..1 (meaning per timeline: see takeoffPose / landingPose). */
    voyageK: number;
    warp: number;
    done: boolean;
}

const pose: FlightPose = { world: true, lift: 0, follow: 0, thrust: 0, voyageK: 0, warp: 0, done: false };

/** Take-off at time t. voyageK: the voyage ship's arrival, 0 = behind the camera, 1 = in place (setIntro). */
export function takeoffPose(t: number, reducedMotion: boolean): FlightPose {
    if (reducedMotion) {
        const h = FADE_TIME / 2;
        pose.world = t < h;
        pose.lift = 0;
        pose.follow = 0;
        pose.thrust = 1;
        pose.voyageK = 1;
        pose.warp = t < h ? clamp01(t / h) : 1 - clamp01((t - h) / h);
        pose.done = t >= FADE_TIME;
        return pose;
    }
    pose.world = t < 1.8;
    const r = (t - 0.4) / 1.2;
    pose.lift = LIFT * easeInCubic(r);
    pose.follow = smooth(r);
    pose.thrust = clamp01(t / 0.4);
    pose.voyageK = easeOutCubic((t - 1.8) / 0.4);
    pose.warp = t < 1.8 ? clamp01((t - 1.4) / 0.4) : 1 - clamp01((t - 1.8) / 0.4);
    pose.done = t >= TAKEOFF_TIME;
    return pose;
}

/** Landing at time t. voyageK: 0 = where the player was, 1 = gone out of the top (setLeaving). */
export function landingPose(t: number, reducedMotion: boolean): FlightPose {
    if (reducedMotion) {
        const h = FADE_TIME / 2;
        pose.world = t >= h;
        pose.lift = 0;
        pose.follow = 0;
        pose.thrust = 0.3;
        pose.voyageK = 0;
        pose.warp = t < h ? clamp01(t / h) : 1 - clamp01((t - h) / h);
        pose.done = t >= FADE_TIME;
        return pose;
    }
    pose.world = t >= 0.8;
    pose.voyageK = easeInCubic(t / 0.5);
    const r = (t - 0.8) / 1.2;
    pose.lift = LIFT * (1 - easeOutCubic(r));
    pose.follow = 1 - smooth(r);
    pose.thrust = t < 0.8 ? 1 : 1 - 0.7 * clamp01(r);
    pose.warp = t < 0.8 ? clamp01((t - 0.4) / 0.4) : 1 - clamp01((t - 0.8) / 0.4);
    pose.done = t >= LANDING_TIME;
    return pose;
}
