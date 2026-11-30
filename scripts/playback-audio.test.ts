import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OcarinaEngine } from '../src/audio/engine';
import { VOICE, breathChains, breathCurve, CURVE_RATE, harmonicGains, haloNoise } from '../src/audio/voice-model';
import { frequencyOf, pitchById } from '../src/core/pitches';

type Event = [string, number | Float32Array, number, number?];
class Param {
  value = 0;
  events: Event[] = [];
  setValueAtTime(value: number, time: number) { this.events.push(['set', value, time]); }
  linearRampToValueAtTime(value: number, time: number) { this.events.push(['linear', value, time]); }
  exponentialRampToValueAtTime(value: number, time: number) { this.events.push(['exponential', value, time]); }
  setTargetAtTime(value: number, time: number, tau: number) { this.events.push(['target', value, time, tau]); }
  setValueCurveAtTime(curve: Float32Array, time: number, duration: number) { this.events.push(['curve', curve, time, duration]); }
  cancelScheduledValues() {}
}
class Node {
  gain = new Param(); frequency = new Param(); detune = new Param();
  type = ''; buffer: unknown; loop = false; normalize = true; stops: number[] = [];
  constructor(readonly kind: string) {}
  connect<T>(target: T) { return target; }
  disconnect() {}
  start() {} stop(time: number) { this.stops.push(time); } addEventListener() {}
}
class Context {
  static last: Context;
  currentTime = 0; sampleRate = 8000; state = 'running'; destination = new Node('destination');
  nodes: Node[] = [];
  constructor() { Context.last = this; }
  make(kind: string) { const node = new Node(kind); this.nodes.push(node); return node; }
  createGain() { return this.make('gain'); } createOscillator() { return this.make('oscillator'); }
  createConvolver() { return this.make('convolver'); } createBufferSource() { return this.make('buffer'); }
  createBuffer(channels: number, length: number, _rate?: number) { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { getChannelData: (i: number) => data[i]! }; }
  resume() {}
}

async function withFakeAudio(run: (ctx: () => Context) => Promise<void> | void): Promise<void> {
  const audio = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
  const win = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: Context });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { setInterval: () => 1, clearInterval() {} } });
  try {
    await run(() => Context.last);
  } finally {
    if (audio) Object.defineProperty(globalThis, 'AudioContext', audio); else Reflect.deleteProperty(globalThis, 'AudioContext');
    if (win) Object.defineProperty(globalThis, 'window', win); else Reflect.deleteProperty(globalThis, 'window');
  }
}

const oscillators = (ctx: Context) => ctx.nodes.filter(node => node.kind === 'oscillator');

test('legato notes share one breath and glide linearly to the exact next pitch', () => withFakeAudio(async ctx => {
  await new OcarinaEngine().play({ title: '', tempoBpm: 120, notes: [
    { pitch: 'D5', startBeat: 0, durationBeats: 1 },
    { pitch: 'A4', bend: -1, startBeat: 1, durationBeats: 1 },
  ] });
  const partials = oscillators(ctx());
  assert.equal(partials.length, 5, 'one breath of five partials, not a voice per note');
  const [d5, a4] = [frequencyOf('D5', 0), frequencyOf('A4', -1)];
  assert.deepEqual(partials[0]!.frequency.events, [
    ['set', d5, 0.01],
    ['set', d5, 0.51],
    ['linear', a4, 0.51 + VOICE.glide],
  ]);
  assert.equal((partials[2]!.frequency.events.at(-1)![1] as number), a4 * 3, 'partials follow the fundamental');
}));

test('notes separated by a rest take separate breaths, each released after its own end', () => withFakeAudio(async ctx => {
  await new OcarinaEngine().play({ title: '', tempoBpm: 120, notes: [
    { pitch: 'D5', startBeat: 0, durationBeats: 0.5 },
    { pitch: 'D5', startBeat: 1, durationBeats: 0.5 },
  ] });
  const partials = oscillators(ctx());
  assert.equal(partials.length, 10);
  assert.deepEqual(partials.map(partial => partial.stops[0]), [
    ...Array(5).fill(0.26 + VOICE.release * 3),
    ...Array(5).fill(0.76 + VOICE.release * 3),
  ]);
  const shapes = ctx().nodes.flatMap(node => node.gain.events.filter(event => event[0] === 'curve'));
  assert.deepEqual(shapes.map(event => [event[2], event[3]]), [[0.01, 0.25], [0.51, 0.25]]);
}));

test('no other automation shares a param with a breath curve, which browsers reject as an overlap', () => withFakeAudio(async ctx => {
  const engine = new OcarinaEngine();
  await engine.play({ title: '', tempoBpm: 137, notes: [
    { pitch: 'D5', startBeat: 0, durationBeats: 0.37 },
    { pitch: 'A4', startBeat: 0.37, durationBeats: 1.13 },
    { pitch: 'B4', startBeat: 2.01, durationBeats: 0.5 },
  ] });
  engine.noteOn(pitchById('F4'));
  engine.stopAll();
  const curved = ctx().nodes.filter(node => node.gain.events.some(event => event[0] === 'curve'));
  assert.equal(curved.length, 3, 'two scheduled breaths and one live breath');
  for (const node of curved) assert.deepEqual(node.gain.events.map(event => event[0]), ['curve']);
}));

test('a breath released into a short rest fades within that rest', () => withFakeAudio(async ctx => {
  // 120 bpm: the rest between the notes is 0.04 s, shorter than the full release.
  await new OcarinaEngine().play({ title: '', tempoBpm: 120, notes: [
    { pitch: 'D5', startBeat: 0, durationBeats: 0.5 },
    { pitch: 'A4', startBeat: 0.58, durationBeats: 0.5 },
  ] });
  const fades = ctx().nodes.flatMap(node => node.gain.events.filter(event => event[0] === 'target' && event[1] === 0));
  assert.ok(Math.abs(fades[0]![3]! - 0.04 / 4.6) < 1e-9, `first breath fades over its 40 ms rest, tau ${fades[0]![3]}`);
  assert.ok(Math.abs(fades[1]![3]! - VOICE.release / 4.6) < 1e-9, 'the last breath keeps the full release');
}));

test('a live voice changes note without a new breath and lets the air out on release', () => withFakeAudio(() => {
  const engine = new OcarinaEngine();
  engine.noteOn(pitchById('B4'));
  engine.noteOn(pitchById('D5'));
  const partials = oscillators(Context.last);
  assert.equal(partials.length, 5);
  assert.deepEqual(partials[0]!.frequency.events.at(-1), ['linear', frequencyOf('D5', 0), VOICE.glide]);
  engine.noteOff();
  assert.ok(partials.every(partial => partial.stops.length === 1));
  const gate = Context.last.nodes.find(node => node.gain.events.some(event => event[0] === 'target' && event[1] === 0 && event[2] === 0));
  assert.ok(gate, 'the gate fades to silence at the release');
}));

test('breaths join only within the legato gap', () => {
  const at = (gap: number) => breathChains([{ startTime: 0, duration: 0.5 }, { startTime: 0.5 + gap, duration: 0.5 }]).length;
  assert.equal(at(VOICE.legatoGap - 0.001), 1);
  assert.equal(at(VOICE.legatoGap + 0.001), 2);
});

test('the breath curve rises from silence without steps and dips deeper on a repeated pitch', () => {
  const notes = [{ startTime: 0, duration: 0.3 }, { startTime: 0.3, duration: 0.3 }];
  const repeat = breathCurve(notes, [600, 600]);
  const change = breathCurve(notes, [600, 700]);
  assert.equal(repeat[0], 0);
  assert.ok(Math.abs(repeat[Math.round(0.1 * CURVE_RATE)]! - 1) < 1e-6, 'full level once the attack is over');
  const at = Math.round(0.3 * CURVE_RATE);
  assert.ok(repeat[at]! < 0.6 && change[at]! > 0.85, `repeat ${repeat[at]}, change ${change[at]}`);
  let step = 0;
  for (let i = 1; i < repeat.length; i += 1) step = Math.max(step, Math.abs(repeat[i]! - repeat[i - 1]!));
  assert.ok(step < 0.05, `largest 1 ms step ${step}: a jump this size is an audible click`);
});

test('harmonics follow the register: fuller on low notes, clamped outside the measured range', () => {
  const db = (hz: number) => harmonicGains(hz).map(gain => 20 * Math.log10(gain));
  assert.ok(db(595.3)[0]! > db(1189.1)[0]! + 10);
  assert.deepEqual(db(400), db(595.3));
  assert.deepEqual(db(2000), db(1189.1));
  const mid = db(Math.sqrt(595.3 * 700))[0]!;
  assert.ok(Math.abs(mid - (-39 + -58) / 2) < 1e-9, 'interpolated on a log-frequency axis');
});

test('breath noise is narrow-band and reproducible, not white noise', () => {
  const rate = 48000;
  const a = haloNoise(rate, rate);
  assert.deepEqual(a, haloNoise(rate, rate));
  let power = 0; let slope = 0;
  for (let i = 1; i < a.length; i += 1) { power += a[i]! ** 2; slope += (a[i]! - a[i - 1]!) ** 2; }
  // White noise gives a ratio near 2; noise below ~70 Hz at 48 kHz gives about (2 pi 70 / 48000)^2.
  assert.ok(slope / power < 1e-3, `high-frequency share ${slope / power}`);
  assert.ok(Math.abs(power / a.length - 1) < 0.01, 'unit RMS so the halo level is the configured one');
});
