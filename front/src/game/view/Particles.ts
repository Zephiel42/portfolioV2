// Pooled additive particles of the voyage (sparks, catch bursts, explosions), simulated in world
// space in typed arrays and drawn through the shared Billboards as short streaks stretched along
// their velocity (a glow when `stretch` is 0). New particles are dropped when the pool is full.
// No allocation per frame.

import type { Billboards } from "./Billboards";

export class Particles {
    private readonly cap: number;
    private count = 0;
    private readonly pos: Float32Array;
    private readonly vel: Float32Array;
    private readonly col: Float32Array;
    private readonly life: Float32Array;
    private readonly maxLife: Float32Array;
    private readonly size: Float32Array;
    private readonly drag: Float32Array;
    private readonly stretch: Float32Array;
    /** Multiplier on spawn counts (lower with reduced motion). */
    density = 1;

    constructor(cap: number) {
        this.cap = cap;
        this.pos = new Float32Array(cap * 3);
        this.vel = new Float32Array(cap * 3);
        this.col = new Float32Array(cap * 3);
        this.life = new Float32Array(cap);
        this.maxLife = new Float32Array(cap);
        this.size = new Float32Array(cap);
        this.drag = new Float32Array(cap);
        this.stretch = new Float32Array(cap);
    }

    /** One particle (world coords, linear HDR colour). Returns false when the pool is full. */
    emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, g: number, b: number, life: number, size: number, drag = 2, stretch = 0.04): boolean {
        if (this.count >= this.cap || !(life > 0)) return false;
        const i = this.count++;
        const o = i * 3;
        this.pos[o] = x;
        this.pos[o + 1] = y;
        this.pos[o + 2] = z;
        this.vel[o] = vx;
        this.vel[o + 1] = vy;
        this.vel[o + 2] = vz;
        this.col[o] = r;
        this.col[o + 1] = g;
        this.col[o + 2] = b;
        this.life[i] = this.maxLife[i] = life;
        this.size[i] = size;
        this.drag[i] = drag;
        this.stretch[i] = stretch;
        return true;
    }

    /**
     * Spherical burst of n particles at (x, y, z), carried by a base velocity (bvx, bvy, bvz) so the
     * burst keeps up with the ship. `rand` is the view's effect RNG (not the sim's).
     */
    burst(
        x: number,
        y: number,
        z: number,
        bvx: number,
        bvy: number,
        bvz: number,
        n: number,
        r: number,
        g: number,
        b: number,
        speed: number,
        life: number,
        size: number,
        stretch: number,
        rand: () => number,
    ): void {
        const count = Math.max(1, Math.round(n * this.density));
        for (let i = 0; i < count; i++) {
            // Uniform direction on the sphere.
            const cz = rand() * 2 - 1;
            const a = rand() * Math.PI * 2;
            const sr = Math.sqrt(1 - cz * cz);
            const sp = speed * (0.3 + 0.7 * rand());
            const k = 0.7 + rand() * 0.6;
            if (
                !this.emit(
                    x,
                    y,
                    z,
                    bvx + Math.cos(a) * sr * sp,
                    bvy + Math.sin(a) * sr * sp,
                    bvz + cz * sp,
                    r * k,
                    g * k,
                    b * k,
                    life * (0.55 + 0.6 * rand()),
                    size * (0.6 + 0.8 * rand()),
                    2.2,
                    stretch,
                )
            )
                return;
        }
    }

    update(dt: number): void {
        if (!(dt > 0)) return;
        const p = this.pos;
        const v = this.vel;
        for (let i = this.count - 1; i >= 0; i--) {
            this.life[i] -= dt;
            if (this.life[i] <= 0) {
                this.kill(i);
                continue;
            }
            const o = i * 3;
            const k = Math.exp(-this.drag[i] * dt);
            v[o] *= k;
            v[o + 1] *= k;
            v[o + 2] *= k;
            p[o] += v[o] * dt;
            p[o + 1] += v[o + 1] * dt;
            p[o + 2] += v[o + 2] * dt;
        }
    }

    /** Draw the live particles into the billboards (relative to a frame moving at (fvx, fvy, fvz)). */
    write(bb: Billboards, fvx: number, fvy: number, fvz: number): void {
        const p = this.pos;
        const v = this.vel;
        const c = this.col;
        for (let i = 0; i < this.count; i++) {
            const o = i * 3;
            const f = this.life[i] / this.maxLife[i];
            const fade = Math.min(1, f * 1.8) * f;
            const st = this.stretch[i];
            // Streak along the velocity seen from the moving camera (sparks read as speed lines).
            bb.streak(
                p[o],
                p[o + 1],
                p[o + 2],
                -(v[o] - fvx) * st,
                -(v[o + 1] - fvy) * st,
                -(v[o + 2] - fvz) * st,
                this.size[i] * (0.4 + 0.6 * f),
                c[o] * fade,
                c[o + 1] * fade,
                c[o + 2] * fade,
                1,
            );
        }
    }

    private kill(i: number): void {
        const last = --this.count;
        if (i === last) return;
        this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.vel.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.col.copyWithin(i * 3, last * 3, last * 3 + 3);
        this.life[i] = this.life[last];
        this.maxLife[i] = this.maxLife[last];
        this.size[i] = this.size[last];
        this.drag[i] = this.drag[last];
        this.stretch[i] = this.stretch[last];
    }

    clear(): void {
        this.count = 0;
    }

    get alive(): number {
        return this.count;
    }
}
