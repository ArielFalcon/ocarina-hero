/**
 * Visible time per view (see `src/core/view-time.ts`), one row per view with its longest reported time.
 * Runs in the Pages Function `functions/api/view-time.ts`; storage is `migrations/0004_view_time.sql`, rekeyed by 0005, with the arm of 0006
 * and the scroll depth of 0007.
 */
import { DAY_MS, MAX_VIEW_DEPTH, MAX_VIEW_SECONDS, VIEW_ARMS, VIEW_DEVICES, VIEW_ENTRIES, VIEW_KINDS, type ViewReport } from '../core/view-time';
import type { Database, PopularityContext } from './popularity';
import { empty, readSameOriginJson } from './request';

/** Most views one request may carry; it also bounds the rows a request writes. */
export const MAX_BATCH_VIEWS = 20;
/** Days of views kept; older rows are deleted as new ones arrive. */
export const VIEW_RETENTION_DAYS = 35;
const MAX_BODY_BYTES = 4096;
const VIEW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);

/** The batch's views, or null when the batch or any view in it is invalid. */
export function parseViewReports(body: unknown, today: number): ViewReport[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const { views } = body as Record<string, unknown>;
  if (!Array.isArray(views) || views.length === 0 || views.length > MAX_BATCH_VIEWS) return null;
  const reports: ViewReport[] = [];
  for (const item of views) {
    if (typeof item !== 'object' || item === null) return null;
    const { view, day, kind, device, entry, seconds, arm, depth } = item as Record<string, unknown>;
    if (typeof view !== 'string' || !VIEW_ID.test(view)) return null;
    if (day !== today && day !== today - 1) return null;
    if (!oneOf(VIEW_KINDS, kind) || !oneOf(VIEW_DEVICES, device) || !oneOf(VIEW_ENTRIES, entry)) return null;
    if (!Number.isInteger(seconds) || (seconds as number) < 1 || (seconds as number) > MAX_VIEW_SECONDS) return null;
    if (arm !== undefined && !oneOf(VIEW_ARMS, arm)) return null;
    if (depth !== undefined && (!Number.isInteger(depth) || (depth as number) < 0 || (depth as number) > MAX_VIEW_DEPTH)) return null;
    reports.push({ view, day, kind, device, entry, seconds: seconds as number, ...arm !== undefined && { arm }, ...depth !== undefined && { depth: depth as number } });
  }
  return reports;
}

/** One upsert for the batch: a known view keeps what it was and only its time and depth can grow (a report without depth keeps it). */
export async function recordViews(db: Database, reports: readonly ViewReport[]): Promise<void> {
  const rows = reports.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
  await db.prepare(`INSERT INTO view_time (view, day, kind, device, entry, seconds, arm, depth) VALUES ${rows}
    ON CONFLICT DO UPDATE SET seconds = MAX(seconds, excluded.seconds), depth = MAX(COALESCE(depth, excluded.depth), COALESCE(excluded.depth, depth))`)
    .bind(...reports.flatMap(report => [report.view, report.day, report.kind, report.device, report.entry, report.seconds, report.arm ?? null, report.depth ?? null])).run();
}

export async function handlePost(context: PopularityContext, now = Date.now()): Promise<Response> {
  const { request, env } = context;
  const read = await readSameOriginJson(request, MAX_BODY_BYTES);
  if ('status' in read) return empty(read.status);
  if (!env.DB) return empty(503);
  const today = Math.floor(now / DAY_MS);
  const reports = parseViewReports(read.body, today);
  if (!reports) return empty(400);
  try {
    await recordViews(env.DB, reports);
    await env.DB.prepare('DELETE FROM view_time WHERE day < ?').bind(today - VIEW_RETENTION_DAYS + 1).run();
  } catch {
    return empty(503);
  }
  return empty(204);
}
