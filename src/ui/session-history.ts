import { VISIT_OUTCOMES, type VisitOutcome, type VisitSong } from '../core/suggestions';
import { readHandoff, type PageHandoff } from '../core/usage-counters';
import type { ViewArm } from '../core/view-time';
import type { Progress } from './progress';
import { readStored, sessionStore, writeStored, type StorageLike } from './storage';

/** The visit of this tab, in session storage: it ends with the tab and survives reloads. */
export const VISIT_STORAGE = 'ocarina.visit.v1';
/** Share of visits that keep the old next-song behavior, to measure the suggestions against. */
const CONTROL_SHARE = 0.2;

interface StoredVisit { start: number; seed: number; arm: ViewArm; outcomes: Record<string, VisitOutcome> }

function readVisit(stored: unknown): StoredVisit | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { start, seed, arm, outcomes } = stored as Record<string, unknown>;
  if (!Number.isFinite(start) || !Number.isInteger(seed) || (arm !== 'control' && arm !== 'ranked')) return null;
  if (typeof outcomes !== 'object' || outcomes === null || Array.isArray(outcomes)) return null;
  const known = Object.entries(outcomes).filter((entry): entry is [string, VisitOutcome] => (VISIT_OUTCOMES as readonly unknown[]).includes(entry[1]));
  return { start: start as number, seed: seed as number, arm, outcomes: Object.fromEntries(known) };
}

export interface Visit {
  readonly arm: ViewArm;
  readonly seed: number;
  /** Raise how far the player went with a song; an outcome never goes back down. */
  record(id: string, outcome: VisitOutcome): void;
  /** The songs opened since the visit began, most recent first; the opening times come from the stored progress. */
  songs(progress: Progress): VisitSong[];
}

/** The tab's visit, continued from session storage or begun now; blocked storage keeps it in memory for this page. */
export function createVisit(storage: StorageLike | undefined, now: () => number, random: () => number): Visit {
  const store = storage ?? null;
  const visit = readStored(VISIT_STORAGE, readVisit, store).value
    ?? { start: now(), arm: random() < CONTROL_SHARE ? 'control' : 'ranked', seed: Math.floor(random() * 2 ** 31), outcomes: {} };
  writeStored(VISIT_STORAGE, visit, store);
  return {
    arm: visit.arm,
    seed: visit.seed,
    record(id, outcome) {
      const known = visit.outcomes[id];
      if (known && VISIT_OUTCOMES.indexOf(known) >= VISIT_OUTCOMES.indexOf(outcome)) return;
      visit.outcomes[id] = outcome;
      writeStored(VISIT_STORAGE, visit, store);
    },
    songs(progress) {
      return Object.entries(progress).filter(([, song]) => song.openedAt >= visit.start)
        .sort(([, a], [, b]) => b.openedAt - a.openedAt)
        .map(([id]) => ({ id, outcome: visit.outcomes[id] ?? 'opened' }));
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
