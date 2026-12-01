import type { Progress } from './progress';

/**
 * The Songbook's New shelf: songs that joined the catalogue since this visitor started using the app, most played first.
 * "New" is relative to the visitor, so a first visit shows no shelf (everything is new to them) and a returning player
 * sees only what arrived after they came. A song stops being new once touched (opened or played) or when it falls out of
 * the window: its New tag goes at once, and it leaves the shelf on the next visit, never from under the player's finger.
 */
export const NEW_SONGS_STORAGE = 'ocarina.new-songs.v1';
/** Days a song counts as new after it joined the catalogue. */
export const NEW_SONG_DAYS = 14;
/** Most songs the shelf shows. */
export const NEW_SHELF_LIMIT = 10;

export interface NewSongsState {
  /** Day (YYYY-MM-DD) this visitor started; songs added on or before it are not new to them. */
  readonly since: string;
  /** Newest added day among the songs on the shelf when the visitor hid it; the shelf returns when a later song arrives. */
  readonly hiddenThrough: string | null;
  /** New songs the visitor played without opening; opened songs are already known from their progress. */
  readonly touched: readonly string[];
}

interface Dated { readonly id: string; readonly title: string; readonly added?: string }

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Local calendar day of an instant, as YYYY-MM-DD. */
export function localDay(epochMs: number): string {
  const date = new Date(epochMs);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dayIndex(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year!, month! - 1, date!) / 86_400_000;
}

/** The stored state, or null when it is missing or malformed. */
export function parseNewSongsState(stored: unknown): NewSongsState | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { since, hiddenThrough } = stored as Record<string, unknown>;
  if (typeof since !== 'string' || !DAY.test(since)) return null;
  const { touched } = stored as Record<string, unknown>;
  return {
    since,
    hiddenThrough: typeof hiddenThrough === 'string' && DAY.test(hiddenThrough) ? hiddenThrough : null,
    touched: Array.isArray(touched) ? touched.filter((id): id is string => typeof id === 'string') : [],
  };
}

/** A visitor's first state: a player who opened lessons before this shelf existed counts from the first one, anyone else from now. */
export function firstNewSongsState(progress: Progress, now: number): NewSongsState {
  const opened = Object.values(progress).map(song => song.openedAt).filter(at => at > 0);
  return { since: localDay(opened.length ? Math.min(...opened) : now), hiddenThrough: null, touched: [] };
}

const inWindow = (added: string | undefined, today: string): added is string =>
  added !== undefined && added <= today && dayIndex(today) - dayIndex(added) < NEW_SONG_DAYS;

/** Songs new to this visitor: added after the day they started, within the last NEW_SONG_DAYS days, and never touched. */
export function newSongIds(entries: readonly Dated[], state: NewSongsState, progress: Progress, today: string): Set<string> {
  const touched = new Set(state.touched);
  return new Set(entries.filter(({ id, added }) => inWindow(added, today) && added > state.since
    && !touched.has(id) && !((progress[id]?.openedAt ?? 0) > 0)).map(entry => entry.id));
}

/** Record that the visitor touched a song; only songs that can still be new are kept, so the list stays small. */
export function withTouched(state: NewSongsState, id: string, entries: readonly Dated[], today: string): NewSongsState {
  const current = new Set(entries.filter(entry => inWindow(entry.added, today)).map(entry => entry.id));
  if (!current.has(id) || state.touched.includes(id)) return state;
  return { ...state, touched: [...state.touched.filter(known => current.has(known)), id] };
}

const newestFirst = (a: Dated, b: Dated): number => b.added!.localeCompare(a.added!) || a.title.localeCompare(b.title, 'en');

/**
 * The shelf: the visitor's new songs ranked by all-time plays, ties broken by the newest day and then the title, at most
 * NEW_SHELF_LIMIT. Empty while the visitor has hidden it and no song newer than the hidden ones has arrived.
 */
export function newShelf<T extends Dated>(entries: readonly T[], newIds: ReadonlySet<string>, plays: ReadonlyMap<string, number>, hiddenThrough: string | null): T[] {
  const fresh = entries.filter(entry => newIds.has(entry.id));
  if (hiddenThrough !== null && !fresh.some(entry => entry.added! > hiddenThrough)) return [];
  return fresh.sort((a, b) => (plays.get(b.id) ?? 0) - (plays.get(a.id) ?? 0) || newestFirst(a, b)).slice(0, NEW_SHELF_LIMIT);
}

/** Hide the shelf until a song newer than every current new song arrives. */
export function hideNewShelf(state: NewSongsState, entries: readonly Dated[], newIds: ReadonlySet<string>): NewSongsState {
  const newest = entries.filter(entry => newIds.has(entry.id)).map(entry => entry.added!).sort().at(-1);
  return newest ? { ...state, hiddenThrough: newest } : state;
}

/** The songs whose plays the shelf asks for: the newest candidates up to `limit`, sorted so equal sets make equal requests. */
export function playsQueryIds(entries: readonly Dated[], newIds: ReadonlySet<string>, limit: number): string[] {
  return entries.filter(entry => newIds.has(entry.id)).sort(newestFirst).slice(0, limit).map(entry => entry.id).sort();
}
