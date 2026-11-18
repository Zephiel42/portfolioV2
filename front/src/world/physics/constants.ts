// Physics constants (cube-local units). Pure module.

/** Big cube half-size. */
export const H = 5;
/** Little cube edge length. */
export const S = 0.6;
/** Half edge of the little cube (resting centroid height above its support). */
export const HALF_S = S / 2;
/** Gravity magnitude. */
export const G = 18;
/** Gravity "core" inset: gravity points from clamp(p, ±(H - GRAVITY_INSET)). */
export const GRAVITY_INSET = 0.4;
/** Face selection hysteresis (on dot(up, n)). */
export const FACE_HYSTERESIS = 0.02;

/** Fixed step and substeps. */
export const DT = 1 / 120;
export const SUBSTEPS = 4;
export const SUB_DT = DT / SUBSTEPS;
/** Max fixed steps per step(dt) call; extra time is dropped. */
export const MAX_STEPS_PER_FRAME = 6;
/** Largest frame dt accepted by the accumulator. */
export const MAX_FRAME_DT = 0.25;

/** Air damping (1/s): v *= 1 - AIR_DAMPING*h every substep. Shared by softBody and trajectory. */
export const AIR_DAMPING = 0.05;
/** Hard speed limit per particle. */
export const MAX_SPEED = 40;

/** Soft body: 3x3x3 particles. */
export const GRID = 3;
export const PARTICLES = GRID * GRID * GRID;
/** Shape matching: linear-mode blend (Muller beta) and goal stiffness per fixed step (alpha; applied as 1-(1-a)^(1/SUBSTEPS) per substep). */
export const SHAPE_BETA = 0.25;
export const SHAPE_ALPHA = 0.35;
/** Internal (non-rigid) velocity damping per substep, 0..1. */
export const INTERNAL_DAMPING = 0.04;
/** Collision passes per substep. */
export const COLLISION_PASSES = 2;
/** Particle collision radius (particles sit on the cube surface). */
export const PARTICLE_RADIUS = 0;
/** Restitution only kicks in above this approach speed. */
export const RESTITUTION_MIN_SPEED = 0.6;
/** Degenerate shape guard: det(A) outside [min, max] snaps to the rigid goal. */
export const DEGENERATE_DET_MIN = 0.3;
export const DEGENERATE_DET_MAX = 3;

/** Grounded: >= this many contacts whose normal is within 60 deg of "up". */
export const GROUNDED_MIN_CONTACTS = 3;
export const GROUNDED_UP_DOT = 0.5;
export const COYOTE_TIME = 0.1;

/** Sleep after resting on flat ground for this long below SLEEP_SPEED. */
export const SLEEP_TIME = 0.6;
export const SLEEP_SPEED = 0.06;

/** Squash delay before the launch velocity is applied. */
export const LAUNCH_DELAY = 0.06;

/** Pads. */
export const PAD_DWELL = 0.3;
export const PAD_MAX_SPEED = 0.5;
export const PAD_REARM_FACTOR = 1.3;
