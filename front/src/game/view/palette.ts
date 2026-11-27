// The look of each sector of the voyage (pure data, no three): what the procedural sky bakes (nebula
// colours, galaxy band, stars, sun) and the runtime values the view blends while the ship crosses
// from one sector into the next (fog, lights, rim / fleck tints, rock tint, dust, crystals, exposure,
// bloom, vignette).
//
// Colours are authored as sRGB hex and stored in LINEAR RGB (what the shaders and three's lights
// expect), optionally pre-multiplied by an intensity. Directions are world space: the track starts
// heading -z with up +y and always drifts back towards -z, so "ahead" is roughly -z for the whole
// voyage and a sun placed at (+x, +y, -z) stays ahead and to the right.
//
// skyBlend() gives the pair of sectors to show at an arc length and the cross-fade between them: a
// sector's look starts fading in FADE_BEFORE u before its boundary and is complete FADE_AFTER u after
// it, so the new palette is mostly in place when the HUD announces the sector.

import type { SectorDef } from "../sim/types";

export type Vec3 = [number, number, number];

/** sRGB hex -> linear RGB, times `k`. */
export function srgb(hex: number, k = 1): Vec3 {
    const c = (v: number): number => {
        const s = v / 255;
        return (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)) * k;
    };
    return [c((hex >> 16) & 255), c((hex >> 8) & 255), c(hex & 255)];
}

/** Unit vector. */
export function dir(x: number, y: number, z: number): Vec3 {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
}

/** What the sky bake of a sector draws (not blended: each sector has its own baked cube). */
export interface SkyLook {
    /** Empty-space colour. */
    readonly deep: Vec3;
    /** Nebula layers: body, secondary wisps, bright emission ridges. */
    readonly nebA: Vec3;
    readonly nebB: Vec3;
    readonly nebC: Vec3;
    /** Nebula coverage 0..1, base frequency and domain-warp strength. */
    readonly nebAmount: number;
    readonly nebScale: number;
    readonly warp: number;
    /** A broad glow lobe (nebula edge, comet head, planet shine): direction and colour. */
    readonly glowDir: Vec3;
    readonly glow: Vec3;
    /** Galaxy band: plane normal and tint (times its strength). */
    readonly bandN: Vec3;
    readonly band: Vec3;
    /** Star density / brightness multiplier. */
    readonly stars: number;
    /** Distant sun: direction, colour (HDR) and angular radius (rad). */
    readonly sunDir: Vec3;
    readonly sun: Vec3;
    readonly sunSize: number;
}

/** Values blended between sectors every frame. */
export interface RuntimeLook {
    /** Exponential-squared fog coefficient (1/u) and a tint on the sampled sky haze. */
    fogDensity: number;
    fogTint: Vec3;
    /** Hemisphere light (colour times intensity). */
    hemiSky: Vec3;
    hemiGround: Vec3;
    /** Sun light: direction (towards the sun) and colour times intensity. */
    sunDir: Vec3;
    sunLight: Vec3;
    /** Fresnel rim on hazards (nebula colour) and the glow of mineral flecks / wreck lights. */
    rim: Vec3;
    fleck: Vec3;
    /** Space dust tint and the crystal colour (chosen to stand out from each sector's hazards). */
    dust: Vec3;
    crystal: Vec3;
    /** Tone-mapping exposure, bloom strength and bloom threshold (high quality; linear HDR). */
    exposure: number;
    bloom: number;
    bloomThreshold: number;
    /** Lightning-like nebula flashes, 0..1. */
    flashes: number;
    /**
     * Albedo multiplier of the detailed rock surfaces (shaders.ts uRockTint): the hazards take a hue
     * that contrasts with the sector's sky (teal-black rocks in the pink nebula, warm ones in the belt).
     */
    rockTint: Vec3;
    /** Vignette strength (darker edges frame the ship in the bright, milky sectors). */
    vignette: number;
}

export interface SectorLook {
    readonly sky: SkyLook;
    readonly run: Readonly<RuntimeLook>;
}

/** One look per sector, in SECTOR_ORDER: departure, nebula, belt, wreck, comets, arrival. */
export const LOOKS: readonly SectorLook[] = [
    {
        // Departure: dark blue-violet space at the edge of a nebula, a warm sun ahead.
        sky: {
            deep: srgb(0x04050d),
            nebA: srgb(0x2a2f8f, 0.55),
            nebB: srgb(0x7a3fc7, 0.6),
            nebC: srgb(0xc9a8ff, 0.9),
            nebAmount: 0.55,
            nebScale: 1.6,
            warp: 3.2,
            glowDir: dir(-0.55, 0.2, -0.8),
            glow: srgb(0x3a3aa8, 0.35),
            bandN: dir(0.3, 0.9, 0.3),
            band: srgb(0xb8c4ff, 0.32),
            stars: 1,
            sunDir: dir(0.55, 0.3, -0.78),
            sun: srgb(0xfff1d6, 9),
            sunSize: 0.012,
        },
        run: {
            fogDensity: 0.0066,
            fogTint: [1, 1, 1],
            hemiSky: srgb(0xa3abff, 0.58),
            hemiGround: srgb(0x3a2456, 0.5),
            sunDir: dir(0.55, 0.3, -0.78),
            sunLight: srgb(0xfff0dc, 2.3),
            // A cyan rim (not the sky's violet): rock silhouettes separate from the nebula.
            rim: srgb(0x7fd8ff, 1.1),
            fleck: srgb(0x8fa8ff, 0.5),
            dust: srgb(0xc8d2ff, 0.5),
            crystal: srgb(0x63f0ff, 2.2),
            exposure: 1.05,
            bloom: 0.7,
            bloomThreshold: 0.95,
            flashes: 0,
            rockTint: [0.95, 1, 1.12],
            vignette: 0.55,
        },
    },
    {
        // Nebula: inside glowing pink and teal gas, dense fog, lightning-like flashes.
        sky: {
            // Darker body and less coverage: deep magenta / indigo cavities behind the play corridor
            // (the milky pink frame swallowed the ship and the rocks).
            deep: srgb(0x060210),
            nebA: srgb(0xe8327f, 0.3),
            // Teal wisps and gold emission ridges: a second and third hue against the pink body.
            nebB: srgb(0x19d3c5, 0.95),
            nebC: srgb(0xffc96a, 0.85),
            nebAmount: 0.72,
            nebScale: 1.25,
            warp: 2.2,
            glowDir: dir(0, 0.1, -1),
            glow: srgb(0xc0307a, 0.18),
            bandN: dir(0.2, 0.95, -0.2),
            band: srgb(0xffc8e8, 0.08),
            stars: 0.45,
            sunDir: dir(-0.4, 0.5, -0.75),
            sun: srgb(0xffe0f0, 3.5),
            sunSize: 0.01,
        },
        run: {
            fogDensity: 0.0062,
            fogTint: [0.86, 0.8, 0.94],
            hemiSky: srgb(0xff7ab8, 0.55),
            hemiGround: srgb(0x0f4a52, 0.6),
            sunDir: dir(-0.4, 0.5, -0.75),
            sunLight: srgb(0xffd6ec, 1.6),
            // Cyan, against the pink: the teal-black rocks (rockTint) read as solid silhouettes.
            rim: srgb(0x4fe6ff, 0.9),
            fleck: srgb(0x4ff0e0, 0.9),
            dust: srgb(0xffc2e6, 0.55),
            crystal: srgb(0xffd36b, 2.4),
            exposure: 0.95,
            bloom: 0.85,
            bloomThreshold: 1.1,
            flashes: 1,
            rockTint: [0.42, 0.9, 0.95],
            vignette: 0.85,
        },
    },
    {
        // Asteroid belt: amber dust, a bright warm sun, a gas giant in the sky (scenery).
        sky: {
            deep: srgb(0x070504),
            nebA: srgb(0x8a4a1e, 0.45),
            nebB: srgb(0x3b2a5c, 0.45),
            nebC: srgb(0xffc27a, 0.6),
            nebAmount: 0.5,
            nebScale: 1.3,
            warp: 2.6,
            glowDir: dir(0.7, 0.1, -0.7),
            glow: srgb(0xa0521f, 0.3),
            bandN: dir(-0.2, 0.95, 0.25),
            band: srgb(0xffe2c0, 0.36),
            stars: 0.9,
            sunDir: dir(0.75, 0.25, -0.6),
            sun: srgb(0xffd29a, 12),
            sunSize: 0.016,
        },
        run: {
            fogDensity: 0.007,
            fogTint: [1, 0.95, 0.9],
            hemiSky: srgb(0xffb070, 0.4),
            hemiGround: srgb(0x2a1a12, 0.4),
            sunDir: dir(0.75, 0.25, -0.6),
            sunLight: srgb(0xffd7a8, 2.9),
            rim: srgb(0xff9a4a, 0.45),
            fleck: srgb(0xffb347, 0.5),
            dust: srgb(0xffd9b0, 0.5),
            crystal: srgb(0x5ff2ff, 2.2),
            exposure: 1.05,
            bloom: 0.65,
            bloomThreshold: 0.95,
            flashes: 0,
            rockTint: [1.25, 1, 0.78],
            vignette: 0.6,
        },
    },
    {
        // Wreck: cold steel-blue space lit by a red dwarf and the glow of burning remains.
        sky: {
            deep: srgb(0x04060a),
            nebA: srgb(0x1f3a5a, 0.55),
            nebB: srgb(0x5a1f1f, 0.5),
            nebC: srgb(0xff6a3a, 0.7),
            nebAmount: 0.45,
            nebScale: 1.8,
            warp: 3,
            glowDir: dir(-0.6, -0.1, -0.8),
            glow: srgb(0xb03a1a, 0.35),
            bandN: dir(0.5, 0.8, 0.3),
            band: srgb(0xa8c0ff, 0.2),
            stars: 0.8,
            sunDir: dir(-0.65, 0.2, -0.7),
            sun: srgb(0xff8a5a, 4.2),
            sunSize: 0.016,
        },
        run: {
            fogDensity: 0.0076,
            fogTint: [0.95, 1, 1.08],
            hemiSky: srgb(0x7aa0d0, 0.42),
            hemiGround: srgb(0x3a1410, 0.45),
            sunDir: dir(-0.65, 0.2, -0.7),
            sunLight: srgb(0xffb08a, 2.1),
            rim: srgb(0xff6a3a, 0.55),
            fleck: srgb(0xffb020, 0.55),
            dust: srgb(0xc0d0e8, 0.5),
            crystal: srgb(0x5ff2ff, 2.2),
            // A little darker, with a higher bloom threshold: the wreck sector's sun clipped to a flat
            // white disc.
            exposure: 0.92,
            bloom: 0.7,
            bloomThreshold: 1.3,
            flashes: 0,
            rockTint: [0.9, 0.95, 1.05],
            vignette: 0.62,
        },
    },
    {
        // Comets: an icy comet tail, ice-blue and white, crossing meteors with glowing trails.
        sky: {
            // Deep, saturated blues (the white wisps made the sector milky: the ice vanished in it).
            deep: srgb(0x02050b),
            nebA: srgb(0x0e4a8c, 0.55),
            nebB: srgb(0x2a8fc4, 0.3),
            nebC: srgb(0x8fe6ff, 0.6),
            nebAmount: 0.7,
            nebScale: 1.5,
            warp: 3.5,
            glowDir: dir(0.3, 0.35, -0.88),
            glow: srgb(0x3fa8ff, 0.25),
            bandN: dir(0.6, 0.7, -0.3),
            band: srgb(0xbfe9ff, 0.3),
            stars: 1,
            sunDir: dir(0.2, 0.6, -0.77),
            sun: srgb(0xe8f6ff, 10),
            sunSize: 0.013,
        },
        run: {
            fogDensity: 0.008,
            fogTint: [0.82, 0.92, 1.02],
            hemiSky: srgb(0x9fe0ff, 0.55),
            hemiGround: srgb(0x10233a, 0.5),
            sunDir: dir(0.2, 0.6, -0.77),
            sunLight: srgb(0xe6f4ff, 2.4),
            rim: srgb(0x7fe0ff, 0.75),
            fleck: srgb(0xbff6ff, 0.7),
            dust: srgb(0xe0f6ff, 0.6),
            crystal: srgb(0xffd36b, 2.4),
            exposure: 0.9,
            bloom: 0.75,
            bloomThreshold: 1.5,
            flashes: 0,
            rockTint: [0.85, 1, 1.2],
            vignette: 0.6,
        },
    },
    {
        // Arrival: a golden-teal dawn behind a ringed planet and its orbital station.
        sky: {
            deep: srgb(0x05060c),
            nebA: srgb(0x1a5a6a, 0.5),
            nebB: srgb(0xc9772a, 0.45),
            nebC: srgb(0xffe2a8, 0.7),
            nebAmount: 0.6,
            nebScale: 1.2,
            warp: 2.8,
            glowDir: dir(0.2, -0.2, -0.95),
            glow: srgb(0xffb35a, 0.35),
            bandN: dir(-0.3, 0.9, 0.2),
            band: srgb(0xfff0d8, 0.28),
            stars: 0.85,
            // From the right: the ringed planet ahead shows a lit half, not its night side.
            sunDir: dir(0.85, 0.4, -0.25),
            sun: srgb(0xfff0d0, 11),
            sunSize: 0.014,
        },
        run: {
            fogDensity: 0.006,
            fogTint: [1, 1, 1],
            hemiSky: srgb(0xffd9a0, 0.5),
            hemiGround: srgb(0x12303a, 0.5),
            sunDir: dir(0.85, 0.4, -0.25),
            sunLight: srgb(0xfff0d8, 2.6),
            rim: srgb(0xffc27a, 0.55),
            fleck: srgb(0xffd27a, 0.6),
            dust: srgb(0xfff0d8, 0.5),
            crystal: srgb(0x63f0ff, 2.2),
            exposure: 1.08,
            bloom: 0.8,
            bloomThreshold: 1,
            flashes: 0,
            rockTint: [1.05, 1, 0.95],
            vignette: 0.55,
        },
    },
];

/** A zeroed runtime look (allocate once, fill with blendLook). */
export function newRuntimeLook(): RuntimeLook {
    return {
        fogDensity: 0,
        fogTint: [0, 0, 0],
        hemiSky: [0, 0, 0],
        hemiGround: [0, 0, 0],
        sunDir: [0, 0, -1],
        sunLight: [0, 0, 0],
        rim: [0, 0, 0],
        fleck: [0, 0, 0],
        dust: [0, 0, 0],
        crystal: [0, 0, 0],
        exposure: 1,
        bloom: 0,
        bloomThreshold: 0.9,
        flashes: 0,
        rockTint: [1, 1, 1],
        vignette: 0.55,
    };
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

function lerp3(a: Readonly<Vec3>, b: Readonly<Vec3>, k: number, out: Vec3): void {
    out[0] = lerp(a[0], b[0], k);
    out[1] = lerp(a[1], b[1], k);
    out[2] = lerp(a[2], b[2], k);
}

/** out = a + (b - a) * k for every runtime value (the sun direction is re-normalised). Allocation free. */
export function blendLook(a: Readonly<RuntimeLook>, b: Readonly<RuntimeLook>, k: number, out: RuntimeLook): RuntimeLook {
    const t = k < 0 ? 0 : k > 1 ? 1 : k;
    out.fogDensity = lerp(a.fogDensity, b.fogDensity, t);
    lerp3(a.fogTint, b.fogTint, t, out.fogTint);
    lerp3(a.hemiSky, b.hemiSky, t, out.hemiSky);
    lerp3(a.hemiGround, b.hemiGround, t, out.hemiGround);
    lerp3(a.sunDir, b.sunDir, t, out.sunDir);
    const l = Math.hypot(out.sunDir[0], out.sunDir[1], out.sunDir[2]) || 1;
    out.sunDir[0] /= l;
    out.sunDir[1] /= l;
    out.sunDir[2] /= l;
    lerp3(a.sunLight, b.sunLight, t, out.sunLight);
    lerp3(a.rim, b.rim, t, out.rim);
    lerp3(a.fleck, b.fleck, t, out.fleck);
    lerp3(a.dust, b.dust, t, out.dust);
    lerp3(a.crystal, b.crystal, t, out.crystal);
    out.exposure = lerp(a.exposure, b.exposure, t);
    out.bloom = lerp(a.bloom, b.bloom, t);
    out.bloomThreshold = lerp(a.bloomThreshold, b.bloomThreshold, t);
    out.flashes = lerp(a.flashes, b.flashes, t);
    lerp3(a.rockTint, b.rockTint, t, out.rockTint);
    out.vignette = lerp(a.vignette, b.vignette, t);
    return out;
}

/** The next sector's look starts fading in this far before its boundary (u)... */
export const FADE_BEFORE = 180;
/** ...and is complete this far after it (u). */
export const FADE_AFTER = 30;

/** Sectors to show at an arc length: sector a fading into sector b by k (b = a + 1, or a when last). */
export interface SkyBlend {
    a: number;
    b: number;
    k: number;
}

export const newSkyBlend = (): SkyBlend => ({ a: 0, b: 0, k: 0 });

/**
 * Which two sector looks are visible at arc length s and how far the cross-fade between them is.
 * Outside a fade window k = 0 and b is the NEXT sector (the one to bake ahead of time). Smoothstep
 * eased, continuous in s, allocation free.
 */
export function skyBlend(sectors: readonly SectorDef[], s: number, out: SkyBlend): SkyBlend {
    const n = sectors.length;
    if (n === 0) {
        out.a = out.b = 0;
        out.k = 0;
        return out;
    }
    // First boundary we have not yet fully crossed.
    let j = 1;
    while (j < n && s >= sectors[j].s0 + FADE_AFTER) j++;
    if (j >= n) {
        out.a = out.b = n - 1;
        out.k = 0;
        return out;
    }
    out.a = j - 1;
    out.b = j;
    const x = (s - (sectors[j].s0 - FADE_BEFORE)) / (FADE_BEFORE + FADE_AFTER);
    const c = x < 0 ? 0 : x > 1 ? 1 : x;
    out.k = c * c * (3 - 2 * c);
    return out;
}
