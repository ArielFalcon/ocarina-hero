/**
 * Usage counters that tune the next-song suggestions: where players move from song to song and how. They are totals
 * keyed by day and catalogue ids, never by visitor, session or device. Each page sends its counters with its view-time
 * report (`src/ui/view-time.ts`); storage is `migrations/0008_usage_counters.sql`.
 */

/** How the player chose the song a page load opened: a song suggestion, the Songbook or Popular lists, or another link. */
export const MOVE_VIAS = ['suggestion', 'songbook', 'other'] as const;
export type MoveVia = typeof MOVE_VIAS[number];

/**
 * What the click that leaves a page tells the next page of the tab: the view it opens (`song:<id>` or another view
 * key, see `measuredView`), the song the player left (null from a page without one) and how the destination was chosen.
 */
export interface PageHandoff {
  readonly to: string;
  readonly from: string | null;
  readonly via: MoveVia;
  /** When the click happened, in epoch milliseconds. */
  readonly at: number;
}

const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);

/** A stored handoff, or null when there is none or it is not one this build writes. */
export function readHandoff(stored: unknown): PageHandoff | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { to, from, via, at } = stored as Record<string, unknown>;
  if (typeof to !== 'string' || !to || (from !== null && typeof from !== 'string') || !oneOf(MOVE_VIAS, via) || !Number.isFinite(at)) return null;
  return { to, from, via, at: at as number };
}
