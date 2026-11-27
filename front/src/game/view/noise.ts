// Deterministic 3D noise for the procedural geometry of the voyage (asteroids, ice, scenery layout).
// Pure TypeScript, no three: an integer lattice hash, smooth value noise (quintic fade) and fbm.
// The GPU shaders have their own GLSL noise (view/shaders.ts); this one only runs at load.

/** Hash of an integer lattice point and a seed, in [0, 1). */
export function hash3(x: number, y: number, z: number, seed: number): number {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x1b873593) ^ Math.imul(seed | 0, 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth value noise at (x, y, z), in [-1, 1]. Continuous, deterministic for a seed. */
export function valueNoise3(x: number, y: number, z: number, seed: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const u = fade(x - xi);
    const v = fade(y - yi);
    const w = fade(z - zi);
    const c000 = hash3(xi, yi, zi, seed);
    const c100 = hash3(xi + 1, yi, zi, seed);
    const c010 = hash3(xi, yi + 1, zi, seed);
    const c110 = hash3(xi + 1, yi + 1, zi, seed);
    const c001 = hash3(xi, yi, zi + 1, seed);
    const c101 = hash3(xi + 1, yi, zi + 1, seed);
    const c011 = hash3(xi, yi + 1, zi + 1, seed);
    const c111 = hash3(xi + 1, yi + 1, zi + 1, seed);
    const x00 = c000 + (c100 - c000) * u;
    const x10 = c010 + (c110 - c010) * u;
    const x01 = c001 + (c101 - c001) * u;
    const x11 = c011 + (c111 - c011) * u;
    const y0 = x00 + (x10 - x00) * v;
    const y1 = x01 + (x11 - x01) * v;
    return (y0 + (y1 - y0) * w) * 2 - 1;
}

/** Fractal sum of `octaves` value-noise layers (lacunarity ~2, gain 0.5), normalised to [-1, 1]. */
export function fbm3(x: number, y: number, z: number, seed: number, octaves = 4): number {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let f = 1;
    for (let i = 0; i < octaves; i++) {
        sum += amp * valueNoise3(x * f, y * f, z * f, seed + i * 101);
        norm += amp;
        amp *= 0.5;
        f *= 2.03;
    }
    return norm > 0 ? sum / norm : 0;
}
