// Camera shake (trauma model): offset = SHAKE.max u * trauma^2, trauma decays SHAKE.decay per second.
// Always 0 with reduced motion. Smooth pseudo-noise from summed sines (no allocation, no RNG).

export const SHAKE = { max: 0.45, decay: 1.6, hit: 0.5, nearMiss: 0.06, destroyed: 0.9, gate: 0.25 } as const;

export class Shake {
    trauma = 0;
    x = 0;
    y = 0;
    z = 0;
    private t = 0;

    add(k: number): void {
        this.trauma = Math.min(1, this.trauma + k);
    }

    update(dt: number, reducedMotion: boolean): void {
        if (reducedMotion) {
            this.trauma = 0;
            this.x = this.y = this.z = 0;
            return;
        }
        const step = dt > 0 ? dt : 0;
        this.t += step;
        this.trauma = Math.max(0, this.trauma - SHAKE.decay * step);
        const a = SHAKE.max * this.trauma * this.trauma;
        const t = this.t;
        this.x = a * (Math.sin(t * 47.3) * 0.6 + Math.sin(t * 91.1 + 1.3) * 0.4);
        this.y = a * (Math.sin(t * 53.7 + 2.1) * 0.6 + Math.sin(t * 77.9 + 0.4) * 0.4);
        this.z = a * (Math.sin(t * 61.9 + 4.2) * 0.6 + Math.sin(t * 83.3 + 3.3) * 0.4);
    }
}
