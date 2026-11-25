// Screen shake (trauma model): offset = 0.35 u * trauma^2, trauma decays 1.5 / s. Always 0 with
// reduced motion. Smooth pseudo-noise from summed sines (no allocation, no RNG).

export const SHAKE = { max: 0.35, decay: 1.5, hit: 0.3, bigKill: 0.15, bossDeath: 0.5, bossPhase: 0.3, takeoff: 0.1 } as const;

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
        this.t += dt;
        this.trauma = Math.max(0, this.trauma - SHAKE.decay * dt);
        const a = SHAKE.max * this.trauma * this.trauma;
        const t = this.t;
        this.x = a * (Math.sin(t * 47.3) * 0.6 + Math.sin(t * 91.1 + 1.3) * 0.4);
        this.y = a * (Math.sin(t * 53.7 + 2.1) * 0.6 + Math.sin(t * 77.9 + 0.4) * 0.4);
        this.z = a * (Math.sin(t * 61.9 + 4.2) * 0.6 + Math.sin(t * 83.3 + 3.3) * 0.4);
    }
}
