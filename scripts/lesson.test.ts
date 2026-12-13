import assert from 'node:assert/strict';
import test from 'node:test';
import type { Note } from '../src/core/ir';
import { SWITCH2_TUNING, THREEDS_TUNING, frequencyOf } from '../src/core/pitches';
import { advancePractice, advancePracticeByEar, comboTier, createPassages, FreePlayTake, noteThreadTiming, passageArrangement, playbackSelection, resetPassage, nearestNote, scoreCombo, SHEET_GUTTER_PX, SHEET_SLOT_PX, sheetLayout, staffCapacity, staffHasModifiers, staffTransition } from '../src/ui/lesson';

test('desktop staff capacity grows only when a complete slot fits; phones keep five notes', () => {
  assert.equal(staffCapacity(927, true), 11);
  assert.equal(staffCapacity(928, true), 12);
  assert.equal(staffCapacity(0, true), 5);
  assert.equal(staffCapacity(1400, false), 5);
  const sequence: Note[] = Array.from({ length: 14 }, (_, startBeat) => ({ pitch: 'D4', startBeat, durationBeats: 1 }));
  assert.deepEqual(createPassages(sequence, 120, [0, 13], staffCapacity(928, true)), [Array.from({ length: 12 }, (_, i) => i), [12], [13]]);
});

test('the staff makes room for bend marks when its arrangement bends, and always in free play, where a bend can come at any time', () => {
  const plain: Note[] = [{ pitch: 'D4', startBeat: 0, durationBeats: 1 }, { pitch: 'F4', startBeat: 1, durationBeats: 1 }];
  assert.equal(staffHasModifiers(plain), false);
  assert.equal(staffHasModifiers([...plain, { pitch: 'E4', startBeat: 2, durationBeats: 1, bend: -1 }]), true);
  assert.equal(staffHasModifiers(null), true, 'free play');
});

const notes: Note[] = [0, 1, 2, 3, 4, 5, 9, 10].map((startBeat, index) => ({
  pitch: index === 2 ? 'F4' : 'D4', startBeat, durationBeats: 1,
}));

test('wide windows combine adjacent groups without changing note order or exceeding capacity', () => {
  const sequence: Note[] = Array.from({ length: 14 }, (_, startBeat) => ({ pitch: 'D4', startBeat, durationBeats: 1 }));
  assert.deepEqual(createPassages(sequence, 120, [0, 3, 6, 9], 10, true), [[0, 1, 2, 3, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13]]);
  assert.deepEqual(createPassages(notes, 120, undefined, 8, true), [[0, 1, 2, 3, 4, 5, 6, 7]]);
});

test('playback continues across display passages unless repeat is explicitly enabled', () => {
  const arrangement = { title: 'Continuous', tempoBpm: 90, notes };
  const continuous = playbackSelection(arrangement, [0, 1, 2], 1, false);
  assert.deepEqual(continuous.indices, [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(continuous.arrangement.notes[5]!.startBeat, 8);
  assert.deepEqual(playbackSelection(arrangement, [3, 4, 5], 4, true).indices, [4, 5]);
  assert.deepEqual(playbackSelection(arrangement, [3, 4, 5], 8, true).indices, [3, 4, 5]);
  assert.equal(playbackSelection(arrangement, [0, 1, 2], 0, false).arrangement, arrangement);
});

test('passages preserve indices and split at explicit boundaries or rests before window limits', () => {
  assert.deepEqual(createPassages(notes, 120, [0, 4], 3), [[0, 1, 2], [3], [4, 5, 6], [7]]);
  assert.deepEqual(createPassages(notes, 120, undefined, 3), [[0, 1, 2], [3, 4, 5], [6, 7]]);
  assert.deepEqual(createPassages(notes, 120, [4], 5), [[0, 1, 2, 3], [4, 5, 6, 7]]);
  assert.deepEqual(createPassages([], 120), []);
  assert.throws(() => createPassages(notes, 120, undefined, 0), RangeError);
  assert.throws(() => createPassages(notes, 120, undefined, 1.5), RangeError);
});

test('practice advances only for the expected button and modifier and stops at the end', () => {
  const sequence: Note[] = [notes[0]!, { ...notes[2]!, bend: -1 }];
  assert.equal(advancePractice(sequence, 0, 'R', 0), 0);
  assert.equal(advancePractice(sequence, 0, 'L', 1), 0);
  assert.equal(advancePractice(sequence, 0, 'L', 0), 1);
  assert.equal(advancePractice(sequence, 1, 'R', 0), 1);
  assert.equal(advancePractice(sequence, 1, 'R', -1), 2);
  assert.equal(advancePractice(sequence, 2, 'R', -1), 2);
});

test('practice by ear advances when the expected note sounds, within a quarter tone, on the chosen console, whatever gesture made it', () => {
  const sequence: Note[] = [{ ...notes[0]!, pitch: 'A4', bend: 2 }];
  const expected = frequencyOf('A4', 2, SWITCH2_TUNING);
  const cents = (value: number) => expected * 2 ** (value / 1200);
  assert.equal(advancePracticeByEar(sequence, 0, cents(45), SWITCH2_TUNING), 1);
  assert.equal(advancePracticeByEar(sequence, 0, cents(-45), SWITCH2_TUNING), 1);
  assert.equal(advancePracticeByEar(sequence, 0, cents(55), SWITCH2_TUNING), 0);
  assert.equal(advancePracticeByEar(sequence, 0, cents(-100), SWITCH2_TUNING), 0, 'a semitone off is another note');
  // Y without a bend sounds the same pitch as A with the stick up: the ear cannot and need not tell them apart.
  assert.equal(advancePracticeByEar(sequence, 0, frequencyOf('B4', 0, SWITCH2_TUNING), SWITCH2_TUNING), 1);
  // The 3DS plays A about 24 cents lower than the Switch 2, so the same sound is judged against the console in use.
  const threeDs = frequencyOf('A4', 0, THREEDS_TUNING) * 2 ** (-30 / 1200);
  assert.equal(advancePracticeByEar([{ ...notes[0]!, pitch: 'A4' }], 0, threeDs, THREEDS_TUNING), 1);
  assert.equal(advancePracticeByEar([{ ...notes[0]!, pitch: 'A4' }], 0, threeDs, SWITCH2_TUNING), 0);
  assert.equal(advancePracticeByEar(sequence, 1, expected, SWITCH2_TUNING), 1, 'nothing is left to hear after the last note');
});

test('passage playback rebases onsets without compressing rests or changing note data', () => {
  const arrangement = {
    title: 'Example', tempoBpm: 90,
    notes: [notes[0]!, { pitch: 'F4' as const, bend: 1, startBeat: 4, durationBeats: 2 },
      { pitch: 'D5' as const, startBeat: 8, durationBeats: 0.5 }],
  };
  assert.deepEqual(passageArrangement(arrangement, [1, 2]), {
    title: 'Example', tempoBpm: 90,
    notes: [{ pitch: 'F4', bend: 1, startBeat: 0, durationBeats: 2 },
      { pitch: 'D5', startBeat: 4, durationBeats: 0.5 }],
  });
  assert.deepEqual(passageArrangement(arrangement, []), { title: 'Example', tempoBpm: 90, notes: [] });
  assert.equal(arrangement.notes[1]!.startBeat, 4);
});

test('staff transitions follow the passage direction and only reflow a growing window', () => {
  const song = {};
  assert.equal(staffTransition(null, { song, indices: [0, 1] }), 'enter');
  assert.equal(staffTransition({ song: {}, indices: [0, 1] }, { song, indices: [0, 1] }), 'enter');
  assert.equal(staffTransition({ song, indices: [0, 1] }, { song, indices: [0, 1, 2] }), 'reflow');
  assert.equal(staffTransition({ song, indices: [0, 1] }, { song, indices: [2, 3] }), 'forward');
  assert.equal(staffTransition({ song, indices: [2, 3] }, { song, indices: [0, 1] }), 'backward');
});

test('combo streak grows on hits, resets on a miss and keeps the best run', () => {
  let combo = { streak: 0, best: 0 };
  for (let hit = 0; hit < 3; hit++) combo = scoreCombo(combo, true).combo;
  assert.deepEqual(combo, { streak: 3, best: 3 });
  const missed = scoreCombo(combo, false);
  assert.deepEqual(missed.combo, { streak: 0, best: 3 });
  assert.equal(missed.broken, true);
  assert.equal(scoreCombo(missed.combo, false).broken, false);
  assert.deepEqual(scoreCombo(missed.combo, true).combo, { streak: 1, best: 3 });
});

test('combo milestones fire once when a tier threshold is reached', () => {
  const reach = (streak: number) => scoreCombo({ streak: streak - 1, best: 0 }, true).milestone;
  assert.equal(reach(4), null);
  assert.equal(reach(5)?.label, 'Good');
  assert.equal(reach(6), null);
  assert.equal(reach(10)?.label, 'Great');
  assert.equal(reach(50)?.label, 'Legendary');
  assert.equal(reach(75)?.label, 'Legendary');
  assert.equal(reach(76), null);
  assert.equal(scoreCombo({ streak: 4, best: 0 }, false).milestone, null);
});

test('combo tier rises at each threshold boundary', () => {
  assert.deepEqual([0, 4, 5, 9, 10, 19, 20, 29, 30, 49, 50, 200].map(comboTier), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
});

test('free play keeps the performed rhythm: held lengths, rests capped, overlaps closed', () => {
  const notes: Note[] = [];
  const take = new FreePlayTake(notes, 60); // one beat per second
  take.press('D4', 0, 1000);
  take.release(1500); // half a beat held
  take.press('F4', 1, 2500); // one-beat rest
  take.press('A4', 0, 4500); // pressed while F4 still sounds: F4 lasts two beats
  take.release(5000);
  take.press('D4', 0, 60000); // a long pause shrinks to the rest cap
  take.release(60010); // a tap keeps a minimum length
  assert.deepEqual(notes, [
    { pitch: 'D4', bend: 0, startBeat: 0, durationBeats: 0.5 },
    { pitch: 'F4', bend: 1, startBeat: 1.5, durationBeats: 2 },
    { pitch: 'A4', bend: 0, startBeat: 3.5, durationBeats: 0.5 },
    { pitch: 'D4', bend: 0, startBeat: 8, durationBeats: 0.125 },
  ]);
});

test('a free play release never edits notes it did not record', () => {
  const notes: Note[] = [];
  const take = new FreePlayTake(notes, 60);
  take.press('D4', 0, 0);
  notes.length = 0;
  notes.push({ pitch: 'F4', startBeat: 0, durationBeats: 3 });
  take.release(500);
  take.press('A4', 0, 1000);
  assert.deepEqual(notes, [{ pitch: 'F4', startBeat: 0, durationBeats: 3 }, { pitch: 'A4', bend: 0, startBeat: 3, durationBeats: 1 }]);
});

test('a held free play note keeps its first bend, and letting the bend go starts another note', () => {
  const notes: Note[] = [];
  const take = new FreePlayTake(notes, 60);
  take.bend(1, 0); // no note held: the next press already carries the bend
  take.press('D4', 0, 1000);
  take.bend(1, 1500); // first bend while held: the note records it
  take.bend(-1, 1700); // a second bend on the same note is not recorded
  take.bend(0, 2000); // letting go starts an unbent note of the same pitch
  take.bend(0, 2200); // no bend to let go of: nothing changes
  take.release(3000);
  take.bend(1, 3500); // nothing held
  take.press('F4', -1, 4000);
  take.bend(0, 4500);
  take.release(5000);
  assert.deepEqual(notes, [
    { pitch: 'D4', bend: 1, startBeat: 0, durationBeats: 1 },
    { pitch: 'D4', bend: 0, startBeat: 1, durationBeats: 1 },
    { pitch: 'F4', bend: -1, startBeat: 3, durationBeats: 0.5 },
    { pitch: 'F4', bend: 0, startBeat: 3.5, durationBeats: 0.5 },
  ]);
});

test('clearing a free play take empties it, even while a note is held, and the next note starts the melody', () => {
  const notes: Note[] = [];
  const take = new FreePlayTake(notes, 60);
  take.press('D4', 0, 0);
  take.release(1000);
  take.press('F4', 0, 2000); // still held when the take is cleared
  take.clear();
  assert.deepEqual(notes, []);
  take.release(2500);
  take.press('A4', 0, 3000);
  assert.deepEqual(notes, [{ pitch: 'A4', bend: 0, startBeat: 0, durationBeats: 1 }]);
});

test('reset restarts a practice run from the first passage, and otherwise the passage in view', () => {
  assert.equal(resetPassage(3, { practice: true, repeating: false }), 0);
  assert.equal(resetPassage(3, { practice: true, repeating: true }), 3);
  assert.equal(resetPassage(3, { practice: false, repeating: false }), 3);
});

test('the sounding note ring sews about 30 steps a second and never runs shorter than 120 ms', () => {
  assert.deepEqual(noteThreadTiming(1000), { ms: 1000, steps: 30 });
  assert.deepEqual(noteThreadTiming(400), { ms: 400, steps: 12 });
  // A very short note keeps the 120 ms floor and still advances in steps rather than jumping straight to full.
  assert.deepEqual(noteThreadTiming(40), { ms: 120, steps: 4 });
});

test('the whole-song sheet picks the row width that draws every note largest in its box, never above full size', () => {
  const sequence: Note[] = Array.from({ length: 40 }, (_, startBeat) => ({ pitch: 'D4', startBeat, durationBeats: 1 }));
  const tenSlots = SHEET_GUTTER_PX + 10 * SHEET_SLOT_PX;
  const layout = sheetLayout(sequence, 120, undefined, { width: tenSlots, height: 400 }, 100);
  assert.deepEqual([layout.columns, layout.scale, layout.passages.length], [10, 1, 4], 'fewer columns need five rows (.8), more overflow the width');
  assert.deepEqual(layout.passages.flat(), sequence.map((_, index) => index), 'every note once, in order');
  assert.deepEqual(sheetLayout(sequence.slice(0, 8), 120, undefined, { width: 2000, height: 2000 }, 100), {
    passages: [[0, 1, 2, 3, 4, 5, 6, 7]], columns: 8, scale: 1,
  }, 'a short song takes one full-size row instead of several');
});

test('dragging over the song map picks the note whose stitch is nearest the finger, clamped to the first and last', () => {
  const centers = [10, 20, 30, 50];
  assert.equal(nearestNote(24, centers), 1);
  assert.equal(nearestNote(26, centers), 2);
  assert.equal(nearestNote(41, centers), 3);
  assert.equal(nearestNote(-80, centers), 0);
  assert.equal(nearestNote(900, centers), 3);
});
