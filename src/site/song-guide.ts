import { SWITCH_CONTROLS, type ControlScheme } from '../core/control-schemes';
import { noteCost } from '../core/difficulty';
import type { Note } from '../core/ir';
import { PITCHES, pitchById } from '../core/pitches';
import { buttonLabel, noteInstruction, schemeBendLabel } from '../core/tab';
import { plural } from './hubs';

/** The arrangement a guide describes, split into the passages the lesson shows. */
export interface GuideInput {
  readonly notes: readonly Note[];
  readonly tempoBpm: number;
  /** Note indices of each passage, in order, as the lesson's passage selector numbers them. */
  readonly passages: readonly (readonly number[])[];
  readonly scheme?: ControlScheme;
}

export interface Tally { readonly label: string; readonly count: number }
/** One bend gesture: how many notes use it and on which buttons. */
export interface BendTally extends Tally {
  /** Buttons the gesture bends, most used first. */
  readonly buttons: readonly string[];
  /** Semitones the gesture moves the note: 1 for a semitone bend, 2 for a whole tone. */
  readonly size: 1 | 2;
}

/** Facts about how a song is played, measured from its notes. Passage numbers start at 1. */
export interface SongGuide {
  readonly noteCount: number;
  readonly passageCount: number;
  readonly tempoBpm: number;
  readonly seconds: number;
  /** Player actions per second over the whole song, by the difficulty model's note cost. */
  readonly rate: number;
  /** Buttons played, most used first. */
  readonly buttons: readonly Tally[];
  readonly unusedButtons: readonly string[];
  readonly bentCount: number;
  /** Bend gestures, most used first. */
  readonly bends: readonly BendTally[];
  /** Lowest and highest sounding notes, named by the gesture that plays them. */
  readonly range: { readonly semitones: number; readonly low: string; readonly high: string };
  /** The widest interval between two consecutive notes. */
  readonly leap?: { readonly semitones: number; readonly from: string; readonly to: string; readonly passage: number };
  /** The passage with the most player actions per second. */
  readonly hardest?: {
    readonly passage: number; readonly notes: number; readonly seconds: number; readonly rate: number;
    /** Notes in the passage whose bend differs from the note before. */
    readonly bendChanges: number;
  };
  /** Later passages that play the same gestures as an earlier one. */
  readonly repeats: readonly { readonly passage: number; readonly of: number }[];
}

/** Passages shorter than this are too short to be a phrase: neither a repeat nor a hard spot. */
const MIN_PHRASE_NOTES = 3;
/** A closing held note counts for at most this many beats: holding is not speed. */
const MAX_CLOSING_BEATS = 1;
/** A passage that much denser than the song average is called out as its hard spot. */
const HARD_SPOT_RATIO = 1.35;
/** Leaps of at least this many semitones (a major sixth) are worth slowing down for. */
const WIDE_LEAP = 9;
/** A hard spot also has to be fast in itself: at least this many player actions per second (the medium tier's floor). */
const HARD_SPOT_RATE = 3.5;
/** Leaps of at most this many semitones keep the melody stepwise. */
const STEPWISE_LEAP = 3;

const sounding = (note: Note): number => pitchById(note.pitch).midi + (note.bend ?? 0);
const byCount = (a: Tally, b: Tally): number => b.count - a.count;

/** Measures a song's notes; the same function feeds the built page and the app, so both state the same facts. */
export function songGuide({ notes, tempoBpm, passages, scheme = SWITCH_CONTROLS }: GuideInput): SongGuide | undefined {
  if (!notes.length) return undefined;
  const secondsPerBeat = 60 / tempoBpm;
  const order = notes.map((note, index) => ({ note, index })).sort((a, b) => a.note.startBeat - b.note.startBeat);
  const gesture = (note: Note) => noteInstruction(pitchById(note.pitch).button, note.bend ?? 0, scheme);
  const passageOf = new Map(passages.flatMap((indices, passage) => indices.map(index => [index, passage + 1] as const)));
  const first = order[0]!.note;
  const last = order.at(-1)!.note;
  const seconds = (last.startBeat + last.durationBeats - first.startBeat) * secondsPerBeat;
  const previousOf = (index: number) => order[order.findIndex(item => item.index === index) - 1]?.note;
  const cost = (indices: readonly number[]) => indices.reduce((sum, index) => sum + noteCost(notes[index]!, previousOf(index)), 0);

  const buttons = PITCHES.map(pitch => ({ label: buttonLabel(pitch.button, scheme), count: notes.filter(note => note.pitch === pitch.id).length }));
  const bendIds = [...new Set(notes.map(note => note.bend ?? 0).filter(bend => bend !== 0))];
  const bends = bendIds.map(bend => {
    const bent = notes.filter(note => (note.bend ?? 0) === bend);
    const on = PITCHES.map(pitch => ({ label: buttonLabel(pitch.button, scheme), count: bent.filter(note => note.pitch === pitch.id).length }))
      .filter(button => button.count).sort(byCount).map(button => button.label);
    return { label: schemeBendLabel(bend, scheme), count: bent.length, buttons: on, size: Math.abs(bend) === 1 ? 1 : 2 } as const;
  }).sort(byCount);

  const low = order.reduce((best, item) => sounding(item.note) < sounding(best.note) ? item : best).note;
  const high = order.reduce((best, item) => sounding(item.note) > sounding(best.note) ? item : best).note;

  let leap: SongGuide['leap'];
  for (let position = 1; position < order.length; position += 1) {
    const { note, index } = order[position]!;
    const previous = order[position - 1]!.note;
    const semitones = Math.abs(sounding(note) - sounding(previous));
    if (semitones > (leap?.semitones ?? 0)) leap = { semitones, from: gesture(previous), to: gesture(note), passage: passageOf.get(index) ?? 1 };
  }

  let hardest: SongGuide['hardest'];
  if (passages.length > 1) {
    passages.forEach((indices, passage) => {
      if (indices.length < MIN_PHRASE_NOTES) return;
      const span = indices.map(index => notes[index]!);
      const end = span.at(-1)!;
      const length = (end.startBeat - span[0]!.startBeat + Math.min(end.durationBeats, MAX_CLOSING_BEATS)) * secondsPerBeat;
      const rate = cost(indices) / length;
      const bendChanges = indices.filter(index => (notes[index]!.bend ?? 0) !== (previousOf(index)?.bend ?? 0)).length;
      if (rate > (hardest?.rate ?? 0)) hardest = { passage: passage + 1, notes: indices.length, seconds: length, rate, bendChanges };
    });
  }

  const keys = passages.map(indices => indices.map(index => gesture(notes[index]!)).join('|'));
  const repeats = keys.flatMap((key, passage) => {
    const of = keys.indexOf(key);
    return of < passage && passages[passage]!.length >= MIN_PHRASE_NOTES ? [{ passage: passage + 1, of: of + 1 }] : [];
  });

  return {
    noteCount: notes.length, passageCount: passages.length, tempoBpm: Math.round(tempoBpm), seconds,
    rate: cost(notes.map((_, index) => index)) / Math.max(seconds, secondsPerBeat),
    buttons: buttons.filter(button => button.count).sort(byCount), unusedButtons: buttons.filter(button => !button.count).map(button => button.label),
    bentCount: notes.filter(note => note.bend).length, bends,
    range: { semitones: sounding(high) - sounding(low), low: gesture(low), high: gesture(high) },
    leap, hardest, repeats,
  };
}

const sentence = (text: string): string => text[0]!.toUpperCase() + text.slice(1);
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];
const counted = (count: number): string => NUMBER_WORDS[count] ?? String(count);

/** "A", "A and B", "A, B and C"; `or` after a negation. */
export function listed(items: readonly string[], conjunction: 'and' | 'or' = 'and'): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${conjunction} ${items.at(-1)}`;
}

type Repeat = SongGuide['repeats'][number];

/** Repeats in words: consecutive runs read as ranges, and passages that all repeat the same one are named together. */
export function repeatsText(repeats: readonly Repeat[]): string {
  const runs: Repeat[][] = [];
  for (const repeat of repeats) {
    const run = runs.at(-1);
    const end = run?.at(-1);
    if (run && end && repeat.passage === end.passage + 1 && repeat.of === end.of + 1) run.push(repeat);
    else runs.push([repeat]);
  }
  const source = repeats[0]!.of;
  if (runs.length > 1 && runs.every(run => run.length === 1 && run[0]!.of === source)) {
    return `passages ${listed(repeats.map(repeat => String(repeat.passage)))} ${runs.length === 2 ? 'both' : 'all'} repeat passage ${source}`;
  }
  const span = (values: readonly number[]) => values.length === 1 ? `passage ${values[0]}` : `passages ${values[0]} to ${values.at(-1)}`;
  return listed(runs.map(run => `${span(run.map(repeat => repeat.passage))} ${run.length === 1 ? 'repeats' : 'repeat'} ${span(run.map(repeat => repeat.of))}`));
}

function duration(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds));
  if (whole < 60) return plural(whole, 'second');
  const rest = whole % 60;
  return `${plural(Math.floor(whole / 60), 'minute')}${rest ? ` ${plural(rest, 'second')}` : ''}`;
}

const tenths = (seconds: number): string => {
  const rounded = Math.round(seconds * 10) / 10;
  return `${rounded} ${rounded === 1 ? 'second' : 'seconds'}`;
};
const bendCombo = (bend: BendTally): string => `${bend.buttons[0]} + ${bend.label}`;

function buttonsSentence(guide: SongGuide): string {
  const [top, second] = guide.buttons as [Tally, Tally | undefined];
  if (!second) return `Every note is played on ${top.label}.`;
  if (guide.buttons.length === 2) return `Only two buttons carry the whole melody: ${top.label} for ${plural(top.count, 'note')} and ${second.label} for ${second.count}.`;
  if (top.count / guide.noteCount >= 0.45) return `${top.label} does most of the work, with ${top.count} of the ${guide.noteCount} notes, while ${listed(guide.buttons.slice(1).map(button => button.label))} fill in around it.`;
  if (!guide.unusedButtons.length) return `The melody moves across all five buttons, most often ${top.label} and ${second.label}.`;
  return `It uses ${counted(guide.buttons.length)} of the five buttons, mostly ${top.label} and ${second.label}, and never touches ${listed(guide.unusedButtons, 'or')}.`;
}

/** Share of the bent notes a gesture (or a group of them) has to reach to lead the sentence. */
const LEADING_BEND = 0.6;
const MIXED_BENDS = 0.3;

function bendsSentence(guide: SongGuide): string {
  const { bentCount, bends, noteCount } = guide;
  const [top] = bends;
  if (!top) return 'Every note is a plain press, with no bends at all.';
  if (bentCount <= 2) return `Just ${bentCount === 1 ? 'one note needs' : 'two notes need'} a bend: ${listed(bends.flatMap(bend => bend.buttons.map(button => `${button} + ${bend.label}`)))}.`;
  if (bentCount / noteCount >= 0.85) return `Almost every note is bent, ${bentCount} of the ${noteCount}, so the bend controls matter as much as the buttons.`;
  if (top.count === bentCount) return `${bentCount} notes are bent, and every one of them with ${top.label}, on ${listed(top.buttons)}.`;
  if (top.count / bentCount >= LEADING_BEND) return `${top.label} is the bend to master: ${top.count} of the ${bentCount} bent notes use it, on ${listed(top.buttons)}.`;
  const semitone = bends.filter(bend => bend.size === 1);
  const tone = bends.filter(bend => bend.size === 2);
  const total = (group: readonly BendTally[]) => group.reduce((sum, bend) => sum + bend.count, 0);
  if (total(semitone) / bentCount >= MIXED_BENDS && total(tone) / bentCount >= MIXED_BENDS) {
    return `It mixes ${total(semitone)} semitone bends (${listed(semitone.map(bend => bend.label))}) with ${total(tone)} whole-tone bends (${listed(tone.map(bend => bend.label))}).`;
  }
  return `${bentCount} of the ${noteCount} notes are bent, using ${listed(bends.map(bend => `${bend.label} (${bend.count})`))}.`;
}

function shapeSentence(guide: SongGuide): string {
  const { leap, range } = guide;
  if (leap && leap.semitones >= WIDE_LEAP) return `The widest leap, ${leap.semitones} semitones from ${leap.from} to ${leap.to} in passage ${leap.passage}, is the move most likely to trip you up.`;
  if (!leap || leap.semitones <= STEPWISE_LEAP) return `It moves in small steps, never more than ${plural(leap?.semitones ?? 0, 'semitone')} at a time, inside a range of ${plural(range.semitones, 'semitone')}.`;
  if (range.semitones === 12) return `It spans exactly one octave, from ${range.low} up to ${range.high}.`;
  return `It spans ${plural(range.semitones, 'semitone')}, from ${range.low} up to ${range.high}.`;
}

/** The hardest passage, when it stands out from the rest of the song. */
function hardSpot(guide: SongGuide): SongGuide['hardest'] {
  const { hardest } = guide;
  return hardest && guide.passageCount > 2 && hardest.rate >= HARD_SPOT_RATE && hardest.rate >= HARD_SPOT_RATIO * guide.rate ? hardest : undefined;
}

/** A hard spot made hard by its bends rather than its speed: the bend changes on every note after the first. */
const bendHeavy = (spot: NonNullable<SongGuide['hardest']>): boolean => spot.bendChanges >= spot.notes - 1;

function paceSentence(guide: SongGuide): string {
  const spot = hardSpot(guide);
  const perSecond = guide.noteCount / Math.max(guide.seconds, 1);
  if (spot) {
    const packed = `${spot.notes} notes in ${tenths(spot.seconds)}`;
    if (bendHeavy(spot)) return `Passage ${spot.passage} is the tricky one: the bend changes on ${spot.bendChanges === spot.notes ? `all ${packed}` : `${spot.bendChanges} of its ${packed}`}.`;
    if (spot.passage === 1) return `It opens with its busiest passage, ${packed}.`;
    if (spot.passage === guide.passageCount) return `It saves the busiest passage for last: passage ${spot.passage}, ${packed}.`;
    return `Most of it keeps an even pace, but passage ${spot.passage} packs ${packed}.`;
  }
  if (perSecond >= 3) return `At ${guide.tempoBpm} BPM the notes come quickly: ${guide.noteCount} in about ${duration(guide.seconds)}.`;
  if (perSecond < 1.5) return `At ${guide.tempoBpm} BPM it is unhurried, ${guide.noteCount} notes over about ${duration(guide.seconds)}.`;
  return `At ${guide.tempoBpm} BPM the ${guide.noteCount} notes take about ${duration(guide.seconds)}.`;
}

/** One practice tip, chosen by what the measurements say matters most for this song. */
export function practiceTip(guide: SongGuide): string {
  const { repeats, leap } = guide;
  if (repeats.length) {
    return `${sentence(repeatsText(repeats))} with the same buttons, so you only have ${plural(guide.passageCount - repeats.length, 'passage')} of ${guide.passageCount} to learn.`;
  }
  const spot = hardSpot(guide);
  if (spot && !bendHeavy(spot)) return `Open passage ${spot.passage}, turn on Repeat passage and loop it at ${spot.rate >= 2 * HARD_SPOT_RATE ? 50 : 75}% speed until it is clean, then play the song from the top.`;
  const [bend] = guide.bends;
  const drill = bend && `Drill ${bendCombo(bend)} on its own before playing along: ${bend.label} comes back ${bend.count} times, so pressing it together with the button has to become automatic.`;
  if (drill && bend.count / guide.bentCount >= LEADING_BEND && guide.bentCount / guide.noteCount >= 0.4) return drill;
  if (spot) return `Slow passage ${spot.passage} down to 50% with Repeat passage on: getting each bend in place on time is the hard part there, not the speed.`;
  if (drill && guide.bentCount / guide.noteCount >= 0.4) return drill;
  if (leap && leap.semitones >= WIDE_LEAP) return `Slow down for the jump from ${leap.from} to ${leap.to} in passage ${leap.passage}: play just those two notes back and forth until you reach the second one without looking.`;
  if (guide.noteCount / Math.max(guide.seconds, 1) >= 3) return 'Start in Practice mode at 75% speed, and move up to 100% once you can play every passage without a miss.';
  return 'Listen to it once, then switch to Practice and play it straight through: it is even enough to learn in one go.';
}

/** The guide as text: a short paragraph, the facts as a list, and the practice tip. */
export function guideText(guide: SongGuide): { paragraph: string; facts: readonly (readonly [string, string])[]; tip: string } {
  const facts: [string, string][] = [
    ['Buttons', guide.buttons.map(button => `${button.label} (${button.count})`).join(', ')],
    ['Bends', guide.bentCount ? guide.bends.map(bend => `${bend.label} (${bend.count}, on ${listed(bend.buttons)})`).join(', ') : 'None'],
    ['Range', guide.range.semitones ? `${plural(guide.range.semitones, 'semitone')}, from ${guide.range.low} to ${guide.range.high}` : `One note, ${guide.range.low}`],
    ['Tempo and length', `${guide.tempoBpm} BPM, about ${duration(guide.seconds)}, ${plural(guide.passageCount, 'passage')}`],
  ];
  if (guide.hardest) facts.push(['Hardest passage', `Passage ${guide.hardest.passage}, ${plural(guide.hardest.notes, 'note')} in ${tenths(guide.hardest.seconds)}`]);
  if (guide.repeats.length) facts.push(['Repeats', sentence(repeatsText(guide.repeats))]);
  return { paragraph: [buttonsSentence(guide), bendsSentence(guide), shapeSentence(guide), paceSentence(guide)].join(' '), facts, tip: practiceTip(guide) };
}
