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
}

/**
 * Facts about how a song is played, measured from its notes. Passage numbers start at 1; the page names a passage by the
 * notes it spans (`spans`), since the lesson's passage selector groups them differently on wide screens.
 */
export interface SongGuide {
  readonly noteCount: number;
  readonly passageCount: number;
  /** First and last note of each passage, counted from 1 in playing order. */
  readonly spans: readonly (readonly [first: number, last: number])[];
  readonly tempoBpm: number;
  readonly seconds: number;
  /** Buttons played, most used first. */
  readonly buttons: readonly Tally[];
  readonly unusedButtons: readonly string[];
  readonly bentCount: number;
  /** Bend gestures, most used first. */
  readonly bends: readonly BendTally[];
  /** Lowest and highest sounding notes, named by the gesture that plays them. */
  readonly range: { readonly semitones: number; readonly low: string; readonly high: string };
  /** The widest interval between two consecutive notes. */
  readonly leap?: { readonly semitones: number; readonly from: string; readonly to: string; readonly note: number };
  /** The passage with the most player actions per second, by the difficulty model's note cost. */
  readonly busiest?: { readonly passage: number; readonly notes: number; readonly seconds: number; readonly rate: number };
  /** Later passages that play the same gestures as an earlier one. */
  readonly repeats: readonly { readonly passage: number; readonly of: number }[];
}

/** Passages shorter than this are too short to be a phrase: neither a repeat nor the busiest passage. */
const MIN_PHRASE_NOTES = 3;
/** A closing held note counts for at most this many beats: holding is not speed. */
const MAX_CLOSING_BEATS = 1;

const sounding = (note: Note): number => pitchById(note.pitch).midi + (note.bend ?? 0);
const byCount = (a: Tally, b: Tally): number => b.count - a.count;

/** Measures a song's notes; the same function feeds the built page and the app, so both state the same facts. */
export function songGuide({ notes, tempoBpm, passages, scheme = SWITCH_CONTROLS }: GuideInput): SongGuide | undefined {
  if (!notes.length) return undefined;
  const secondsPerBeat = 60 / tempoBpm;
  const order = notes.map((note, index) => ({ note, index })).sort((a, b) => a.note.startBeat - b.note.startBeat);
  const gesture = (note: Note) => noteInstruction(pitchById(note.pitch).button, note.bend ?? 0, scheme);
  const positionOf = new Map(order.map((item, position) => [item.index, position + 1] as const));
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
    return { label: schemeBendLabel(bend, scheme), count: bent.length, buttons: on };
  }).sort(byCount);

  const low = order.reduce((best, item) => sounding(item.note) < sounding(best.note) ? item : best).note;
  const high = order.reduce((best, item) => sounding(item.note) > sounding(best.note) ? item : best).note;

  let leap: SongGuide['leap'];
  for (let position = 1; position < order.length; position += 1) {
    const { note } = order[position]!;
    const previous = order[position - 1]!.note;
    const semitones = Math.abs(sounding(note) - sounding(previous));
    if (semitones > (leap?.semitones ?? 0)) leap = { semitones, from: gesture(previous), to: gesture(note), note: position + 1 };
  }

  let busiest: SongGuide['busiest'];
  if (passages.length > 1) {
    passages.forEach((indices, passage) => {
      if (indices.length < MIN_PHRASE_NOTES) return;
      const span = indices.map(index => notes[index]!);
      const end = span.at(-1)!;
      const length = (end.startBeat - span[0]!.startBeat + Math.min(end.durationBeats, MAX_CLOSING_BEATS)) * secondsPerBeat;
      const rate = cost(indices) / length;
      if (rate > (busiest?.rate ?? 0)) busiest = { passage: passage + 1, notes: indices.length, seconds: length, rate };
    });
  }

  const keys = passages.map(indices => indices.map(index => gesture(notes[index]!)).join('|'));
  const repeats = keys.flatMap((key, passage) => {
    const of = keys.indexOf(key);
    return of < passage && passages[passage]!.length >= MIN_PHRASE_NOTES ? [{ passage: passage + 1, of: of + 1 }] : [];
  });

  return {
    noteCount: notes.length, passageCount: passages.length,
    spans: passages.map(indices => { const at = indices.map(index => positionOf.get(index)!); return [Math.min(...at), Math.max(...at)] as const; }),
    tempoBpm: Math.round(tempoBpm), seconds,
    buttons: buttons.filter(button => button.count).sort(byCount), unusedButtons: buttons.filter(button => !button.count).map(button => button.label),
    bentCount: notes.filter(note => note.bend).length, bends,
    range: { semitones: sounding(high) - sounding(low), low: gesture(low), high: gesture(high) },
    leap, busiest, repeats,
  };
}

const sentence = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

/** "A", "A and B", "A, B and C". */
function listed(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

type Repeat = SongGuide['repeats'][number];

/** Notes `first` to `last`, as the page names a stretch of the song. */
const notesSpan = ([first, last]: readonly [number, number]): string => first === last ? `note ${first}` : `notes ${first} to ${last}`;

/**
 * Repeats in words, each passage named by the notes it spans: consecutive runs read as one stretch, and passages that all
 * repeat the same one are named together.
 */
export function repeatsText(repeats: readonly Repeat[], spans: SongGuide['spans']): string {
  const runs: Repeat[][] = [];
  for (const repeat of repeats) {
    const run = runs.at(-1);
    const end = run?.at(-1);
    if (run && end && repeat.passage === end.passage + 1 && repeat.of === end.of + 1) run.push(repeat);
    else runs.push([repeat]);
  }
  const stretch = (passages: readonly number[]) => notesSpan([spans[passages[0]! - 1]![0], spans[passages.at(-1)! - 1]![1]]);
  const source = repeats[0]!.of;
  if (runs.length > 1 && runs.every(run => run.length === 1 && run[0]!.of === source)) {
    return `${listed(repeats.map(repeat => stretch([repeat.passage])))} ${runs.length === 2 ? 'both' : 'all'} repeat ${stretch([source])}`;
  }
  const verb = (subject: string) => subject.startsWith('note ') ? 'repeats' : 'repeat';
  return listed(runs.map(run => {
    const subject = stretch(run.map(repeat => repeat.passage));
    return `${subject} ${verb(subject)} ${stretch(run.map(repeat => repeat.of))}`;
  }));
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

/** One measured fact about a song: what it is, then its value. */
export type GuideFact = readonly [label: string, value: string];

/**
 * The guide as a table of facts, in reading order. Only what the notes measure: a row whose fact the song lacks
 * (no bends, no leap, a single passage, no repeated passage) is left out rather than filled.
 */
export function guideFacts(guide: SongGuide): readonly GuideFact[] {
  const { buttons, bends, range, leap, busiest, repeats } = guide;
  const top = buttons[0]!;
  const facts: GuideFact[] = [
    ['Tempo', `${guide.tempoBpm} BPM`],
    ['Length', duration(guide.seconds)],
    ['Buttons used', buttons.map(button => `${button.label} (${button.count})`).join(', ')],
  ];
  if (buttons.length > 1) facts.push(['Most used button', `${top.label}, ${top.count} of ${plural(guide.noteCount, 'note')}`]);
  if (guide.unusedButtons.length) facts.push(['Buttons not used', guide.unusedButtons.join(', ')]);
  facts.push(['Bent notes', guide.bentCount ? `${guide.bentCount} of ${guide.noteCount}` : 'None']);
  if (guide.bentCount) facts.push(['Bends', bends.map(bend => `${bend.label} (${bend.count}, on ${listed(bend.buttons)})`).join(', ')]);
  facts.push(['Range', range.semitones ? `${plural(range.semitones, 'semitone')}, from ${range.low} to ${range.high}` : `One note, ${range.low}`]);
  if (leap) facts.push(['Widest leap', `${plural(leap.semitones, 'semitone')}, from ${leap.from} to ${leap.to}, at ${notesSpan([leap.note - 1, leap.note])}`]);
  if (busiest) facts.push(['Busiest stretch', `${sentence(notesSpan(guide.spans[busiest.passage - 1]!))}, in ${tenths(busiest.seconds)}`]);
  if (repeats.length) facts.push(['Repeated stretches', sentence(repeatsText(repeats, guide.spans))]);
  return facts;
}
