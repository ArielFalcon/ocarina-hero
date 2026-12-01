import { DIFFICULTY_LEVELS, type DifficultyLevel } from '../core/difficulty';
import type { SongCategory } from './songbook';

/**
 * How this page was reached (the Navigation Timing type). Every song is its own page, so the history buttons
 * and a reload bring back a page the player already saw, often from the browser's back-forward cache.
 */
export type Arrival = 'navigate' | 'reload' | 'back_forward' | 'prerender';

export function documentArrival(): Arrival {
  return (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? 'navigate';
}

/** A song page reached again with the history buttons shows a song already opened; only other arrivals open it again. */
export function countsAsOpen(arrival: Arrival): boolean {
  return arrival !== 'back_forward';
}

/** Where the player left the Songbook in this tab: its place in the list and its filters, kept in session storage. */
export const SONGBOOK_PLACE_STORAGE = 'ocarina.songbook-place.v2';

export interface SongbookFilters {
  readonly query: string;
  readonly category: SongCategory;
  readonly universe: string;
  readonly difficulty: DifficultyLevel | '';
}

/**
 * A place in the Songbook list: the first song row showing at the top of the scroller and how far the list is scrolled
 * past that row's top. The blocks above it measure differently in the next page load (rows not drawn yet take an
 * estimated height, ad slots fill only when reached, a Continue shelf appears), so a pixel scroll would land on another
 * song. A song can be listed twice (a shelf and the full list): `fromEnd` counts its later copies.
 */
export interface SongbookAnchor {
  readonly song: string;
  readonly fromEnd: number;
  readonly offset: number;
}

export interface SongbookPlace {
  /** Null is the top of the Songbook. */
  readonly anchor: SongbookAnchor | null;
  readonly filters: SongbookFilters;
}

function readAnchor(stored: unknown): SongbookAnchor | null | undefined {
  if (stored === null) return null;
  if (typeof stored !== 'object') return undefined;
  const { song, fromEnd, offset } = stored as Record<string, unknown>;
  if (typeof song !== 'string' || !song || !Number.isInteger(fromEnd) || (fromEnd as number) < 0 || typeof offset !== 'number' || !Number.isFinite(offset)) return undefined;
  return { song, fromEnd: fromEnd as number, offset: Math.round(offset) };
}

export function readSongbookPlace(stored: unknown): SongbookPlace | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { anchor: storedAnchor, filters } = stored as Record<string, unknown>;
  const anchor = readAnchor(storedAnchor);
  if (anchor === undefined || typeof filters !== 'object' || filters === null) return null;
  const { query, category, universe, difficulty } = filters as Record<string, unknown>;
  if (typeof query !== 'string' || typeof category !== 'string' || typeof universe !== 'string') return null;
  if (difficulty !== '' && !(DIFFICULTY_LEVELS as readonly unknown[]).includes(difficulty)) return null;
  return { anchor, filters: { query, category: category as SongCategory, universe, difficulty: difficulty as DifficultyLevel | '' } };
}

/** Returning to the Songbook (its link inside a page, the history buttons, a reload) lands where the player left; a fresh visit starts at the top. */
export function restoresSongbookPlace(arrival: Arrival | 'in-page'): boolean {
  return arrival === 'in-page' || arrival === 'back_forward' || arrival === 'reload';
}

/** A song row of the list as it shows now, in viewport coordinates. */
export interface RowBox {
  readonly song: string;
  readonly top: number;
  readonly bottom: number;
}

/** The Songbook list as it shows now: the scroller's scroll and visible top edge, and its song rows in list order. */
export interface ListView {
  readonly scrollTop: number;
  readonly edge: number;
  readonly rows: readonly RowBox[];
}

export function songbookAnchor({ scrollTop, edge, rows }: ListView): SongbookAnchor | null {
  const index = scrollTop > 0 ? rows.findIndex(row => row.bottom > edge) : -1;
  const row = rows[index];
  if (!row) return null;
  return { song: row.song, fromEnd: rows.slice(index + 1).filter(later => later.song === row.song).length, offset: Math.round(edge - row.top) };
}

/** The scroll that brings `anchor` back; the top when it is null or its song is no longer listed. */
export function anchoredScrollTop(anchor: SongbookAnchor | null, { scrollTop, edge, rows }: ListView): number {
  if (!anchor) return 0;
  const copies = rows.filter(row => row.song === anchor.song);
  const row = copies[copies.length - 1 - anchor.fromEnd] ?? copies.at(-1);
  return row ? scrollTop + row.top - edge + anchor.offset : 0;
}
