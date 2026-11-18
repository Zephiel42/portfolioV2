// Surface materials. Pure module.

/** "edge" = the rounded-off region of the big cube around its edges/corners (contact normal not axis aligned). */
export type MaterialId = "face" | "box" | "pyramid" | "edge";

export interface Material {
    /** Static friction coefficient. */
    mus: number;
    /** Kinetic friction coefficient. */
    muk: number;
    restitution: number;
    /** Extra tangential drag (1/s) applied to the whole body while it touches this material. */
    drag: number;
    /** Cap on tangential body speed while touching this material (Infinity = none). */
    maxTangentialSpeed: number;
    /** Whether resting on it may put the body to sleep. */
    canSleep: boolean;
}

export const MATERIALS: Readonly<Record<MaterialId, Material>> = {
    face: { mus: 0.9, muk: 0.7, restitution: 0.15, drag: 0, maxTangentialSpeed: Infinity, canSleep: true },
    box: { mus: 0.9, muk: 0.7, restitution: 0.15, drag: 0, maxTangentialSpeed: Infinity, canSleep: true },
    edge: { mus: 0.15, muk: 0.1, restitution: 0.15, drag: 0, maxTangentialSpeed: Infinity, canSleep: false },
    pyramid: { mus: 0.55, muk: 0.66, restitution: 0.15, drag: 2.2, maxTangentialSpeed: 1.2, canSleep: false },
};
