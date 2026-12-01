import { VISIT_OUTCOMES, type VisitOutcome, type VisitSong } from '../core/suggestions';
import { readHandoff, type PageHandoff } from '../core/usage-counters';
import type { ViewArm } from '../core/view-time';
import type { Progress } from './progress';
import { readStored, sessionStore, writeStored, type StorageLike } from './storage';

/** The visit of this tab, in session storage: it ends with the tab and survives reloads. */
export const VISIT_STORAGE = 'ocarina.visit.v1';
/** Share of visits that keep the old next-song behavior, to measure the suggestions against. */
const CONTROL_SHARE = 0.2;

/** What the visit has sent of its totals (`summary`): that it began, each song's highest outcome counted, and its second song. */
interface CountedVisit { begun: boolean; songs: Record<string, VisitOutcome>; multiSong: boolean }
interface StoredVisit { start: number; seed: number; arm: ViewArm; outcomes: Record<string, VisitOutcome>; counted: CountedVisit }

const knownOutcomes = (value: unknown): Record<string, VisitOutcome> | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, VisitOutcome] => (VISIT_OUTCOMES as readonly unknown[]).includes(entry[1])));
};

function readVisit(stored: unknown): StoredVisit | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { start, seed, arm, outcomes, counted } = stored as Record<string, unknown>;
  if (!Number.isFinite(start) || !Number.isInteger(seed) || (arm !== 'control' && arm !== 'ranked')) return null;
  const known = knownOutcomes(outcomes);
  if (!known) return null;
  // A visit begun before its totals were measured counts only what happens from now on.
  if (counted === undefined) return { start: start as number, seed: seed as number, arm, outcomes: known, counted: { begun: true, songs: { ...known }, multiSong: Object.keys(known).length >= 2 } };
  const { begun, songs, multiSong } = (typeof counted === 'object' && counted !== null ? counted : {}) as Record<string, unknown>;
  return { start: start as number, seed: seed as number, arm, outcomes: known, counted: { begun: begun === true, songs: knownOutcomes(songs) ?? {}, multiSong: multiSong === true } };
}

/** What a visit adds to its totals since its last summary: songs count once per outcome reached, at least that far. */
export interface VisitSummary { visits: number; played: number; practiced: number; completed: number; multiSong: number }

export interface Visit {
  readonly arm: ViewArm;
  readonly seed: number;
  /** Raise how far the player went with a song; an outcome never goes back down. `opened` adds the song to the visit. */
  record(id: string, outcome: VisitOutcome): void;
  /** The songs opened since the visit began, most recent first; the opening times come from the stored progress. */
  songs(progress: Progress): VisitSong[];
  /** What the visit adds to its totals since the last summary, by any page of the tab; it counts once. */
  summary(): VisitSummary;
}

const reached = (outcome: VisitOutcome | undefined, level: VisitOutcome): boolean => outcome !== undefined && VISIT_OUTCOMES.indexOf(outcome) >= VISIT_OUTCOMES.indexOf(level);

/**
 * The tab's visit, continued from session storage or begun now; blocked storage keeps it in memory for this page.
 * Every page of the tab shares the stored visit, and a page the history buttons bring back may have been changed by
 * a later one, so each change starts from what is stored rather than from what this page last saw.
 */
export function createVisit(storage: StorageLike | undefined, now: () => number, random: () => number): Visit {
  const store = storage ?? null;
  let memory = readStored(VISIT_STORAGE, readVisit, store).value
    ?? { start: now(), arm: random() < CONTROL_SHARE ? 'control' : 'ranked', seed: Math.floor(random() * 2 ** 31), outcomes: {}, counted: { begun: false, songs: {}, multiSong: false } };
  writeStored(VISIT_STORAGE, memory, store);
  const current = (): StoredVisit => {
    const { value, readable } = readStored(VISIT_STORAGE, readVisit, store);
    if (readable && value && value.start === memory.start && value.seed === memory.seed) memory = value;
    return memory;
  };
  const save = (visit: StoredVisit) => { memory = visit; writeStored(VISIT_STORAGE, visit, store); };
  return {
    arm: memory.arm,
    seed: memory.seed,
    record(id, outcome) {
      const visit = current();
      if (reached(visit.outcomes[id], outcome)) return;
      save({ ...visit, outcomes: { ...visit.outcomes, [id]: outcome } });
    },
    songs(progress) {
      const visit = current();
      return Object.entries(progress).filter(([, song]) => song.openedAt >= visit.start)
        .sort(([, a], [, b]) => b.openedAt - a.openedAt)
        .map(([id]) => ({ id, outcome: visit.outcomes[id] ?? 'opened' }));
    },
    summary() {
      const visit = current();
      const ids = Object.keys(visit.outcomes);
      const grew = (level: VisitOutcome) => ids.filter(id => reached(visit.outcomes[id], level) && !reached(visit.counted.songs[id], level)).length;
      const summary = { visits: visit.counted.begun ? 0 : 1, played: grew('played'), practiced: grew('practiced'), completed: grew('completed'), multiSong: ids.length >= 2 && !visit.counted.multiSong ? 1 : 0 };
      if (Object.values(summary).some(count => count > 0)) save({ ...visit, counted: { begun: true, songs: { ...visit.outcomes }, multiSong: visit.counted.multiSong || ids.length >= 2 } });
      return summary;
    },
  };
}

let tabVisit: Visit | undefined;

/** This tab's visit, begun on first use. */
export function currentVisit(): Visit {
  tabVisit ??= createVisit(sessionStore(), Date.now, Math.random);
  return tabVisit;
}

/** The click that left the previous page of the tab (see `arrivalEntry` in `src/core/view-time.ts`). */
export const PAGE_HANDOFF_STORAGE = 'ocarina.page-handoff.v1';

/** The player leaves this page for another page of the site; the next page of the tab reads it once. */
export function handOff(handoff: PageHandoff, storage: StorageLike | undefined = sessionStore()): void {
  writeStored(PAGE_HANDOFF_STORAGE, handoff, storage ?? null);
}

/** The click that left the previous page, removed as it is read so only one page is tagged by it. */
export function takeHandoff(storage: StorageLike | undefined = sessionStore()): PageHandoff | null {
  const store = storage ?? null;
  const { value, readable } = readStored(PAGE_HANDOFF_STORAGE, stored => stored, store);
  if (readable && value !== null) writeStored(PAGE_HANDOFF_STORAGE, null, store);
  return readHandoff(value);
}
