// Voyage sound: everything synthesized live with Web Audio (no files).
//
// Graph:
//   engine  air rush (looped noise -> low-pass) + a soft hum (two sines beating slowly) -> engine gain ─┐
//   music   generative ambient: pad chords + sparse bell notes -> music bus -> low-pass ──┬─ dry ────────┼─> master -> compressor -> out
//                                                                                     └─ reverb ─────┤
//   fx      one-shots (whoosh, chime, pickup, thud, chords) -> fx bus ──── dry + a little reverb ────┘
//
//   engine  cutoff and hum pitch follow the pace (setEngine, called each frame; it only moves
//           AudioParams). No sawtooth: the old buzzy drone is gone.
//   music   each sector has its own pentatonic scale and two chords (musicPlan.ts, pure and tested).
//           A small look-ahead scheduler, driven by setEngine, starts a chord every CHORD_TIME s (slow
//           swells that cross-fade) and a soft bell note every 1.4 to 3.2 s. Notes are short node chains,
//           a few per second at most, freed by the browser once they stop.
//   reverb  a ConvolverNode with an impulse response generated once (decaying stereo noise).
//
// Behaviour: the AudioContext is created on the first unlock() (the Launch click or any gesture in
// the game) and resumed on later gestures if the browser suspended it. Mute is a master gain at 0,
// remembered in localStorage "cubeworld.voyage.muted" (try/catch: blocked storage is fine).
// suspend() / resume() follow pause and page visibility; dispose() closes the context.
// Nothing here throws: without Web Audio every method is a no-op.

import { BELL_GAP_MAX, BELL_GAP_MIN, CHORD_TIME, chimeFreq, chordFor, bellFreq, sectorIndex } from "./musicPlan";

export const MUTE_KEY = "cubeworld.voyage.muted";

/** Master volume (modest: the site has no other sound). */
const MASTER = 0.5;
const ENGINE_LEVEL = 0.075;
/** Music bus level while flying, and while the result / pause screens show. */
const MUSIC_LEVEL = 0.16;
const MUSIC_IDLE = 0.1;
/** Wet (reverb) level of the music and of the one-shots. */
const MUSIC_WET = 0.85;
const FX_WET = 0.22;
/** Look-ahead of the music scheduler (s). */
const AHEAD = 0.25;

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

/** Reverb impulse: stereo noise with an exponential decay and a darkening tail (seconds). */
function makeImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const n = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, n, rate);
    for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < n; i++) {
            const k = i / n;
            // One-pole low-pass that closes along the tail: early reflections bright, tail soft.
            const a = 0.25 + 0.7 * k;
            lp = lp * a + (Math.random() * 2 - 1) * (1 - a);
            d[i] = lp * Math.pow(1 - k, 2.6) * 2.2;
        }
    }
    return buf;
}

interface Graph {
    ctx: AudioContext;
    master: GainNode;
    fx: GainNode;
    engineGain: GainNode;
    engineFilter: BiquadFilterNode;
    hum: [OscillatorNode, OscillatorNode];
    music: GainNode;
    noise: AudioBuffer;
}

export class VoyageAudio {
    private g: Graph | null = null;
    private failed = false;
    private disposed = false;
    private _muted = readMuted();
    private suspended = false;
    private engineOn = false;
    private sector = 0;
    private lastChime = 0;
    private lastPace = -1;
    /** Music scheduler: next chord / bell start (context time) and the chord counter. */
    private nextChord = 0;
    private nextBell = 0;
    private chordN = 0;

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
            comp.threshold.value = -18;
            comp.ratio.value = 3;
            comp.connect(ctx.destination);
            const master = ctx.createGain();
            master.gain.value = this._muted ? 0 : MASTER;
            master.connect(comp);

            // Shared reverb.
            const reverb = ctx.createConvolver();
            reverb.buffer = makeImpulse(ctx, 3.2);
            reverb.connect(master);

            // One-shots: dry plus a touch of reverb.
            const fx = ctx.createGain();
            fx.connect(master);
            const fxSend = ctx.createGain();
            fxSend.gain.value = FX_WET;
            fx.connect(fxSend).connect(reverb);

            // Music bus: soft low-pass, dry plus a lot of reverb.
            const music = ctx.createGain();
            music.gain.value = 0;
            const musicTone = ctx.createBiquadFilter();
            musicTone.type = "lowpass";
            musicTone.frequency.value = 2400;
            musicTone.Q.value = 0.5;
            music.connect(musicTone);
            const dry = ctx.createGain();
            dry.gain.value = 0.55;
            musicTone.connect(dry).connect(master);
            const wet = ctx.createGain();
            wet.gain.value = MUSIC_WET;
            musicTone.connect(wet).connect(reverb);

            // Noise buffer shared by every noise source (2 s, brown-ish: integrated white noise).
            const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
            const d = noise.getChannelData(0);
            let b = 0;
            for (let i = 0; i < d.length; i++) {
                b = (b + 0.035 * (Math.random() * 2 - 1)) / 1.035;
                d[i] = b * 3.2;
            }

            // Engine: a soft air rush and a low hum (two sines a fraction of a hertz apart: slow beating).
            const engineGain = ctx.createGain();
            engineGain.gain.value = 0;
            engineGain.connect(master);
            const engineFilter = ctx.createBiquadFilter();
            engineFilter.type = "lowpass";
            engineFilter.frequency.value = 300;
            engineFilter.Q.value = 0.4;
            engineFilter.connect(engineGain);
            const rush = ctx.createBufferSource();
            rush.buffer = noise;
            rush.loop = true;
            rush.connect(engineFilter);
            rush.start(now);
            const humLv = ctx.createGain();
            humLv.gain.value = 0.18;
            humLv.connect(engineGain);
            const mk = (f: number): OscillatorNode => {
                const o = ctx.createOscillator();
                o.type = "sine";
                o.frequency.value = f;
                o.connect(humLv);
                o.start(now);
                return o;
            };
            const hum: [OscillatorNode, OscillatorNode] = [mk(55), mk(55.35)];

            this.g = { ctx, master, fx, engineGain, engineFilter, hum, music, noise };
            this.nextChord = now + 0.1;
            this.nextBell = now + 2.5;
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
     * Engine and music levels: `on` while the ship flies (fades over ~0.4 s), `pace` 0..1 from the
     * slowest to the fastest pace. Call every frame: it schedules AudioParam targets and, a few
     * times a second at most, the next music notes.
     */
    setEngine(on: boolean, pace: number): void {
        const g = this.g;
        if (!g || g.ctx.state !== "running") return;
        const t = g.ctx.currentTime;
        const k = pace < 0 ? 0 : pace > 1 ? 1 : pace;
        try {
            if (on !== this.engineOn) {
                this.engineOn = on;
                g.engineGain.gain.setTargetAtTime(on ? ENGINE_LEVEL : 0, t, on ? 0.4 : 0.7);
                g.music.gain.setTargetAtTime(on ? MUSIC_LEVEL : MUSIC_IDLE, t, 1.5);
            }
            if (!this._muted) this.scheduleMusic(g, t);
            // The pace changes slowly: skip tiny moves rather than queue automation every frame.
            if (Math.abs(k - this.lastPace) < 0.004) return;
            this.lastPace = k;
            g.hum[0].frequency.setTargetAtTime(52 + 14 * k, t, 0.5);
            g.hum[1].frequency.setTargetAtTime(52.35 + 14 * k, t, 0.5);
            g.engineFilter.frequency.setTargetAtTime(240 + 520 * k, t, 0.5);
        } catch {
            /* ignore */
        }
    }

    /** Switch the music to sector `i` (0..5): the next chord and bells use its scale. */
    setSector(i: number): void {
        const idx = sectorIndex(i);
        if (idx === this.sector) return;
        this.sector = idx;
        this.chordN = 0;
        // Start the new sector's first chord soon, so the change of colour is heard.
        const g = this.g;
        if (g) this.nextChord = Math.min(this.nextChord, g.ctx.currentTime + 0.6);
    }

    // ── Music ──────────────────────────────────────────────────────────────────────────────────

    private scheduleMusic(g: Graph, now: number): void {
        // After a long suspend the clock jumps: never queue a backlog.
        if (this.nextChord < now - 1) this.nextChord = now;
        if (this.nextBell < now - 1) this.nextBell = now + 0.5;
        if (this.nextChord < now + AHEAD) {
            const at = Math.max(this.nextChord, now);
            const chord = chordFor(this.sector, this.chordN++);
            for (let v = 0; v < chord.length; v++) this.padVoice(g, chord[v], at + v * 0.07, CHORD_TIME + 3.5, v === 0 ? 0.11 : 0.075, (v - 1) * 0.35);
            this.nextChord = at + CHORD_TIME;
        }
        if (this.nextBell < now + AHEAD) {
            const at = Math.max(this.nextBell, now);
            const f = bellFreq(this.sector, Math.random());
            this.bell(g, f, at, 0.05 + Math.random() * 0.035, Math.random() * 1.2 - 0.6);
            this.nextBell = at + BELL_GAP_MIN + Math.random() * (BELL_GAP_MAX - BELL_GAP_MIN);
        }
    }

    /** One pad voice: a sine and a quiet triangle an octave up, slow swell in and long fade out. */
    private padVoice(g: Graph, freq: number, at: number, dur: number, level: number, pan: number): void {
        this.safe(() => {
            const ctx = g.ctx;
            const a = ctx.createGain();
            a.gain.setValueAtTime(0.0001, at);
            a.gain.exponentialRampToValueAtTime(level, at + 2.6);
            a.gain.setTargetAtTime(0.0001, at + dur - 3.2, 1.1);
            const out = this.panned(ctx, a, pan);
            out.connect(g.music);
            const o1 = ctx.createOscillator();
            o1.type = "sine";
            o1.frequency.value = freq;
            o1.detune.value = -4;
            o1.connect(a);
            const o2 = ctx.createOscillator();
            o2.type = "triangle";
            o2.frequency.value = freq * 2;
            o2.detune.value = 5;
            const lv = ctx.createGain();
            lv.gain.value = 0.18;
            o2.connect(lv).connect(a);
            o1.start(at);
            o2.start(at);
            o1.stop(at + dur + 0.2);
            o2.stop(at + dur + 0.2);
        });
    }

    /** A soft bell: sine plus a faint inharmonic partial, quick attack, long ring into the reverb. */
    private bell(g: Graph, freq: number, at: number, level: number, pan: number): void {
        this.safe(() => {
            const ctx = g.ctx;
            const a = ctx.createGain();
            a.gain.setValueAtTime(0.0001, at);
            a.gain.exponentialRampToValueAtTime(level, at + 0.02);
            a.gain.exponentialRampToValueAtTime(0.0001, at + 2.8);
            this.panned(ctx, a, pan).connect(g.music);
            const o1 = ctx.createOscillator();
            o1.type = "sine";
            o1.frequency.value = freq;
            o1.connect(a);
            const o2 = ctx.createOscillator();
            o2.type = "sine";
            o2.frequency.value = freq * 2.76;
            const lv = ctx.createGain();
            lv.gain.setValueAtTime(0.25, at);
            lv.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
            o2.connect(lv).connect(a);
            o1.start(at);
            o2.start(at);
            o1.stop(at + 3);
            o2.stop(at + 1);
        });
    }

    private panned(ctx: AudioContext, node: AudioNode, pan: number): AudioNode {
        if (pan === 0 || typeof ctx.createStereoPanner !== "function") return node;
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        node.connect(p);
        return p;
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
        this.panned(ctx, a, pan).connect(g.fx);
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
        f.Q.value = 0.9;
        f.frequency.setValueAtTime(f0, at);
        f.frequency.exponentialRampToValueAtTime(f1, at + dur);
        const a = ctx.createGain();
        a.gain.setValueAtTime(0.0001, at);
        a.gain.exponentialRampToValueAtTime(level, at + dur * 0.35);
        a.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        src.connect(f).connect(a);
        this.panned(ctx, a, pan).connect(g.fx);
        src.start(at, Math.random() * 1.2);
        src.stop(at + dur + 0.05);
    }

    /** An obstacle shaved past: a soft whoosh, panned to its side (-1 left .. 1 right). */
    nearMiss(pan: number): void {
        const g = this.live();
        if (!g) return;
        const p = pan < -1 ? -1 : pan > 1 ? 1 : pan;
        this.safe(() => this.noiseBurst(g, g.ctx.currentTime, 0.5, 0.5, "bandpass", 380, 1600, p * 0.8));
    }

    /** A crystal: a chime in the sector's scale that climbs with the streak of crystals in a row. */
    crystal(streak: number): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        // Two crystals in the same instant would only sound louder: space them a little.
        const at = Math.max(t, this.lastChime + 0.05);
        this.lastChime = at;
        const f = chimeFreq(this.sector, Math.max(0, Math.floor(streak)));
        this.safe(() => {
            this.tone(g, "sine", f, at, 0.5, 0.11);
            this.tone(g, "sine", f * 2, at, 0.22, 0.025);
        });
    }

    /** A shield cell: a warm rising pair. */
    shield(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            this.tone(g, "sine", 392, t, 0.3, 0.13, 0, 523.25);
            this.tone(g, "sine", 659.25, t + 0.12, 0.6, 0.11);
            this.tone(g, "sine", 987.77, t + 0.22, 0.7, 0.06);
        });
    }

    /** A magnet: a gentle rising sweep. */
    magnet(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            this.tone(g, "triangle", 330, t, 0.45, 0.06, 0, 990);
            this.tone(g, "sine", 495, t + 0.06, 0.6, 0.09, 0, 1320);
        });
    }

    /** A hit: a low thud and a short crackle. */
    hit(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            this.tone(g, "sine", 120, t, 0.45, 0.42, 0, 40);
            this.noiseBurst(g, t, 0.35, 0.5, "lowpass", 2400, 250);
        });
    }

    /** The ship broke apart. */
    destroyed(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            this.tone(g, "sine", 90, t, 1.3, 0.45, 0, 30);
            this.noiseBurst(g, t, 1.4, 0.55, "lowpass", 1800, 110);
        });
    }

    /** Through the arrival gate: a wide, soft major chord. */
    gate(): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        this.safe(() => {
            const chord = [261.63, 329.63, 392.0, 523.25, 659.25];
            for (let i = 0; i < chord.length; i++) this.tone(g, "sine", chord[i], t + i * 0.06, 2.8, 0.075);
            this.noiseBurst(g, t, 1.6, 0.25, "bandpass", 250, 2400);
        });
    }

    /** Result screen: a short jingle (rising when complete, falling when lost). */
    end(complete: boolean): void {
        const g = this.live();
        if (!g) return;
        const t = g.ctx.currentTime;
        const notes = complete ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 293.66, 261.63];
        this.safe(() => {
            for (let i = 0; i < notes.length; i++) this.tone(g, "sine", notes[i], t + i * 0.14, i === notes.length - 1 ? 1.1 : 0.35, 0.1);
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
