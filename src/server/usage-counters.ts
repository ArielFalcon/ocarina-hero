/**
 * Usage counters (see `src/core/usage-counters.ts`), stored by the view-time endpoint in the same D1 batch as the views.
 * Each upsert adds to its row; tables are WITHOUT ROWID, keyed by their natural key from the day, with no secondary index
 * (`migrations/0008_usage_counters.sql`). A request writes one row per counter it carries, and prunes only the tables it
 * wrote, at most MAX_PRUNED_ROWS rows each, by a range of their key.
 *
 * Queries for the analysis (run with `npx wrangler d1 execute ocarina-hero-popularity --remote --command "<query>"`;
 * days are whole days since the epoch, `date(day * 86400, 'unixepoch')` prints one):
 *
 * Suggestion click-through and practice rate by surface, slot and reason, per arm (impressions from the strips seen):
 *   WITH shown AS (SELECT arm, surface, CAST(slot.key AS INTEGER) + 1 AS slot, slot.value AS reason, SUM(shown) AS shown
 *                    FROM suggestion_shown, json_each(suggestion_shown.reasons) AS slot GROUP BY 1, 2, 3, 4),
 *        followed AS (SELECT arm, surface, slot, reason, SUM(clicked) AS clicked, SUM(opened) AS opened, SUM(played) AS played,
 *                       SUM(practiced) AS practiced, SUM(completed) AS completed FROM suggestion_follows GROUP BY 1, 2, 3, 4)
 *   SELECT shown.arm, shown.surface, shown.slot, shown.reason, shown.shown, COALESCE(clicked, 0) AS clicked,
 *          ROUND(100.0 * COALESCE(clicked, 0) / shown.shown, 1) AS ctr_pct,
 *          ROUND(100.0 * opened / NULLIF(clicked, 0), 1) AS opened_pct, ROUND(100.0 * practiced / NULLIF(clicked, 0), 1) AS practiced_pct, ROUND(100.0 * completed / NULLIF(clicked, 0), 1) AS completed_pct
 *     FROM shown LEFT JOIN followed USING (arm, surface, slot, reason) ORDER BY shown.arm, shown.surface, shown.slot, shown.shown DESC;
 *
 * Top song-to-song moves, by how they were chosen:
 *   SELECT from_song, to_song, via, SUM(moves) AS moves FROM song_moves GROUP BY 1, 2, 3 ORDER BY moves DESC LIMIT 50;
 *
 * Songs per visit, and how far visits go, by arm:
 *   SELECT arm, SUM(visits) AS visits, ROUND(1.0 * SUM(song_views) / SUM(visits), 2) AS song_views_per_visit,
 *          ROUND(100.0 * SUM(multi_song) / SUM(visits), 1) AS two_songs_pct, ROUND(1.0 * SUM(played) / SUM(visits), 2) AS played_per_visit,
 *          ROUND(1.0 * SUM(practiced) / SUM(visits), 2) AS practiced_per_visit, ROUND(1.0 * SUM(followed) / SUM(visits), 2) AS followed_per_visit
 *     FROM visit_summary GROUP BY arm;
 */
import {
  MAX_BATCH_FOLLOWS, MAX_BATCH_MOVES, MAX_BATCH_SHOWN, MAX_BATCH_VISITS, MAX_COUNT, MAX_SUGGESTION_SLOTS, MOVE_VIAS, oneOf,
  SUGGESTION_REASONS, SUGGESTION_SURFACES, type FollowCount, type MoveCount, type ShownCount, type UsageReport, type VisitCount,
} from '../core/usage-counters';
import { VISIT_OUTCOMES } from '../core/suggestions';
import { VIEW_ARMS } from '../core/view-time';
import { insertRows, pruneStatement } from './d1';
import type { Database, Statement } from './popularity';

/** Days of counters kept; older rows are deleted as new ones arrive. */
export const USAGE_RETENTION_DAYS = 120;
/** The primary key of each counter table (`migrations/0008_usage_counters.sql`). */
const SHOWN_KEY = ['day', 'arm', 'surface', 'reasons'];
const FOLLOW_KEY = ['day', 'arm', 'from_song', 'to_song', 'surface', 'slot', 'reason'];
const MOVE_KEY = ['day', 'from_song', 'to_song', 'via'];
const VISIT_KEY = ['day', 'arm'];
/** The count fields of a visit row and their columns. */
const VISIT_COUNTS = [['visits', 'visits'], ['songViews', 'song_views'], ['played', 'played'], ['practiced', 'practiced'], ['completed', 'completed'], ['followed', 'followed'], ['multiSong', 'multi_song']] as const;
/** Longest song id accepted before the catalogue check. */
const MAX_SONG_ID = 120;

type Fields = Record<string, unknown>;
const isCount = (value: unknown, min = 0) => Number.isInteger(value) && (value as number) >= min && (value as number) <= MAX_COUNT;
const isSong = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= MAX_SONG_ID;
const isDay = (value: unknown, today: number) => value === today || value === today - 1;

/** The rows of one counter list, or null when the list or any row in it is invalid; absent is no rows. */
function parseList<T>(value: unknown, max: number, parse: (row: Fields) => T | null): T[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) return null;
  const rows: T[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return null;
    const row = parse(item as Fields);
    if (!row) return null;
    rows.push(row);
  }
  return rows;
}

/** The counters of a view-time request body, or null when any of them is invalid. */
export function parseUsage(body: Fields, today: number): UsageReport | null {
  const shown = parseList(body.shown, MAX_BATCH_SHOWN, ({ day, arm, surface, reasons, shown }): ShownCount | null => {
    if (!isDay(day, today) || !oneOf(VIEW_ARMS, arm) || !oneOf(SUGGESTION_SURFACES, surface) || !isCount(shown, 1)) return null;
    if (!Array.isArray(reasons) || !reasons.length || reasons.length > MAX_SUGGESTION_SLOTS || !reasons.every(reason => oneOf(SUGGESTION_REASONS, reason))) return null;
    return { day: day as number, arm, surface, reasons: [...reasons], shown: shown as number };
  });
  const follows = parseList(body.follows, MAX_BATCH_FOLLOWS, (row): FollowCount | null => {
    const { day, arm, from, to, surface, slot, reason, clicked } = row;
    if (!isDay(day, today) || !oneOf(VIEW_ARMS, arm) || !isSong(from) || !isSong(to) || !oneOf(SUGGESTION_SURFACES, surface) || !oneOf(SUGGESTION_REASONS, reason)) return null;
    if (!Number.isInteger(slot) || (slot as number) < 1 || (slot as number) > MAX_SUGGESTION_SLOTS) return null;
    const counts = [clicked, ...VISIT_OUTCOMES.map(outcome => row[outcome])];
    if (!counts.every(count => isCount(count)) || !counts.some(count => (count as number) > 0)) return null;
    const [clicks, ...outcomes] = counts as number[];
    return { day: day as number, arm, from, to, surface, slot: slot as number, reason, clicked: clicks!, ...Object.fromEntries(VISIT_OUTCOMES.map((outcome, index) => [outcome, outcomes[index]!])) } as FollowCount;
  });
  const moves = parseList(body.moves, MAX_BATCH_MOVES, ({ day, from, to, via, moves }): MoveCount | null =>
    isDay(day, today) && isSong(from) && isSong(to) && oneOf(MOVE_VIAS, via) && isCount(moves, 1) ? { day: day as number, from, to, via, moves: moves as number } : null);
  const visits = parseList(body.visits, MAX_BATCH_VISITS, (row): VisitCount | null => {
    if (!isDay(row.day, today) || !oneOf(VIEW_ARMS, row.arm)) return null;
    const counts = VISIT_COUNTS.map(([field]) => row[field]);
    if (!counts.every(count => isCount(count)) || !counts.some(count => (count as number) > 0)) return null;
    return { day: row.day as number, arm: row.arm, ...Object.fromEntries(VISIT_COUNTS.map(([field]) => [field, row[field]])) } as VisitCount;
  });
  if (!shown || !follows || !moves || !visits) return null;
  return { shown, follows, moves, visits };
}

/** The songs the counters name, to check against the catalogue. */
export function usageSongs(usage: UsageReport): string[] {
  return [...usage.follows, ...usage.moves].flatMap(row => [row.from, row.to]);
}

/** Upserts into `table` that add each count column to its row. */
function upsert(db: Database, table: string, keys: readonly string[], counts: readonly string[], rows: readonly unknown[][]): Statement[] {
  return insertRows(db, table, [...keys, ...counts], rows, `ON CONFLICT DO UPDATE SET ${counts.map(column => `${column} = ${column} + excluded.${column}`).join(', ')}`);
}

/**
 * The statements that store the counters: one upsert per counter with rows, then the prune of each table written.
 * Rows naming a song the catalogue does not have (a tab open on an older build) are skipped, so only catalogue ids are kept.
 */
export function usageStatements(db: Database, usage: UsageReport, songIds: ReadonlySet<string>, today: number): Statement[] {
  const known = (row: { from: string; to: string }) => songIds.has(row.from) && songIds.has(row.to);
  const follows = usage.follows.filter(known);
  const moves = usage.moves.filter(known);
  const written: [string, readonly string[], Statement[]][] = [];
  if (usage.shown.length) written.push(['suggestion_shown', SHOWN_KEY, upsert(db, 'suggestion_shown', SHOWN_KEY, ['shown'],
    usage.shown.map(row => [row.day, row.arm, row.surface, JSON.stringify(row.reasons), row.shown]))]);
  if (follows.length) written.push(['suggestion_follows', FOLLOW_KEY, upsert(db, 'suggestion_follows', FOLLOW_KEY, ['clicked', ...VISIT_OUTCOMES],
    follows.map(row => [row.day, row.arm, row.from, row.to, row.surface, row.slot, row.reason, row.clicked, ...VISIT_OUTCOMES.map(outcome => row[outcome])]))]);
  if (moves.length) written.push(['song_moves', MOVE_KEY, upsert(db, 'song_moves', MOVE_KEY, ['moves'],
    moves.map(row => [row.day, row.from, row.to, row.via, row.moves]))]);
  if (usage.visits.length) written.push(['visit_summary', VISIT_KEY, upsert(db, 'visit_summary', VISIT_KEY, VISIT_COUNTS.map(([, column]) => column),
    usage.visits.map(row => [row.day, row.arm, ...VISIT_COUNTS.map(([field]) => row[field])]))]);
  const oldest = today - USAGE_RETENTION_DAYS + 1;
  return [...written.flatMap(([, , statements]) => statements), ...written.map(([table, key]) => pruneStatement(db, table, key, oldest))];
}
