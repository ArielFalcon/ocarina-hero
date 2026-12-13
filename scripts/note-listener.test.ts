import assert from 'node:assert/strict';
import test from 'node:test';
import { NoteListener, type HeardNote } from '../src/core/note-listener';

const RATE = 48000;

/** A piecewise tone: each segment holds or glides between frequencies; 0 Hz is silence. Harmonics keep it ocarina-like. */
function render(segments: readonly { seconds: number; hz: number; toHz?: number }[]): Float32Array {
  const total = segments.reduce((sum, segment) => sum + segment.seconds, 0);
  const samples = new Float32Array(Math.round(total * RATE));
  let index = 0;
  let phase = 0;
  for (const segment of segments) {
    const length = Math.round(segment.seconds * RATE);
    const ramp = Math.round(0.005 * RATE);
    for (let i = 0; i < length; i += 1, index += 1) {
      if (segment.hz === 0) continue;
      const hz = segment.hz * ((segment.toHz ?? segment.hz) / segment.hz) ** (i / length);
      phase += (2 * Math.PI * hz) / RATE;
      const envelope = Math.min(1, i / ramp, (length - i) / ramp);
      samples[index] = 0.3 * envelope * (Math.sin(phase) + 0.4 * Math.sin(2 * phase) + 0.15 * Math.sin(3 * phase));
    }
  }
  return samples;
}

function hear(samples: Float32Array, chunk = 512): HeardNote[] {
  const listener = new NoteListener(RATE);
  const heard: HeardNote[] = [];
  for (let start = 0; start < samples.length; start += chunk) heard.push(...listener.push(samples.subarray(start, start + chunk)));
  return heard;
}

const cents = (hz: number, reference: number) => 1200 * Math.log2(hz / reference);

test('a held note is heard once, at its pitch, soon after it starts', () => {
  const heard = hear(render([{ seconds: 0.2, hz: 0 }, { seconds: 0.6, hz: 894 }, { seconds: 0.2, hz: 0 }]));
  assert.equal(heard.length, 1);
  assert.ok(Math.abs(cents(heard[0]!.hz, 894)) < 10, `pitch ${heard[0]!.hz}`);
  assert.ok(heard[0]!.timeSeconds >= 0.19 && heard[0]!.timeSeconds <= 0.28, `onset ${heard[0]!.timeSeconds}`);
});

test('a repeated note is heard twice when the player re-attacks it after a short break', () => {
  const heard = hear(render([{ seconds: 0.3, hz: 1001 }, { seconds: 0.04, hz: 0 }, { seconds: 0.3, hz: 1001 }, { seconds: 0.1, hz: 0 }]));
  assert.equal(heard.length, 2);
  assert.ok(heard.every(note => Math.abs(cents(note.hz, 1001)) < 10));
  assert.ok(heard[1]!.timeSeconds > 0.33, 'the second attack is the re-attack, not a split of the first hold');
});

test('a held note bent to another pitch is heard as the next note, without stopping', () => {
  const heard = hear(render([{ seconds: 0.4, hz: 894 }, { seconds: 0.4, hz: 1003 }, { seconds: 0.1, hz: 0 }]));
  assert.equal(heard.length, 2);
  assert.ok(Math.abs(cents(heard[1]!.hz, 1003)) < 10);
});

test('a slide between two notes is heard as those two notes, never as the pitches it passes through', () => {
  const heard = hear(render([{ seconds: 0.4, hz: 595 }, { seconds: 0.12, hz: 595, toHz: 668 }, { seconds: 0.4, hz: 668 }, { seconds: 0.1, hz: 0 }]));
  assert.equal(heard.length, 2, JSON.stringify(heard));
  assert.ok(Math.abs(cents(heard[0]!.hz, 595)) < 10 && Math.abs(cents(heard[1]!.hz, 668)) < 10);
});

test('a hold that drifts by less than a quarter tone stays one note', () => {
  const heard = hear(render([{ seconds: 0.7, hz: 796, toHz: 796 * 2 ** (40 / 1200) }, { seconds: 0.1, hz: 0 }]));
  assert.equal(heard.length, 1);
});

test('the room echo left after a note is released is not heard as another note', () => {
  // The echo is the same pitch at 6% of the note's level, as measured in the Switch 2 gameplay takes.
  const samples = render([{ seconds: 0.5, hz: 894 }, { seconds: 0.08, hz: 0 }, { seconds: 0.4, hz: 894 }, { seconds: 0.2, hz: 0 }]);
  const heard = hear(samples.map((value, index) => index > 0.58 * RATE ? value * 0.06 : value));
  assert.equal(heard.length, 1, JSON.stringify(heard));
});

test('a held note that loses its pitch for a moment, at full level, stays one note', () => {
  const samples = render([{ seconds: 0.4, hz: 1190 }, { seconds: 0.1, hz: 0 }]);
  let seed = 3;
  // 30 ms of loud noise over the hold, as heavy room noise can hide the pitch of a few frames.
  for (let index = Math.round(0.2 * RATE); index < Math.round(0.23 * RATE); index += 1) {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    samples[index] = 0.4 * (seed / 2 ** 30 - 1);
  }
  assert.equal(hear(samples).length, 1);
});

test('room noise alone is never heard as a note', () => {
  let seed = 7;
  const noise = Float32Array.from({ length: RATE }, () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return 0.05 * (seed / 2 ** 30 - 1);
  });
  assert.deepEqual(hear(noise), []);
});

test('what is heard does not depend on how the microphone splits the stream', () => {
  const samples = render([{ seconds: 0.3, hz: 595 }, { seconds: 0.05, hz: 0 }, { seconds: 0.3, hz: 1190 }, { seconds: 0.3, hz: 1001 }, { seconds: 0.1, hz: 0 }]);
  assert.deepEqual(hear(samples, 128), hear(samples, 4096));
});
