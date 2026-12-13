/**
 * Measures the live note listener against gameplay recordings of the Switch 2 remake, clean and degraded the way a
 * microphone in a room would capture a TV: background noise, room reverberation, a small speaker's band and a low level.
 *
 * Usage: npx tsx scripts/listen-eval.ts
 * Reads the 2026-11-12 gameplay takes from out/references/2026-11-12 (restore them from the media library first).
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { ensureExternalMedia } from './media-directory';
import { NoteListener } from '../src/core/note-listener';
import { PITCHES, SWITCH2_TUNING, frequencyOf } from '../src/core/pitches';

const RATE = 48000;
const folder = 'out/references/2026-11-12';
const nineStates = (step: number) => [0, step, 0, step, 0, -step, 0, -step, 0];
const TAKES: { file: string; expected: string[] | null }[] = [
  { file: '01-base.wav', expected: ['Y', 'X', 'A', 'L', 'R'].map(button => `${button}0`) },
  { file: '02-joystick-label1.wav', expected: ['Y', 'X', 'A', 'L', 'R'].flatMap(button => nineStates(2).map(bend => `${button}${bend}`)) },
  { file: '03-direct-label2.wav', expected: ['Y', 'X', 'A', 'L', 'R'].flatMap(button => nineStates(1).map(bend => `${button}${bend}`)) },
  { file: '04-lullaby.wav', expected: null },
];

/** Every playable state, labelled by button and bend, at the console's measured pitch. */
const STATES = PITCHES.flatMap(pitch => [-2, -1, 0, 1, 2].map(bend => ({ label: `${pitch.button}${bend}`, hz: frequencyOf(pitch.id, bend, SWITCH2_TUNING) })));
function label(hz: number): { label: string; cents: number } {
  const best = STATES.map(state => ({ label: state.label, cents: 1200 * Math.log2(hz / state.hz) }))
    .sort((a, b) => Math.abs(a.cents) - Math.abs(b.cents))[0]!;
  return best;
}

function load(path: string): Float32Array {
  const raw = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', path, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

let seed = 1;
const noise = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 30 - 1; };
const rms = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

/** Room: Schroeder reverberator (four combs, two allpasses), about 0.4 s decay, mixed under the direct sound. */
function reverb(input: Float32Array): Float32Array {
  const combs = [1557, 1617, 1491, 1422].map(delay => ({ delay, buffer: new Float32Array(delay), index: 0 }));
  const allpasses = [225, 556].map(delay => ({ delay, buffer: new Float32Array(delay), index: 0 }));
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    let wet = 0;
    for (const comb of combs) {
      const delayed = comb.buffer[comb.index]!;
      comb.buffer[comb.index] = input[i]! + 0.77 * delayed;
      comb.index = (comb.index + 1) % comb.delay;
      wet += delayed;
    }
    wet /= combs.length;
    for (const allpass of allpasses) {
      const delayed = allpass.buffer[allpass.index]!;
      allpass.buffer[allpass.index] = wet + 0.5 * delayed;
      allpass.index = (allpass.index + 1) % allpass.delay;
      wet = delayed - 0.5 * wet;
    }
    output[i] = input[i]! + 0.6 * wet;
  }
  return output;
}

/** Small speaker and phone microphone: first-order high-pass near 300 Hz and low-pass near 4 kHz. */
function band(input: Float32Array): Float32Array {
  const output = new Float32Array(input.length);
  const high = Math.exp(-2 * Math.PI * 300 / RATE);
  const low = 1 - Math.exp(-2 * Math.PI * 4000 / RATE);
  let previousIn = 0, previousHigh = 0, lowState = 0;
  for (let i = 0; i < input.length; i += 1) {
    const highPassed = high * (previousHigh + input[i]! - previousIn);
    previousIn = input[i]!;
    previousHigh = highPassed;
    lowState += low * (highPassed - lowState);
    output[i] = lowState;
  }
  return output;
}

function withNoise(input: Float32Array, snrDb: number): Float32Array {
  const level = rms(input) / 10 ** (snrDb / 20);
  return input.map(value => value + level * Math.sqrt(3) * noise());
}

const CONDITIONS: { name: string; apply: (samples: Float32Array) => Float32Array }[] = [
  { name: 'clean', apply: samples => samples },
  { name: 'room (reverb)', apply: reverb },
  { name: 'TV + phone band, -20 dB', apply: samples => band(samples).map(value => value * 0.1) },
  { name: 'noise SNR 20 dB', apply: samples => withNoise(samples, 20) },
  { name: 'noise SNR 10 dB', apply: samples => withNoise(samples, 10) },
  { name: 'all: band, reverb, SNR 15 dB', apply: samples => withNoise(reverb(band(samples)), 15) },
];

/** A heard note matches an expected one when it sounds within a quarter tone of it, whichever gesture produced it. */
const MATCH_CENTS = 50;
const same = (heardHz: number, expectedLabel: string) =>
  Math.abs(1200 * Math.log2(heardHz / STATES.find(state => state.label === expectedLabel)!.hz)) <= MATCH_CENTS;

/** Edit distance with the counts of each kind of error. */
function align(heard: number[], expected: string[]): { substitutions: number; insertions: number; deletions: number } {
  const rows = heard.length + 1, columns = expected.length + 1;
  const cost = Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i += 1) for (let j = 1; j < columns; j += 1) {
    cost[i]![j] = Math.min(cost[i - 1]![j]! + 1, cost[i]![j - 1]! + 1, cost[i - 1]![j - 1]! + (same(heard[i - 1]!, expected[j - 1]!) ? 0 : 1));
  }
  let i = heard.length, j = expected.length;
  const counts = { substitutions: 0, insertions: 0, deletions: 0 };
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && cost[i]![j] === cost[i - 1]![j - 1]! + (same(heard[i - 1]!, expected[j - 1]!) ? 0 : 1)) {
      if (!same(heard[i - 1]!, expected[j - 1]!)) counts.substitutions += 1;
      i -= 1; j -= 1;
    } else if (i > 0 && cost[i]![j] === cost[i - 1]![j]! + 1) { counts.insertions += 1; i -= 1; }
    else { counts.deletions += 1; j -= 1; }
  }
  return counts;
}

ensureExternalMedia();
for (const take of TAKES) {
  const path = `${folder}/${take.file}`;
  if (!existsSync(path)) { console.log(`missing ${path}`); continue; }
  const source = load(path);
  console.log(`\n## ${take.file}${take.expected ? ` (${take.expected.length} expected notes)` : ''}`);
  for (const condition of CONDITIONS) {
    seed = 1;
    const samples = condition.apply(source);
    const listener = new NoteListener(RATE);
    const started = performance.now();
    const heard = [];
    for (let start = 0; start < samples.length; start += 1024) heard.push(...listener.push(samples.subarray(start, start + 1024)));
    const cpuShare = (performance.now() - started) / 1000 / (samples.length / RATE);
    const labels = heard.map(note => label(note.hz));
    const worst = Math.max(0, ...labels.map(item => Math.abs(item.cents)));
    if (take.expected) {
      const errors = align(heard.map(note => note.hz), take.expected);
      const correct = take.expected.length - errors.substitutions - errors.deletions;
      console.log(`${condition.name.padEnd(30)} heard ${String(heard.length).padStart(3)} | correct ${correct}/${take.expected.length} | wrong ${errors.substitutions} missed ${errors.deletions} extra ${errors.insertions} | worst ${worst.toFixed(0)} c | cpu ${(cpuShare * 100).toFixed(1)}%`);
    } else {
      console.log(`${condition.name.padEnd(30)} heard ${heard.length}: ${labels.map(item => item.label).join(' ')} | worst ${worst.toFixed(0)} c`);
    }
  }
}
