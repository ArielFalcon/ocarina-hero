import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMOS } from './catalogue-loader';
import { N64_CONTROLS } from '../src/core/control-schemes';
import type { Note } from '../src/core/ir';
import type { PitchId } from '../src/core/pitches';
import { guideText, practiceTip, repeatsText, songGuide, type SongGuide } from '../src/site/song-guide';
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
  assert.deepEqual(guide.bends.map(bend => [bend.label, bend.count, bend.buttons, bend.size]),
    [['D-pad up', 2, ['A', 'Y'], 1], ['Stick down', 1, ['L'], 2], ['Stick up', 1, ['X'], 2]]);
  // C (D4 bent down a tone) to E (D5 bent up a tone): 16 semitones, and the jump between them is the widest.
  assert.deepEqual(guide.range, { semitones: 16, low: 'L + Stick down', high: 'X + Stick up' });
  assert.deepEqual(guide.leap, { semitones: 16, from: 'L + Stick down', to: 'X + Stick up', passage: 2 });
  assert.equal(guide.seconds, 6);
  assert.equal(songGuide({ notes, tempoBpm: 60, passages: [indices(0, 6)], scheme: N64_CONTROLS })!.range.high, 'C-Up + Stick up');
  // A gesture lists the buttons it bends most first: that pair is the one a drill names.
  assert.deepEqual(songGuide({ notes: line(['A4', 1], ['B4', 1], ['B4', 1]), tempoBpm: 60, passages: [indices(0, 3)] })!.bends[0]!.buttons, ['Y', 'A']);
  assert.equal(songGuide({ notes: [], tempoBpm: 60, passages: [] }), undefined);
});

test('the hardest passage has the most actions per second, a closing held note counts one beat, and short passages are skipped', () => {
  const notes = line(['A4', 0], ['A4', 0], ['A4', 0, 8], ['A4', 0], ['A4', 0], ['A4', 0, 1.5], ['A4', 0, 0.25], ['A4', 0, 0.25]);
  const guide = songGuide({ notes, tempoBpm: 60, passages: [indices(0, 3), indices(3, 3), indices(6, 2)] })!;
  // Passage 1 lasts 2 beats + 1 capped beat; passage 2 lasts 2 + 1 too, so the tie keeps the first.
  assert.deepEqual(guide.hardest, { passage: 1, notes: 3, seconds: 3, rate: 1, bendChanges: 0 });
  const bent = line(['A4', 0], ['A4', 0], ['A4', 0], ['A4', 0], ['A4', 1], ['A4', 0]);
  assert.equal(songGuide({ notes: bent, tempoBpm: 60, passages: [indices(0, 3), indices(3, 3)] })!.hardest?.passage, 2);
  assert.equal(songGuide({ notes: bent, tempoBpm: 60, passages: [indices(0, 6)] })!.hardest, undefined);
});

test('a later passage with the same gestures as an earlier one is a repeat, from three notes up', () => {
  const phrase: [PitchId, number][] = [['A4', 0], ['B4', 1], ['D5', 0]];
  const notes = line(...phrase, ['F4', 0], ['D4', 0], ...phrase, ['F4', 0], ['D4', 0], ['B4', 0], ...phrase);
  const guide = songGuide({ notes, tempoBpm: 60, passages: [indices(0, 3), indices(3, 2), indices(5, 3), indices(8, 2), indices(10, 1), indices(11, 3)] })!;
  assert.deepEqual(guide.repeats, [{ passage: 3, of: 1 }, { passage: 6, of: 1 }]);
});

test('repeats read as ranges for consecutive runs and are named together when they share a source', () => {
  assert.equal(repeatsText([{ passage: 5, of: 1 }, { passage: 6, of: 2 }, { passage: 7, of: 3 }]), 'passages 5 to 7 repeat passages 1 to 3');
  assert.equal(repeatsText([{ passage: 6, of: 4 }, { passage: 8, of: 4 }]), 'passages 6 and 8 both repeat passage 4');
  assert.equal(repeatsText([{ passage: 3, of: 1 }, { passage: 5, of: 2 }]), 'passage 3 repeats passage 1 and passage 5 repeats passage 2');
  assert.equal(repeatsText([{ passage: 5, of: 1 }, { passage: 6, of: 3 }]), 'passage 5 repeats passage 1 and passage 6 repeats passage 3');
});

const base: SongGuide = {
  noteCount: 20, passageCount: 4, tempoBpm: 120, seconds: 10, rate: 2,
  buttons: [{ label: 'A', count: 8 }, { label: 'R', count: 6 }, { label: 'L', count: 6 }], unusedButtons: ['Y', 'X'],
  bentCount: 0, bends: [], range: { semitones: 7, low: 'L', high: 'A' },
  leap: { semitones: 4, from: 'L', to: 'A', passage: 2 },
  hardest: { passage: 3, notes: 5, seconds: 1, rate: 2.5, bendChanges: 0 }, repeats: [],
};
const stickDown = { label: 'Stick down', count: 9, buttons: ['L', 'A'], size: 2 } as const;

test('the tip follows the strongest fact: repeats, a fast passage, a dominant bend, a bend-heavy passage, a wide leap, then pace', () => {
  const fast = { ...base.hardest!, rate: 5 };
  const tip = (guide: Partial<SongGuide>) => practiceTip({ ...base, ...guide });
  assert.match(tip({ repeats: [{ passage: 4, of: 1 }], hardest: fast }), /^Passage 4 repeats passage 1 .* 3 passages of 4 to learn/);
  assert.match(tip({ hardest: fast, bentCount: 10, bends: [stickDown] }), /^Open passage 3, turn on Repeat passage and loop it at 75% speed/);
  assert.match(tip({ hardest: { ...fast, rate: 7 } }), /at 50% speed/);
  assert.match(tip({ hardest: { ...fast, bendChanges: 4 }, bentCount: 10, bends: [stickDown] }), /^Drill L \+ Stick down .* comes back 9 times/);
  const mixed = [stickDown, { ...stickDown, label: 'D-pad up', size: 1 }] as const;
  assert.match(tip({ hardest: { ...fast, bendChanges: 4 }, bentCount: 18, bends: mixed }), /^Slow passage 3 down to 50%/);
  assert.match(tip({ hardest: { ...fast, bendChanges: 3 }, bentCount: 18, bends: mixed }), /^Open passage 3/);
  assert.match(tip({ hardest: { ...fast, rate: 3 }, leap: { ...base.leap!, semitones: 9 } }), /^Slow down for the jump from L to A in passage 2/);
  assert.match(tip({ noteCount: 30 }), /^Start in Practice mode at 75% speed/);
  assert.match(tip({}), /^Listen to it once/);
});

test('the paragraph changes with the data, not only the names', () => {
  const paragraph = (guide: Partial<SongGuide>) => guideText({ ...base, ...guide }).paragraph;
  assert.match(paragraph({}), /^It uses three of the five buttons, mostly A and R, and never touches Y or X\. Every note is a plain press/);
  assert.match(paragraph({ buttons: [{ label: 'A', count: 12 }, { label: 'R', count: 8 }] }), /^Only two buttons carry the whole melody: A for 12 notes and R for 8\./);
  assert.match(paragraph({ buttons: [{ label: 'A', count: 9 }, ...base.buttons.slice(1)] }), /^A does most of the work, with 9 of the 20 notes/);
  assert.match(paragraph({ bentCount: 18, bends: [stickDown] }), /Almost every note is bent, 18 of the 20/);
  assert.match(paragraph({ bentCount: 9, bends: [stickDown] }), /9 notes are bent, and every one of them with Stick down, on L and A\./);
  assert.match(paragraph({ bentCount: 12, bends: [stickDown, { ...stickDown, label: 'D-pad up', count: 3, size: 1 }] }), /Stick down is the bend to master: 9 of the 12 bent notes/);
  assert.match(paragraph({ bentCount: 16, bends: [stickDown, { ...stickDown, label: 'D-pad up', count: 7, size: 1 }] }), /It mixes 7 semitone bends \(D-pad up\) with 9 whole-tone bends \(Stick down\)\./);
  assert.match(paragraph({ bentCount: 1, bends: [{ ...stickDown, count: 1, buttons: ['A'] }] }), /Just one note needs a bend: A \+ Stick down\./);
  assert.match(paragraph({ leap: { ...base.leap!, semitones: 9 } }), /The widest leap, 9 semitones from L to A in passage 2/);
  assert.match(paragraph({ leap: { ...base.leap!, semitones: 3 } }), /It moves in small steps, never more than 3 semitones at a time/);
  assert.match(paragraph({ range: { ...base.range, semitones: 12 } }), /It spans exactly one octave, from L up to A\./);
  assert.match(paragraph({ hardest: { ...base.hardest!, rate: 5 } }), /Most of it keeps an even pace, but passage 3 packs 5 notes in 1 second\./);
  assert.match(paragraph({ hardest: { ...base.hardest!, rate: 5, passage: 1 } }), /It opens with its busiest passage, 5 notes in 1 second\./);
  assert.match(paragraph({ hardest: { ...base.hardest!, rate: 5, passage: 4 } }), /It saves the busiest passage for last: passage 4/);
  assert.match(paragraph({ hardest: { ...base.hardest!, rate: 5, bendChanges: 5 } }), /Passage 3 is the tricky one: the bend changes on all 5 notes in 1 second\./);
  assert.match(paragraph({ seconds: 20 }), /At 120 BPM it is unhurried, 20 notes over about 20 seconds\./);
});

test('every song gets its own guide, written without dashes, and its passages match the page', () => {
  const pages = createSongbookEntries(DEMOS).map(songPageOf);
  const texts = pages.map(page => {
    assert.ok(page.guide, page.id);
    assert.equal(page.guide.passageCount, page.passageCount, page.id);
    const { paragraph, facts, tip } = guideText(page.guide);
    return [paragraph, ...facts.flat(), tip].join(' ');
  });
  assert.ok(texts.every(text => !/[–—]/.test(text)));
  assert.equal(new Set(texts).size, texts.length);
});

test('every curated intro belongs to a song of the catalogue and is two to four plain sentences', () => {
  const ids = new Set(createSongbookEntries(DEMOS).map(entry => entry.id));
  for (const [id, intro] of Object.entries(SONG_INTROS)) {
    assert.ok(ids.has(id), id);
    const sentences = intro.split(/(?<=[.!?])\s+(?=[A-Z])/).length;
    assert.ok(sentences >= 2 && sentences <= 4, `${id}: ${sentences} sentences`);
    assert.doesNotMatch(intro, /[–—]/, id);
  }
});
