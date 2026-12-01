/**
 * Visible time per view (see `src/core/view-time.ts`), one row per view with its longest reported time.
 * Runs in the Pages Function `functions/api/view-time.ts`; storage is `migrations/0004_view_time.sql`, rekeyed by 0005, with the arm of 0006,
 * the scroll depth of 0007 and the song of 0008.
 */
import { oneOf, type UsageReport } from '../core/usage-counters';
import { DAY_MS, MAX_VIEW_DEPTH, MAX_VIEW_SECONDS, VIEW_ARMS, VIEW_DEVICES, VIEW_ENTRIES, VIEW_KINDS, type ViewReport } from '../core/view-time';
import { knownSongs, type Database, type PopularityContext, type Statement } from './popularity';
import { empty, readSameOriginJson } from './request';
import { parseUsage, usageSongs, usageStatements } from './usage-counters';

/** Most views one request may carry; it also bounds the rows a request writes. */
export const MAX_BATCH_VIEWS = 20;
/** Days of views kept; older rows are deleted as new ones arrive. */
export const VIEW_RETENTION_DAYS = 35;
/** Twenty views with their songs and a page's counters (`src/core/usage-counters.ts`) stay well under it. */
const MAX_BODY_BYTES = 8192;
const VIEW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The batch's views, or null when the batch or any view in it is invalid. */
export function parseViewReports(body: unknown, today: number): ViewReport[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const { views } = body as Record<string, unknown>;
  if (!Array.isArray(views) || views.length === 0 || views.length > MAX_BATCH_VIEWS) return null;
  const reports: ViewReport[] = [];
  for (const item of views) {
    if (typeof item !== 'object' || item === null) return null;
    const { view, day, kind, device, entry, seconds, arm, depth, song } = item as Record<string, unknown>;
    if (typeof view !== 'string' || !VIEW_ID.test(view)) return null;
    if (day !== today && day !== today - 1) return null;
    if (!oneOf(VIEW_KINDS, kind) || !oneOf(VIEW_DEVICES, device) || !oneOf(VIEW_ENTRIES, entry)) return null;
    if (!Number.isInteger(seconds) || (seconds as number) < 1 || (seconds as number) > MAX_VIEW_SECONDS) return null;
    if (arm !== undefined && !oneOf(VIEW_ARMS, arm)) return null;
    if (depth !== undefined && (!Number.isInteger(depth) || (depth as number) < 0 || (depth as number) > MAX_VIEW_DEPTH)) return null;
    if (song !== undefined && (kind !== 'song' || typeof song !== 'string' || !song)) return null;
    reports.push({ view, day, kind, device, entry, seconds: seconds as number, ...arm !== undefined && { arm }, ...depth !== undefined && { depth: depth as number }, ...song !== undefined && { song } });
  }
  return reports;
}

/** A request's views and counters, or null when any of them is invalid; it carries views, counters or both. */
export function parseBeacon(body: unknown, today: number): { views: ViewReport[]; usage: UsageReport } | null {
  if (typeof body !== 'object' || body === null) return null;
  const usage = parseUsage(body as Record<string, unknown>, today);
  if (!usage) return null;
  const counted = Object.values(usage).some(rows => rows.length > 0);
  const { views } = body as Record<string, unknown>;
  const reports = counted && Array.isArray(views) && views.length === 0 ? [] : parseViewReports(body, today);
  return reports && { views: reports, usage };
}

/**
 * One upsert for the batch: a known view keeps what it was and only its time and depth can grow (a report without depth keeps it).
 * A song the catalogue does not have (a tab open on an older build) is stored as none, so only catalogue ids are kept.
 */
export function viewStatement(db: Database, reports: readonly ViewReport[], songIds: ReadonlySet<string>): Statement {
  const rows = reports.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
  return db.prepare(`INSERT INTO view_time (view, day, kind, device, entry, seconds, arm, depth, song) VALUES ${rows}
    ON CONFLICT DO UPDATE SET seconds = MAX(seconds, excluded.seconds), depth = MAX(COALESCE(depth, excluded.depth), COALESCE(excluded.depth, depth))`)
    .bind(...reports.flatMap(report => [report.view, report.day, report.kind, report.device, report.entry, report.seconds, report.arm ?? null, report.depth ?? null,
      report.song !== undefined && songIds.has(report.song) ? report.song : null]));
}

/** D1 runs a batch as one call and one transaction; the Node test double runs the statements in order. */
type BatchDatabase = Database & { batch?(statements: Statement[]): Promise<unknown> };

async function runBatch(db: BatchDatabase, statements: Statement[]): Promise<void> {
  if (db.batch) { await db.batch(statements); return; }
  for (const statement of statements) await statement.run();
}

export async function handlePost(context: PopularityContext, now = Date.now()): Promise<Response> {
  const { request, env } = context;
  const read = await readSameOriginJson(request, MAX_BODY_BYTES);
  if ('status' in read) return empty(read.status);
  if (!env.DB) return empty(503);
  const today = Math.floor(now / DAY_MS);
  const beacon = parseBeacon(read.body, today);
  if (!beacon) return empty(400);
  const { views, usage } = beacon;
  let songIds: ReadonlySet<string> = new Set();
  if (views.some(report => report.song !== undefined) || usageSongs(usage).length) {
    if (!env.ASSETS) return empty(503);
    try { songIds = await knownSongs(env); } catch { return empty(503); }
  }
  const viewWrites = views.length ? [viewStatement(env.DB, views, songIds), env.DB.prepare('DELETE FROM view_time WHERE day < ?').bind(today - VIEW_RETENTION_DAYS + 1)] : [];
  try {
    await runBatch(env.DB, [...viewWrites, ...usageStatements(env.DB, usage, songIds, today)]);
  } catch {
    return empty(503);
  }
  return empty(204);
}
