import { readCampaignReport } from '../core/campaign';
/**
 * Visible time per view (see `src/core/view-time.ts`), one row per view with its longest reported time.
 * Runs in the Pages Function `functions/api/view-time.ts`; storage is `migrations/0004_view_time.sql`, rekeyed by 0005, with the arm of 0006,
 * the scroll depth of 0007 and the song of 0008.
 */
import { oneOf, type UsageReport } from '../core/usage-counters';
import { BANNER_ARMS, DAY_MS, MAX_VIEW_DEPTH, MAX_VIEW_SECONDS, VIEW_ARMS, VIEW_DEVICES, VIEW_ENTRIES, VIEW_KINDS, VIEW_WIDTH_BANDS, type ViewReport } from '../core/view-time';
import { insertRows, pruneStatement, runBatch } from './d1';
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
    const { view, day, kind, device, entry, seconds, arm, depth, song, widthBand, bannerArm, engaged } = item as Record<string, unknown>;
    if (typeof view !== 'string' || !VIEW_ID.test(view)) return null;
    if (day !== today && day !== today - 1) return null;
    if (!oneOf(VIEW_KINDS, kind) || !oneOf(VIEW_DEVICES, device) || !oneOf(VIEW_ENTRIES, entry)) return null;
    if (!Number.isInteger(seconds) || (seconds as number) < 1 || (seconds as number) > MAX_VIEW_SECONDS) return null;
    if (bannerArm !== undefined && (!oneOf(BANNER_ARMS, bannerArm) || kind !== 'song' || device !== 'mobile' || entry === 'spa')) return null;
    if ((bannerArm === undefined) !== (engaged === undefined) || (engaged !== undefined && typeof engaged !== 'boolean')) return null;
    if (widthBand !== undefined && !oneOf(VIEW_WIDTH_BANDS, widthBand)) return null;
    if (arm !== undefined && !oneOf(VIEW_ARMS, arm)) return null;
    if (depth !== undefined && (!Number.isInteger(depth) || (depth as number) < 0 || (depth as number) > MAX_VIEW_DEPTH)) return null;
    if (song !== undefined && (kind !== 'song' || typeof song !== 'string' || !song)) return null;
    reports.push({ view, day, kind, device, entry, seconds: seconds as number, ...bannerArm !== undefined && { bannerArm }, ...engaged !== undefined && { engaged }, ...widthBand !== undefined && { widthBand }, ...arm !== undefined && { arm }, ...depth !== undefined && { depth: depth as number }, ...song !== undefined && { song } });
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
export function viewStatements(db: Database, reports: readonly ViewReport[], songIds: ReadonlySet<string>): Statement[] {
  return insertRows(db, 'view_time', ['view', 'day', 'kind', 'device', 'entry', 'seconds', 'arm', 'depth', 'song', 'width_band', 'banner_arm', 'engaged'],
    reports.map(report => [report.view, report.day, report.kind, report.device, report.entry, report.seconds, report.arm ?? null, report.depth ?? null,
      report.song !== undefined && songIds.has(report.song) ? report.song : null, report.widthBand ?? null, report.bannerArm ?? null, report.engaged === undefined ? null : Number(report.engaged)]),
    'ON CONFLICT DO UPDATE SET seconds = MAX(seconds, excluded.seconds), depth = MAX(COALESCE(depth, excluded.depth), COALESCE(excluded.depth, depth)), banner_arm = COALESCE(banner_arm, excluded.banner_arm), engaged = MAX(COALESCE(engaged, excluded.engaged), COALESCE(excluded.engaged, engaged))');
}

export async function handlePost(context: PopularityContext, now = Date.now()): Promise<Response> {
  const { request, env } = context;
  const read = await readSameOriginJson(request, MAX_BODY_BYTES);
  if ('status' in read) return empty(read.status);
  if (!env.DB) return empty(503);
  const today = Math.floor(now / DAY_MS);
  if (read.body && typeof read.body === 'object' && 'campaign' in read.body) {
    if (Object.keys(read.body).length !== 1) return empty(400);
    const report = readCampaignReport(read.body.campaign, now);
    if (!report) return empty(400);
    const { day, id, source, campaign, landing, played } = report;
    try {
      await runBatch(env.DB, [
        ...insertRows(env.DB, 'campaign_landings', ['day', 'landing_id', 'source', 'campaign', 'landing', 'played'],
          [[day, id, source, campaign, landing, Number(played)]], 'ON CONFLICT(day, landing_id) DO UPDATE SET played = MAX(played, excluded.played)'),
        pruneStatement(env.DB, 'campaign_landings', ['day', 'landing_id'], today - VIEW_RETENTION_DAYS + 1),
      ]);
    } catch { return empty(503); }
    return empty(204);
  }
  const beacon = parseBeacon(read.body, today);
  if (!beacon) return empty(400);
  const { views, usage } = beacon;
  let songIds: ReadonlySet<string> = new Set();
  if (views.some(report => report.song !== undefined) || usageSongs(usage).length) {
    if (!env.ASSETS) return empty(503);
    try { songIds = await knownSongs(env); } catch { return empty(503); }
  }
  const viewWrites = views.length ? [...viewStatements(env.DB, views, songIds), pruneStatement(env.DB, 'view_time', ['day', 'view'], today - VIEW_RETENTION_DAYS + 1)] : [];
  try {
    await runBatch(env.DB, [...viewWrites, ...usageStatements(env.DB, usage, songIds, today)]);
  } catch {
    return empty(503);
  }
  return empty(204);
}
