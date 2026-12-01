/**
 * Song popularity: all-time play counts behind the Songbook's "Most popular" list.
 * Runs in the Pages Function `functions/api/popularity.ts`; storage is the D1 schema in `migrations/`.
 * Only structural types are used so the code also runs under Node tests.
 */
import { empty, readSameOriginJson } from './request';

/** Actions that count as one play each: a quick-player play and a lesson opened. */
export const PLAY_ACTIONS = ['quick-play', 'open'] as const;
export type PopularityAction = typeof PLAY_ACTIONS[number];

/** Rows returned to clients: more than the twenty shown, so songs removed from the catalogue can be skipped. */
export const POPULAR_LIMIT = 30;
export const POPULAR_CACHE_SECONDS = 60;
/** Most songs a `?songs=` query may name: the Songbook's New shelf candidates, bounded so one query stays a small indexed read. */
export const MAX_QUERY_SONGS = 60;
/** Most plays one request may carry, as `{ plays: { [song]: count } }`; it also bounds the D1 rows a request writes. */
export const MAX_BATCH_PLAYS = 5;
const MAX_BODY_BYTES = 512;

export interface Statement {
  bind(...values: unknown[]): Statement;
  run(): Promise<{ meta: { changes: number } }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}
export interface Database { prepare(sql: string): Statement }
export interface PopularityEnv {
  DB?: Database;
  ASSETS?: { fetch(input: string | URL | Request): Promise<Response> };
}
export interface PopularityContext {
  request: Request;
  env: PopularityEnv;
  waitUntil(promise: Promise<unknown>): void;
}
export interface PopularSong { id: string; plays: number }

/** Plays per song from a batch, or from the single `{ song, action }` event that tabs on an older build still send; null when invalid. */
export function parsePlays(body: unknown, songIds: ReadonlySet<string>): Map<string, number> | null {
  if (typeof body !== 'object' || body === null) return null;
  const { plays, song, action } = body as Record<string, unknown>;
  if (plays === undefined) {
    if (typeof song !== 'string' || !songIds.has(song)) return null;
    if (typeof action !== 'string' || !(PLAY_ACTIONS as readonly string[]).includes(action)) return null;
    return new Map([[song, 1]]);
  }
  if (typeof plays !== 'object' || plays === null || Array.isArray(plays)) return null;
  const entries = Object.entries(plays);
  let total = 0;
  for (const [id, count] of entries) {
    if (!songIds.has(id) || !Number.isInteger(count) || (count as number) < 1) return null;
    total += count as number;
  }
  if (total === 0 || total > MAX_BATCH_PLAYS) return null;
  return new Map(entries as [string, number][]);
}

/** One upsert for the whole batch; each song writes two rows, its own and its ranking index entry. */
export async function recordPlays(db: Database, plays: ReadonlyMap<string, number>): Promise<void> {
  const rows = [...plays].map(() => '(?, ?)').join(', ');
  await db.prepare(`INSERT INTO song_popularity (song_id, plays) VALUES ${rows} ON CONFLICT (song_id) DO UPDATE SET plays = plays + excluded.plays`)
    .bind(...[...plays].flat()).run();
}

/** The ranking: all-time plays, most played first; ties keep a stable order by id. */
export async function topSongs(db: Database): Promise<PopularSong[]> {
  const { results } = await db.prepare('SELECT song_id, plays FROM song_popularity ORDER BY plays DESC, song_id LIMIT ?').bind(POPULAR_LIMIT).all<{ song_id: string; plays: number }>();
  return results.map(row => ({ id: row.song_id, plays: row.plays }));
}

/**
 * The songs a `?songs=a,b` query names, limited to the catalogue, deduplicated and sorted so every order of one set shares a
 * cache entry; null when it names none or more than MAX_QUERY_SONGS. Ids the catalogue no longer has are dropped, not refused,
 * so a tab open on an older build still gets an answer.
 */
export function parseSongQuery(value: string, songIds: ReadonlySet<string>): string[] | null {
  const named = [...new Set(value.split(',').map(id => id.trim()).filter(Boolean))];
  if (!named.length || named.length > MAX_QUERY_SONGS) return null;
  return named.filter(id => songIds.has(id)).sort();
}

/** All-time plays of the given songs, most played first; songs never played are absent. */
export async function songPlays(db: Database, ids: readonly string[]): Promise<PopularSong[]> {
  if (!ids.length) return [];
  const { results } = await db.prepare(`SELECT song_id, plays FROM song_popularity WHERE song_id IN (${ids.map(() => '?').join(', ')}) ORDER BY plays DESC, song_id`)
    .bind(...ids).all<{ song_id: string; plays: number }>();
  return results.map(row => ({ id: row.song_id, plays: row.plays }));
}

let songIds: Promise<Set<string>> | null = null;

/** The catalogue ids the build publishes; loaded once per isolate and retried after a failure. The view-time endpoint shares it. */
export async function knownSongs(env: PopularityEnv): Promise<Set<string>> {
  songIds ??= (async () => {
    const response = await env.ASSETS!.fetch('https://assets.local/song-ids.json');
    if (!response.ok) throw new Error(`song-ids.json: ${response.status}`);
    const ids: unknown = await response.json();
    if (!Array.isArray(ids)) throw new Error('song-ids.json: not a list');
    return new Set(ids.filter((id): id is string => typeof id === 'string'));
  })();
  try { return await songIds; } catch (error) { songIds = null; throw error; }
}

/** Test hook: forget the cached catalogue ids. */
export function resetSongIds(): void { songIds = null; }

export async function handlePost(context: PopularityContext): Promise<Response> {
  const { request, env } = context;
  const read = await readSameOriginJson(request, MAX_BODY_BYTES);
  if ('status' in read) return empty(read.status);
  if (!env.DB || !env.ASSETS) return empty(503);
  let ids: Set<string>;
  try { ids = await knownSongs(env); } catch { return empty(503); }
  const plays = parsePlays(read.body, ids);
  if (!plays) return empty(400);
  try { await recordPlays(env.DB, plays); } catch { return empty(503); }
  return empty(204);
}

/** GET: the ranking, or with `?songs=a,b` the plays of those songs; both are cached at the edge for POPULAR_CACHE_SECONDS. */
export async function handleGet(context: PopularityContext, cache: Cache | null = edgeCache()): Promise<Response> {
  const { request, env } = context;
  const query = new URL(request.url).searchParams.get('songs');
  if (query === null) return cachedSongs(context, cache, new URL('/api/popularity', request.url), topSongs);
  if (!env.ASSETS) return empty(503);
  let ids: string[] | null;
  try { ids = parseSongQuery(query, await knownSongs(env)); } catch { return empty(503); }
  if (!ids) return empty(400);
  const key = new URL('/api/popularity', request.url);
  key.searchParams.set('songs', ids.join(','));
  return cachedSongs(context, cache, key, db => songPlays(db, ids));
}

async function cachedSongs(context: PopularityContext, cache: Cache | null, url: URL, read: (db: Database) => Promise<PopularSong[]>): Promise<Response> {
  const key = new Request(url);
  const cached = await cache?.match(key);
  if (cached) return cached;
  if (!context.env.DB) return empty(503);
  let songs: PopularSong[];
  try { songs = await read(context.env.DB); } catch { return empty(503); }
  const response = Response.json({ songs }, { headers: { 'Cache-Control': `public, max-age=${POPULAR_CACHE_SECONDS}` } });
  if (cache) context.waitUntil(cache.put(key, response.clone()).catch(() => {}));
  return response;
}

function edgeCache(): Cache | null {
  return (globalThis.caches as unknown as { default?: Cache } | undefined)?.default ?? null;
}
