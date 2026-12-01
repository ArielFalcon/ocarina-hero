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

/** Where the player left the Songbook in this tab: its scroll and its filters, kept in session storage. */
export const SONGBOOK_PLACE_STORAGE = 'ocarina.songbook-place.v1';

export interface SongbookFilters {
  readonly query: string;
  readonly category: SongCategory;
  readonly universe: string;
  readonly difficulty: DifficultyLevel | '';
}

export interface SongbookPlace {
  /** The scroll of `#main-content` without the in-feed ads above it (see `listTopWithoutAds`). */
  readonly top: number;
  readonly filters: SongbookFilters;
}

export function readSongbookPlace(stored: unknown): SongbookPlace | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { top, filters } = stored as Record<string, unknown>;
  if (typeof top !== 'number' || !Number.isFinite(top) || top < 0 || typeof filters !== 'object' || filters === null) return null;
  const { query, category, universe, difficulty } = filters as Record<string, unknown>;
  if (typeof query !== 'string' || typeof category !== 'string' || typeof universe !== 'string') return null;
  if (difficulty !== '' && !(DIFFICULTY_LEVELS as readonly unknown[]).includes(difficulty)) return null;
  return { top: Math.round(top), filters: { query, category: category as SongCategory, universe, difficulty: difficulty as DifficultyLevel | '' } };
}

/** Returning to the Songbook (its link inside a page, the history buttons, a reload) lands where the player left; a fresh visit starts at the top. */
export function restoresSongbookPlace(arrival: Arrival | 'in-page'): boolean {
  return arrival === 'in-page' || arrival === 'back_forward' || arrival === 'reload';
}

/** An in-feed ad slot in the scroller's content: where it starts and how tall it is now (empty slots have no height). */
export interface AdBox {
  readonly top: number;
  readonly height: number;
}

/**
 * The Songbook place without the in-feed ads above `scrollTop`: each page load fills only the slots it reaches, so a
 * place measured with them would land on another song in the next load. `ads` are in list order.
 */
export function listTopWithoutAds(scrollTop: number, ads: readonly AdBox[]): number {
  let top = scrollTop;
  for (const ad of ads) top -= Math.min(ad.height, Math.max(0, scrollTop - ad.top));
  return top;
}

/** The scroll that shows the Songbook place `top` with this page's in-feed ads; a place at a slot lands on the song after it. */
export function listTopWithAds(top: number, ads: readonly AdBox[]): number {
  let scrollTop = top;
  let above = 0;
  for (const ad of ads) {
    if (ad.top - above > top) break;
    scrollTop += ad.height;
    above += ad.height;
  }
  return scrollTop;
}
