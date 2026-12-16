import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMOS } from './catalogue-loader';
import { N64_CONTROLS } from '../src/core/control-schemes';
import type { Note } from '../src/core/ir';
import type { PitchId } from '../src/core/pitches';
import { guideFacts, repeatsText, songGuide, type SongGuide } from '../src/site/song-guide';
import { SONG_INTROS } from '../src/site/song-intros';
import { songPageOf } from '../src/site/song-pages';
import { createSongbookEntries } from '../src/ui/songbook';

/** One note per beat unless a length is given: [pitch, bend, beats?]. */
function line(...items: readonly (readonly [PitchId, number, number?])[]): Note[] {
  let beat = 0;
  return items.map(([pitch, bend, beats = 1]) => {
    const note = { pitch, bend, startBeat: beat, durationBeats: beats };
    beat += beats;
    return note;
  });
}
const indices = (from: number, count: number) => Array.from({ length: count }, (_, offset) => from + offset);

test('the guide counts buttons and bends, names the range and the widest leap by their gestures', () => {
  const notes = line(['A4', 0], ['A4', 1], ['A4', 0], ['D4', -2], ['D5', 2], ['B4', 1]);
  const guide = songGuide({ notes, tempoBpm: 60, passages: [indices(0, 3), indices(3, 3)] })!;
  assert.deepEqual(guide.buttons, [{ label: 'A', count: 3 }, { label: 'L', count: 1 }, { label: 'Y', count: 1 }, { label: 'X', count: 1 }]);
  assert.deepEqual(guide.unusedButtons, ['R']);
  assert.equal(guide.bentCount, 4);
  assert.deepEqual(guide.bends, [{ label: 'D-pad up', count: 2, buttons: ['A', 'Y'] }, { label: 'Stick down', count: 1, buttons: ['L'] }, { label: 'Stick up', count: 1, buttons: ['X'] }]);
  // C (D4 bent down a tone) to E (D5 bent up a tone): 16 semitones, and the jump between them is the widest.
  assert.deepEqual(guide.range, { semitones: 16, low: 'L + Stick down', high: 'X + Stick up' });
  assert.deepEqual(guide.leap, { semitones: 16, from: 'L + Stick down', to: 'X + Stick up', note: 5 });
  assert.deepEqual(guide.spans, [[1, 3], [4, 6]]);
  assert.equal(guide.seconds, 6);
  assert.equal(songGuide({ notes, tempoBpm: 60, passages: [indices(0, 6)], scheme: N64_CONTROLS })!.range.high, 'C-Up + Stick up');
  // A gesture lists the buttons it bends most first.
  assert.deepEqual(songGuide({ notes: line(['A4', 1], ['B4', 1], ['B4', 1]), tempoBpm: 60, passages: [indices(0, 3)] })!.bends[0]!.buttons, ['Y', 'A']);
  assert.equal(songGuide({ notes: [], tempoBpm: 60, passages: [] }), undefined);
});

test('the busiest passage has the most actions per second, a closing held note counts one beat, and short passages are skipped', () => {
  const notes = line(['A4', 0], ['A4', 0], ['A4', 0, 8], ['A4', 0], ['A4', 0], ['A4', 0, 1.5], ['A4', 0, 0.25], ['A4', 0, 0.25]);
  const guide = songGuide({ notes, tempoBpm: 60, passages: [indices(0, 3), indices(3, 3), indices(6, 2)] })!;
  // Passage 1 lasts 2 beats + 1 capped beat; passage 2 lasts 2 + 1 too, so the tie keeps the first.
  assert.deepEqual(guide.busiest, { passage: 1, notes: 3, seconds: 3, rate: 1 });
  const bent = line(['A4', 0], ['A4', 0], ['A4', 0], ['A4', 0], ['A4', 1], ['A4', 0]);
  assert.equal(songGuide({ notes: bent, tempoBpm: 60, passages: [indices(0, 3), indices(3, 3)] })!.busiest?.passage, 2);
  assert.equal(songGuide({ notes: bent, tempoBpm: 60, passages: [indices(0, 6)] })!.busiest, undefined);
});

test('a later passage with the same gestures as an earlier one is a repeat, from three notes up', () => {
  const phrase: [PitchId, number][] = [['A4', 0], ['B4', 1], ['D5', 0]];
  const notes = line(...phrase, ['F4', 0], ['D4', 0], ...phrase, ['F4', 0], ['D4', 0], ['B4', 0], ...phrase);
  const guide = songGuide({ notes, tempoBpm: 60, passages: [indices(0, 3), indices(3, 2), indices(5, 3), indices(8, 2), indices(10, 1), indices(11, 3)] })!;
  assert.deepEqual(guide.repeats, [{ passage: 3, of: 1 }, { passage: 6, of: 1 }]);
});

test('repeats name each passage by the notes it spans, read consecutive runs as one stretch and group a shared source', () => {
  const spans = Array.from({ length: 8 }, (_, passage) => [passage * 5 + 1, passage * 5 + 5] as const);
  assert.equal(repeatsText([{ passage: 5, of: 1 }, { passage: 6, of: 2 }, { passage: 7, of: 3 }], spans), 'notes 21 to 35 repeat notes 1 to 15');
  assert.equal(repeatsText([{ passage: 6, of: 4 }, { passage: 8, of: 4 }], spans), 'notes 26 to 30 and notes 36 to 40 both repeat notes 16 to 20');
  assert.equal(repeatsText([{ passage: 3, of: 1 }, { passage: 5, of: 2 }], spans), 'notes 11 to 15 repeat notes 1 to 5 and notes 21 to 25 repeat notes 6 to 10');
  assert.equal(repeatsText([{ passage: 2, of: 1 }], [[1, 1], [2, 2]]), 'note 2 repeats note 1');
});

const base: SongGuide = {
  noteCount: 20, passageCount: 4, spans: [[1, 5], [6, 10], [11, 15], [16, 20]], tempoBpm: 120, seconds: 75,
  buttons: [{ label: 'A', count: 8 }, { label: 'R', count: 7 }, { label: 'L', count: 5 }], unusedButtons: ['Y', 'X'],
  bentCount: 11, bends: [{ label: 'Stick down', count: 9, buttons: ['L', 'A'] }, { label: 'D-pad up', count: 2, buttons: ['R'] }],
  range: { semitones: 7, low: 'L + Stick down', high: 'A' },
  leap: { semitones: 4, from: 'L', to: 'A', note: 7 },
  busiest: { passage: 3, notes: 5, seconds: 1.26, rate: 2.5 }, repeats: [{ passage: 4, of: 1 }],
};

test('the facts table states each measurement as a label and its value, in reading order', () => {
  assert.deepEqual(guideFacts(base), [
    ['Tempo', '120 BPM'],
    ['Length', '1 minute 15 seconds'],
    ['Buttons used', 'A (8), R (7), L (5)'],
    ['Most used button', 'A, 8 of 20 notes'],
    ['Buttons not used', 'Y, X'],
    ['Bent notes', '11 of 20'],
    ['Bends', 'Stick down (9, on L and A), D-pad up (2, on R)'],
    ['Range', '7 semitones, from L + Stick down to A'],
    ['Widest leap', '4 semitones, from L to A, at notes 6 to 7'],
    ['Busiest stretch', 'Notes 11 to 15, in 1.3 seconds'],
    ['Repeated stretches', 'Notes 16 to 20 repeat notes 1 to 5'],
  ]);
});

test('a fact the song lacks leaves no row, and a song without bends or with one note says so', () => {
  const plain = guideFacts({ ...base, buttons: [{ label: 'A', count: 20 }], unusedButtons: [], bentCount: 0, bends: [], range: { semitones: 0, low: 'A', high: 'A' }, leap: undefined, busiest: undefined, repeats: [] });
  assert.deepEqual(plain, [['Tempo', '120 BPM'], ['Length', '1 minute 15 seconds'], ['Buttons used', 'A (20)'], ['Bent notes', 'None'], ['Range', 'One note, A']]);
});

test('every song gets its own guide, written without dashes, and its passages match the page', () => {
  const pages = createSongbookEntries(DEMOS).map(songPageOf);
  const texts = pages.map(page => {
    assert.ok(page.guide, page.id);
    assert.equal(page.guide.passageCount, page.passageCount, page.id);
    return guideFacts(page.guide).flat().join(' ');
  });
  assert.ok(texts.every(text => !/[–—]/.test(text)));
  assert.equal(new Set(texts).size, texts.length);
});

test('every song of the catalogue has a curated intro of 90 to 230 words in at most three plain paragraphs', () => {
  const ids = createSongbookEntries(DEMOS).map(entry => entry.id);
  assert.deepEqual(Object.keys(SONG_INTROS).sort(), [...ids].sort());
  for (const [id, intro] of Object.entries(SONG_INTROS)) {
    const words = intro.split(/\s+/).length;
    assert.ok(words >= 90 && words <= 230, `${id}: ${words} words`);
    assert.ok(intro.split('\n\n').length <= 3, id);
    assert.doesNotMatch(intro, /[–—<>]|(?<!\n)\n(?!\n)|\n\n\n/, id);
  }
});
