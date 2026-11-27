// Voyage sound: everything synthesized live with Web Audio (no files).
//
// Graph:  engine (two detuned saws + band-passed noise -> low-pass) ─┐
//         sector pad (three soft oscillators -> low-pass) ───────────┼─> master gain -> compressor -> out
//         one-shots (whoosh, chime, pickup, thud, chords) ───────────┘
//   engine     pitch and filter follow the pace (setEngine, called each frame; it only moves
//              AudioParams, allocation free); fades in while flying and out at the end
//   pad        one chord per sector; the voices glide to the next chord on a sector change
//   one-shots  short node chains built per event (events are rare; never per frame), freed by the
//              browser once they stop
//
// Behaviour: the AudioContext is created on the first unlock() (the Launch click or any gesture in
// the game) and resumed on later gestures if the browser suspended it. Mute is a master gain at 0,
// remembered in localStorage "cubeworld.voyage.muted" (try/catch: blocked storage is fine).
// suspend() / resume() follow pause and page visibility; dispose() closes the context.
// Nothing here throws: without Web Audio every method is a no-op.

export const MUTE_KEY = "cubeworld.voyage.muted";

/** Master volume (modest: the site has no other sound). */
const MASTER = 0.42;
const ENGINE_LEVEL = 0.16;
const PAD_LEVEL = 0.07;
/** C major pentatonic over two octaves (Hz), for the crystal chime. */
const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
/** One chord per sector (Hz): departure, nebula, belt, wreck, comets, arrival. */
const SECTOR_CHORDS: readonly (readonly [number, number, number])[] = [
    [130.81, 196.0, 329.63], // C3 G3 E4: open, calm
    [110.0, 164.81, 277.18], // A2 E3 C#4: bright, dreamy
    [98.0, 146.83, 233.08], // G2 D3 Bb3: heavier
    [87.31, 130.81, 207.65], // F2 C3 Ab3: dark, metallic
    [116.54, 174.61, 293.66], // Bb2 F3 D4: icy lift
    [130.81, 196.0, 392.0], // C3 G3 G4: home
];

type Ctor = typeof AudioContext;

function audioCtor(): Ctor | null {
    if (typeof window === "undefined") return null;
    const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
    return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function readMuted(): boolean {
    try {
        return typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
    } catch {
        return false;
    }
}

function writeMuted(m: boolean): void {
    try {
        if (typeof localStorage !== "undefined") localStorage.setItem(MUTE_KEY, m ? "1" : "0");
    } catch {
        /* remembered for this launch only */
    }
}

interface Graph {
    ctx: AudioContext;
    master: GainNode;
    fx: GainNode;
    engineGain: GainNode;
    engineFilter: BiquadFilterNode;
    saws: [OscillatorNode, OscillatorNode];
    rumble: BiquadFilterNode;
    padGain: GainNode;
    pad: [OscillatorNode, OscillatorNode, OscillatorNode];
    noise: AudioBuffer;
}

export class VoyageAudio {
    private g: Graph | null = null;
    private failed = false;
    private disposed = false;
    private _muted = readMuted();
    private suspended = false;
    private engineOn = false;
    private sector = -1;
    private lastChime = 0;
    private lastPace = -1;

    get muted(): boolean {
        return this._muted;
    }

    /** True once a context exists and is running. */
    get running(): boolean {
        return !!this.g && this.g.ctx.state === "running";
    }

    /** Create or resume the context. Call from user gestures (it is cheap when already running). */
    unlock(): void {
        if (this.disposed || this.failed) return;
        if (!this.g) this.build();
        const g = this.g;
        if (g && !this.suspended && g.ctx.state === "suspended") this.safe(() => void g.ctx.resume().catch(() => {}));
    }

    private build(): void {
        const C = audioCtor();
        if (!C) {
            this.failed = true;
            return;
        }
        try {
            const ctx = new C();
            const now = ctx.currentTime;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -16;
            comp.ratio.value = 4;
            comp.connect(ctx.destination);
            const master = ctx.createGain();
            master.gain.value = this._muted ? 0 : MASTER;
            master.connect(comp);
            const fx = ctx.createGain();
            fx.gain.value = 1;
            fx.connect(master);

            // Noise buffer shared by every noise source (1 s, white).
            const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const d = noise.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

            // Engine drone.
            const engineGain = ctx.createGain();
            engineGain.gain.value = 0;
            engineGain.connect(master);
            const engineFilter = ctx.createBiquadFilter();
            engineFilter.type = "lowpass";
            engineFilter.frequency.value = 420;
            engineFilter.Q.value = 0.8;
            engineFilter.connect(engineGain);
            const mk = (detune: number): OscillatorNode => {
                const o = ctx.createOscillator();
                o.type = "sawtooth";
                o.frequency.value = 55;
                o.detune.value = detune;
                const lv = ctx.createGain();
                lv.gain.value = 0.5;
                o.connect(lv).connect(engineFilter);
                o.start(now);
                return o;
            };
            const saws: [OscillatorNode, OscillatorNode] = [mk(-9), mk(8)];
            const rumbleSrc = ctx.createBufferSource();
            rumbleSrc.buffer = noise;
            rumbleSrc.loop = true;
            const rumble = ctx.createBiquadFilter();
            rumble.type = "bandpass";
            rumble.frequency.value = 180;
            rumble.Q.value = 0.7;
            const rumbleLv = ctx.createGain();
            rumbleLv.gain.value = 0.55;
            rumbleSrc.connect(rumble).connect(rumbleLv).connect(engineFilter);
            rumbleSrc.start(now);

            // Sector pad.
            const padGain = ctx.createGain();
            padGain.gain.value = 0;
            const padFilter = ctx.createBiquadFilter();
            padFilter.type = "lowpass";
            padFilter.frequency.value = 900;
            padFilter.connect(padGain).connect(master);
            const types: OscillatorType[] = ["sine", "triangle", "sine"];
            const pad = [0, 1, 2].map((i) => {
                const o = ctx.createOscillator();
                o.type = types[i];
                o.frequency.value = SECTOR_CHORDS[0][i];
                o.detune.value = (i - 1) * 4;
                const lv = ctx.createGain();
                lv.gain.value = i === 2 ? 0.45 : 0.7;
                o.connect(lv).connect(padFilter);
                o.start(now);
                return o;
            }) as [OscillatorNode, OscillatorNode, OscillatorNode];

            this.g = { ctx, master, fx, engineGain, engineFilter, saws, rumble, padGain, pad, noise };
            if (this.suspended) this.safe(() => void ctx.suspend().catch(() => {}));
        } catch {
            this.failed = true;
            this.g = null;
        }
    }

    /** Run a Web Audio call; a browser quirk must never break the game. */
    private safe(fn: () => void): void {
        try {
            fn();
        } catch {
            /* ignore */
        }
    }

    setMuted(m: boolean): void {
        this._muted = m;
        writeMuted(m);
        const g = this.g;
        if (g) this.safe(() => g.master.gain.setTargetAtTime(m ? 0 : MASTER, g.ctx.currentTime, 0.05));
    }

    toggleMute(): boolean {
        this.setMuted(!this._muted);
        return this._muted;
    }

    /** Pause / hidden page: stop the clock (and the CPU). */
    suspend(): void {
        this.suspended = true;
        const g = this.g;
        if (g && g.ctx.state === "running") this.safe(() => void g.ctx.suspend().catch(() => {}));
    }

    resume(): void {
        this.suspended = false;
        const g = this.g;
        if (g && g.ctx.state === "suspended") this.safe(() => void g.ctx.resume().catch(() => {}));
    }

    /**
     * Engine and pad levels: `on` while the ship flies (fades over ~0.4 s), `pace` 0..1 from the
     * slowest to the fastest pace. Call every frame: it only schedules AudioParam targets.
     */
    setEngine(on: boolean, pace: number): void {
        const g = this.g;
        if (!g || g.ctx.state !== "running") return;
        const t = g.ctx.currentTime;
        const k = pace < 0 ? 0 : pace > 1 ? 1 : pace;
        try {
            if (on !== this.engineOn) {
                this.engineOn = on;
                g.engineGain.gain.setTargetAtTime(on ? ENGINE_LEVEL : 0, t, on ? 0.35 : 0.6);
                g.padGain.gain.setTargetAtTime(on ? PAD_LEVEL : PAD_LEVEL * 0.5, t, 1.2);
            }
            // The pace changes slowly: skip tiny moves rather than queue automation every frame.
            if (Math.abs(k - this.lastPace) < 0.004) return;
            this.lastPace = k;
            const f = 46 + 26 * k;
            g.saws[0].frequency.setTargetAtTime(f, t, 0.3);
            g.saws[1].frequency.setTargetAtTime(f * 1.004, t, 0.3);
            g.engineFilter.frequency.setTargetAtTime(320 + 900 * k, t, 0.3);
            g.rumble.frequency.setTargetAtTime(140 + 160 * k, t, 0.3);
        } catch {
            /* ignore */
        }
    }

    /** Glide the pad to the chord of sector `i` (0..5). */
    setSector(i: number): void {
        const g = this.g;
        const n = SECTOR_CHORDS.length;
        const idx = i < 0 ? 0 : i >= n ? n - 1 : i;
        if (!g || idx === this.sector) return;
        this.sector = idx;
        const chord = SECTOR_CHORDS[idx];
        this.safe(() => {
            const t = g.ctx.currentTime;
            for (let v = 0; v < 3; v++) g.pad[v].frequency.setTargetAtTime(chord[v], t, 0.9);
        });
    }

    // ── One-shots ──────────────────────────────────────────────────────────────────────────────

    private live(): Graph | null {
        const g = this.g;
        return g && g.ctx.state === "running" && !this._muted ? g : null;
    }

    private tone(g: Graph, type: OscillatorType, freq: number, at: number, dur: number, level: number, pan = 0, toFreq = 0): void {
        const ctx = g.ctx;
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq, at);
        if (toFreq > 0) o.frequency.exponentialRampToValueAtTime(toFreq, at + dur);
        const a = ctx.createGain();
        a.gain.setValueAtTime(0.0001, at);
        a.gain.exponentialRampToValueAtTime(level, at + Math.min(0.02, dur * 0.2));
        a.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        let out: AudioNode = a;
        if (pan !== 0 && typeof ctx.createStereoPanner === "function") {
            const p = ctx.createStereoPanner();
            p.pan.value = pan;
            a.connect(p);
            out = p;
        }
        out.connect(g.fx);
        o.connect(a);
        o.start(at);
        o.stop(at + dur + 0.05);
    }

    private noiseBurst(g: Graph, at: number, dur: number, level: number, type: BiquadFilterType, f0: number, f1: number, pan = 0): void {
        const ctx = g.ctx;
        const src = ctx.createBufferSource();
        src.buffer = g.noise;
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.Q.value = 1.2;
        f.frequency.setValueAtTime(f0, at);
        f.frequency.exponentialRampToValueAtTime(f1, at + dur);
        const a = ctx.createGain();
        a.gain.setValueAtTime(0.0001, at);
        a.gain.exponentialRampToValueAtTime(level, at + dur * 0.35);
        a.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        src.connect(f).connect(a);
        let out: AudioNode = a;
        if (pan !== 0 && typeof ctx.createStereoPanner === "function") {
            const p = ctx.createStereoPanner();
            p.pan.value = pan;
            a.connect(p);
            out = p;
        }
        out.connect(g.fx);
        src.start(at, Math.random() * 0.5);
        src.stop(at + dur + 0.05);
    }

    /** An obstacle shaved past: a noise whoosh, panned to its side (-1 left .. 1 right). */
    nearMiss(pan: number): void {
        const g = this.live();
        if (!g) return;
        const p = pan < -1 ? -1 : pan > 1 ? 1 : pan;
        this.safe(() => this.noiseBurst(g, g.ctx.currentTime, 0.42, 0.32, "bandpass", 500, 2600, p * 0.85));
    }

    /** A crystal: a pentatonic chime that climbs with the streak of crystals caught in a row. */
    crystal(streak: number): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        // Two crystals in the same instant would only sound louder: space them a little.
        const at = Math.max(t, this.lastChime + 0.045);
        this.lastChime = at;
        const n = Math.max(0, Math.floor(streak));
        const f = PENTA[Math.min(PENTA.length - 1, n)];
        this.safe(() => {
            this.tone(g, "sine", f, at, 0.35, 0.16);
            this.tone(g, "triangle", f * 2, at, 0.18, 0.04);
        });
    }

    /** A shield cell: a warm rising pair. */
    shield(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            this.tone(g, "triangle", 392, t, 0.25, 0.16, 0, 523.25);
            this.tone(g, "sine", 659.25, t + 0.12, 0.4, 0.14);
            this.tone(g, "sine", 987.77, t + 0.2, 0.45, 0.08);
        });
    }

    /** A magnet: a wobbling sweep. */
    magnet(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            this.tone(g, "square", 220, t, 0.35, 0.05, 0, 880);
            this.tone(g, "sine", 440, t + 0.05, 0.5, 0.12, 0, 1320);
        });
    }

    /** A hit: a low thud and a crackle. */
    hit(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            this.tone(g, "sine", 110, t, 0.45, 0.5, 0, 38);
            this.noiseBurst(g, t, 0.35, 0.35, "lowpass", 3200, 300);
            this.noiseBurst(g, t + 0.03, 0.22, 0.12, "highpass", 2500, 6000);
        });
    }

    /** The ship broke apart. */
    destroyed(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            this.tone(g, "sine", 80, t, 1.2, 0.5, 0, 28);
            this.noiseBurst(g, t, 1.3, 0.4, "lowpass", 2400, 120);
        });
    }

    /** Through the arrival gate: a wide major chord. */
    gate(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            const chord = [261.63, 329.63, 392.0, 523.25, 659.25];
            for (let i = 0; i < chord.length; i++) this.tone(g, i % 2 ? "triangle" : "sine", chord[i], t + i * 0.04, 2.4, 0.1);
            this.noiseBurst(g, t, 1.4, 0.18, "bandpass", 300, 4000);
        });
    }

    /** Result screen: a short jingle (rising when complete, falling when lost). */
    end(complete: boolean): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        const notes = complete ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 293.66, 261.63];
        this.safe(() => {
            for (let i = 0; i < notes.length; i++) this.tone(g, "triangle", notes[i], t + i * 0.13, i === notes.length - 1 ? 0.7 : 0.22, 0.12);
        });
    }

    /** Close the context (a new launch creates a fresh one). */
    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        const g = this.g;
        this.g = null;
        if (g) this.safe(() => void g.ctx.close().catch(() => {}));
    }
}
