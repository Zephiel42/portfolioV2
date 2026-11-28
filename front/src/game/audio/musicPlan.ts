// The voyage's generative ambient music, as data (pure, no Web Audio; VoyageAudio plays it).
//
// Each sector has a pentatonic scale and two chords voiced only with notes of that scale, so the
// slow pad chords, the random bell notes and the crystal chimes can never clash. Every table is
// built once at module load: the lookups below allocate nothing.

const SECTORS = 6;

/** Seconds between two pad chords (each swells in over ~2.6 s and fades out over ~3 s). */
export const CHORD_TIME = 8;
/** Random gap between two bell notes (s). */
export const BELL_GAP_MIN = 1.4;
export const BELL_GAP_MAX = 3.2;

const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

interface SectorMusic {
    /** Root (MIDI) and pentatonic degrees (semitones above the root). */
    root: number;
    degrees: readonly number[];
    /** Two chords (MIDI), alternating. */
    chords: readonly (readonly number[])[];
}

/** departure, nebula, belt, wreck, comets, arrival. */
const PLAN: readonly SectorMusic[] = [
    // C major pentatonic: open and calm.
    { root: 48, degrees: [0, 2, 4, 7, 9], chords: [[48, 55, 64], [45, 52, 60]] },
    // E major pentatonic: bright and dreamy.
    { root: 52, degrees: [0, 2, 4, 7, 9], chords: [[52, 59, 68], [49, 56, 64]] },
    // D minor pentatonic: heavier.
    { root: 50, degrees: [0, 3, 5, 7, 10], chords: [[50, 57, 65], [48, 55, 62]] },
    // F minor pentatonic: dark, metallic.
    { root: 41, degrees: [0, 3, 5, 7, 10], chords: [[41, 48, 56], [44, 51, 58]] },
    // Bb major pentatonic: icy lift.
    { root: 46, degrees: [0, 2, 4, 7, 9], chords: [[46, 53, 62], [43, 50, 58]] },
    // C major pentatonic again, voiced higher: home.
    { root: 48, degrees: [0, 2, 4, 7, 9], chords: [[48, 55, 64], [43, 50, 57]] },
];

/** Scale notes over two octaves from root + `octaves` octaves (Hz). */
function scaleHz(m: SectorMusic, octaves: number): number[] {
    const out: number[] = [];
    for (let o = 0; o < 2; o++) for (const d of m.degrees) out.push(hz(m.root + 12 * (octaves + o) + d));
    return out;
}

const CHORDS_HZ: readonly (readonly (readonly number[])[])[] = PLAN.map((m) => m.chords.map((c) => c.map(hz)));
/** Octaves above the root where the bells start: the lowest one at or above D4 (MIDI 62). */
const bellOctave = (m: SectorMusic): number => Math.ceil((62 - m.root) / 12);
/** Bells ring over two octaves from about D4; chimes an octave higher, climbing with the streak. */
const BELLS_HZ: readonly (readonly number[])[] = PLAN.map((m) => scaleHz(m, bellOctave(m)));
const CHIMES_HZ: readonly (readonly number[])[] = PLAN.map((m) => scaleHz(m, bellOctave(m) + 1));

/** Clamp a sector number to 0..5. */
export function sectorIndex(i: number): number {
    return i < 0 || !Number.isFinite(i) ? 0 : i >= SECTORS ? SECTORS - 1 : Math.floor(i);
}

/** The n-th pad chord of a sector (frequencies, Hz). Do not mutate. */
export function chordFor(sector: number, n: number): readonly number[] {
    const c = CHORDS_HZ[sectorIndex(sector)];
    return c[Math.abs(Math.floor(n)) % c.length];
}

/** A bell note of the sector's scale for a random number r in [0, 1). */
export function bellFreq(sector: number, r: number): number {
    const b = BELLS_HZ[sectorIndex(sector)];
    const i = Math.floor((r < 0 ? 0 : r >= 1 ? 0.999999 : r) * b.length);
    return b[i];
}

/** The crystal chime for a streak of `streak` crystals in a row: climbs the scale, then stays on top. */
export function chimeFreq(sector: number, streak: number): number {
    const c = CHIMES_HZ[sectorIndex(sector)];
    return c[Math.min(c.length - 1, Math.max(0, Math.floor(streak)))];
}

/** Tests: the plan's raw data. */
export const _PLAN = PLAN;
