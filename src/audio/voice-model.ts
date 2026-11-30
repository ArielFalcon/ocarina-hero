/**
 * The ocarina voice, measured on Switch 2 captures (out/references/2026-11-11).
 *
 * The console's ocarina is close to a pure tone: weak harmonics that depend on
 * the register, a narrow "halo" of breath riding on the fundamental, almost no
 * broadband hiss, a small upward settle at the onset, a sag in pitch as the air
 * stops, slow wander in pitch and pressure, and a short soft room.
 *
 * Everything here is pure so Web Audio (engine.ts), the offline measurement
 * (scripts/measure.ts) and the tests share one definition.
 */
import type { ScheduledNote } from '../core/schedule';

export const VOICE = {
  /** Raised-sine rise of a breath, seconds. */
  attack: 0.04,
  /** Exponential fade after the air stops, seconds to about -40 dB. */
  release: 0.06,
  /** Notes closer than this share one breath: the voice changes note without restarting. */
  legatoGap: 0.03,
  /** Linear pitch move between notes of one breath (a finger change), seconds. */
  glide: 0.022,
  /** Onset settle: starts this many cents flat and relaxes with `scoopTau`. */
  scoopCents: -20,
  scoopTau: 0.12,
  /** Pitch sag as the air stops, cents, reached over the release. */
  releaseFallCents: -14,
  /** Pitch wander, cents (standard deviation), doubled on the lowest notes. */
  wanderCents: 1.8,
  /** Breath pressure wander as a fraction of the amplitude. */
  pressureDepth: 0.035,
  /** Breath halo on the fundamental and on the second harmonic, dB re the fundamental. */
  haloDb: -32,
  halo2Db: -50,
  /** The air is a little stronger right at the onset: +80 % decaying with this time constant. */
  airOnsetBoost: 0.8,
  airOnsetTau: 0.08,
  /** Faint high air, dB re the fundamental, band-limited. */
  hissDb: -63,
  hissBand: [3000, 11000] as const,
  /** Bandwidth of the halo noise, Hz. */
  haloBandwidth: 70,
  /** Room: decay seconds, pre-delay seconds, tone of the early reflections in Hz, wet and dry gains. */
  roomSeconds: 0.9,
  roomPredelay: 0.012,
  roomToneHz: 4500,
  roomWet: 0.063,
  roomDry: 0.955,
  /** Articulation inside a breath: dip depth and width for a repeated pitch and for a new pitch. */
  repeatDip: { depth: 0.45, width: 0.07 },
  changeDip: { depth: 0.1, width: 0.05 },
  /** Output gain of a sustained fundamental. */
  master: 0.45,
} as const;

/** Harmonic levels (dB re the fundamental) measured per note of the capture, H2 to H5. */
const TABLE_HZ = [595.3, 700.0, 895.5, 1002.3, 1189.1] as const;
const TABLE_DB: Readonly<Record<2 | 3 | 4 | 5, readonly number[]>> = {
  2: [-39, -58, -52, -53, -51],
  3: [-41, -44, -44, -48, -64],
  4: [-49, -69, -71, -78, -73],
  5: [-72, -64, -55, -57, -75],
};
export const HARMONICS = [2, 3, 4, 5] as const;

/** Linear gains of H2..H5 for a fundamental, interpolated on a log-frequency axis and clamped to the measured range. */
export function harmonicGains(hz: number): number[] {
  const x = Math.log2(hz);
  const xs = TABLE_HZ.map(Math.log2);
  return HARMONICS.map(k => 10 ** (interpolate(x, xs, TABLE_DB[k]) / 20));
}

function interpolate(x: number, xs: readonly number[], ys: readonly number[]): number {
  if (x <= xs[0]!) return ys[0]!;
  for (let i = 1; i < xs.length; i += 1) {
    if (x <= xs[i]!) {
      const t = (x - xs[i - 1]!) / (xs[i]! - xs[i - 1]!);
      return ys[i - 1]! + t * (ys[i]! - ys[i - 1]!);
    }
  }
  return ys[ys.length - 1]!;
}

/** Wander scale: low notes move more, as measured (595 Hz about twice 1189 Hz). */
export function wanderScale(hz: number): number {
  return 1 + Math.min(1, Math.max(0, (1100 - hz) / 500));
}

/** Groups a schedule into breaths: a note joins the previous breath when it starts within `legatoGap` of its end. */
export function breathChains<T extends Pick<ScheduledNote, 'startTime' | 'duration'>>(schedule: readonly T[]): T[][] {
  const chains: T[][] = [];
  for (const note of schedule) {
    const chain = chains[chains.length - 1];
    const last = chain?.[chain.length - 1];
    if (chain && last && note.startTime - (last.startTime + last.duration) < VOICE.legatoGap) chain.push(note);
    else chains.push([note]);
  }
  return chains;
}

/** Envelope rate for articulation curves, points per second. */
export const CURVE_RATE = 1000;

/**
 * Gain curve of one breath from its first onset to the end of its last note:
 * raised-sine attack, flat sustain, and a soft dip at each note change
 * (deeper when the pitch repeats, so repeated notes stay distinct without a click).
 * `frequencies` are the notes' fundamentals, used only to tell repeats from changes.
 */
export function breathCurve(
  notes: readonly Pick<ScheduledNote, 'startTime' | 'duration'>[],
  frequencies: readonly number[],
): Float32Array {
  const first = notes[0];
  const last = notes[notes.length - 1];
  if (!first || !last) return new Float32Array(0);
  const span = Math.max(last.startTime + last.duration - first.startTime, 0.05);
  const points = Math.max(2, Math.ceil(span * CURVE_RATE) + 1);
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i += 1) {
    const t = (i / (points - 1)) * span;
    const rise = Math.sin(Math.min(1, t / VOICE.attack) * (Math.PI / 2)) ** 2;
    let gain = rise;
    for (let n = 1; n < notes.length; n += 1) {
      const at = notes[n]!.startTime - first.startTime;
      const repeat = Math.abs((frequencies[n] ?? 0) - (frequencies[n - 1] ?? 0)) < 1;
      const { depth, width } = repeat ? VOICE.repeatDip : VOICE.changeDip;
      const x = ((t - at) / width) * 2.2;
      gain *= 1 - depth * Math.exp(-0.5 * x * x);
    }
    curve[i] = gain;
  }
  return curve;
}

/* ------------------------------------------------------------------ buffers
 * Generated from a fixed seed: every render (the site, the offline promo
 * captures) gets the same breath, so takes are reproducible.
 */

/** Mulberry32: small deterministic PRNG. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(next: () => number): number {
  const u = Math.max(next(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
}

function normalise(data: Float32Array): Float32Array {
  let sum = 0;
  for (const v of data) sum += v * v;
  const scale = 1 / Math.sqrt(sum / data.length || 1);
  for (let i = 0; i < data.length; i += 1) data[i] = data[i]! * scale;
  return data;
}

/** Second-order Butterworth section (RBJ), applied in place. */
function biquad(data: Float32Array, sampleRate: number, type: 'lowpass' | 'highpass', hz: number): void {
  const w = (2 * Math.PI * hz) / sampleRate;
  const alpha = Math.sin(w) / Math.SQRT2;
  const cos = Math.cos(w);
  const b0 = type === 'lowpass' ? (1 - cos) / 2 : (1 + cos) / 2;
  const b1 = type === 'lowpass' ? 1 - cos : -(1 + cos);
  const a0 = 1 + alpha;
  const [nb0, nb1, nb2, na1, na2] = [b0 / a0, b1 / a0, b0 / a0, (-2 * cos) / a0, (1 - alpha) / a0];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i += 1) {
    const x = data[i]!;
    const y = nb0 * x + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    data[i] = y;
  }
}

function whiteNoise(length: number, seed: number): Float32Array {
  const next = random(seed);
  const data = new Float32Array(length);
  for (let i = 0; i < data.length; i += 1) data[i] = gaussian(next);
  return data;
}

/** Narrow breath noise (below `haloBandwidth`), unit RMS: multiplied onto the fundamental it becomes the halo. */
export function haloNoise(length: number, sampleRate: number, seed = 11): Float32Array {
  const data = whiteNoise(length, seed);
  biquad(data, sampleRate, 'lowpass', VOICE.haloBandwidth);
  biquad(data, sampleRate, 'lowpass', VOICE.haloBandwidth);
  return normalise(data);
}

/** Faint high air, band-limited to `hissBand`, unit RMS. */
export function hissNoise(length: number, sampleRate: number, seed = 23): Float32Array {
  const data = whiteNoise(length, seed);
  const [low, high] = VOICE.hissBand;
  biquad(data, sampleRate, 'highpass', low);
  biquad(data, sampleRate, 'lowpass', high);
  return normalise(data);
}

/** Smooth random wander, unit RMS: a slow component (~2 Hz) plus a faint fast one at `fastHz`. */
export function wander(length: number, sampleRate: number, fastHz: number, fastShare: number, seed: number): Float32Array {
  const next = random(seed);
  const layer = (rateHz: number): Float32Array => {
    const step = Math.max(1, Math.round(sampleRate / rateHz));
    const knots = Array.from({ length: Math.ceil(length / step) + 2 }, () => gaussian(next));
    const out = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      const k = Math.floor(i / step);
      const t = (i % step) / step;
      const s = t * t * (3 - 2 * t);
      out[i] = knots[k]! + (knots[k + 1]! - knots[k]!) * s;
    }
    return normalise(out);
  };
  const slow = layer(2);
  const fast = layer(fastHz);
  const data = new Float32Array(length);
  for (let i = 0; i < length; i += 1) data[i] = (1 - fastShare) * slow[i]! + fastShare * fast[i]!;
  return normalise(data);
}

/** Stereo room impulse: decaying noise that darkens as it decays, unit energy per channel on average. */
export function roomImpulse(sampleRate: number, seed = 31): [Float32Array, Float32Array] {
  const length = Math.round((VOICE.roomSeconds + VOICE.roomPredelay) * sampleRate);
  const pre = Math.round(VOICE.roomPredelay * sampleRate);
  const channels = [0, 1].map(channel => {
    const early = whiteNoise(length - pre, seed + channel);
    const late = early.slice();
    biquad(early, sampleRate, 'lowpass', VOICE.roomToneHz);
    biquad(late, sampleRate, 'lowpass', VOICE.roomToneHz * 0.45);
    const out = new Float32Array(length);
    for (let i = 0; i < early.length; i += 1) {
      const t = i / sampleRate;
      const decay = Math.exp((-6.9 * t) / VOICE.roomSeconds);
      const blend = Math.exp(-t * 3);
      out[pre + i] = decay * (early[i]! * blend + late[i]! * (1 - blend));
    }
    return out;
  }) as [Float32Array, Float32Array];
  let energy = 0;
  for (const channel of channels) for (const v of channel) energy += v * v;
  const scale = 1 / Math.sqrt(energy / 2);
  for (const channel of channels) for (let i = 0; i < channel.length; i += 1) channel[i] = channel[i]! * scale;
  return channels;
}
