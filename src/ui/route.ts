/**
 * Routes: `#catalog`, `#saved`, `#lesson`, `#free`, `#workshop` and `#settings` on the app root, and the paths
 * `song/<id>/` for a song lesson and `popular/` for the ranking. `#song/<id>` and `#popular` are the earlier forms of those links
 * and still open (the app moves them to their path).
 */
export type Route =
  | { view: 'catalog' | 'saved' | 'popular' | 'lesson' | 'free' | 'workshop' | 'settings' }
  | { view: 'song'; songId: string };

export const APP_VIEWS = ['catalog', 'popular', 'lesson', 'workshop', 'settings'] as const;
export type AppView = typeof APP_VIEWS[number];

/**
 * The views a page holds out of its document until they first show (`ViewHolder.astro`, `mountView`), so every page's
 * text is its own: all but the one it opens on and the lesson, whose pad and staff the script builds as it starts.
 */
export function heldViews(opensOn: AppView): AppView[] {
  return APP_VIEWS.filter(view => view !== opensOn && view !== 'lesson');
}

const SONG_PREFIX = 'song/';
const POPULAR_SEGMENT = 'popular';

function decodeSongId(encoded: string): string | null {
  try { return decodeURIComponent(encoded) || null; }
  catch { return null; }
}

export function parseRoute(hash: string): Route {
  const route = hash.replace(/^#/, '');
  if (route.startsWith(SONG_PREFIX)) {
    const songId = decodeSongId(route.slice(SONG_PREFIX.length));
    return songId ? { view: 'song', songId } : { view: 'catalog' };
  }
  return route === 'saved' || route === 'popular' || route === 'lesson' || route === 'free' || route === 'workshop' || route === 'settings' ? { view: route } : { view: 'catalog' };
}

/** Path of a song lesson under the app base, which ends with a slash. */
export function songPath(base: string, songId: string): string {
  return `${base}${SONG_PREFIX}${encodeURIComponent(songId)}/`;
}

/** Path of the Popular page under the app base, which ends with a slash. */
export function popularPath(base: string): string {
  return `${base}${POPULAR_SEGMENT}/`;
}

/** The route of a page address. A hash that names a route decides over the path; any other hash is an in-page anchor. */
export function parseLocation(base: string, pathname: string, hash: string): Route {
  const named = parseRoute(hash);
  if (named.view !== 'catalog' || hash === '#catalog') return named;
  if (pathname === popularPath(base) || pathname === base + POPULAR_SEGMENT) return { view: 'popular' };
  if (!pathname.startsWith(base + SONG_PREFIX)) return { view: 'catalog' };
  const songId = decodeSongId(pathname.slice(base.length + SONG_PREFIX.length).split('/')[0]!);
  return songId ? { view: 'song', songId } : { view: 'catalog' };
}

/** Absolute link that opens a song directly, without the current query or hash. */
export function shareUrl(pageUrl: string, base: string, songId: string): string {
  return new URL(songPath(base, songId), pageUrl).href;
}

/** A song's name as titles and descriptions say it: with its qualifier, unless the qualifier only repeats "Ocarina of Time". */
export function qualifiedSongName(title: string, qualifier: string): string {
  return 'Ocarina of Time'.toLowerCase().includes(qualifier.toLowerCase()) ? title : `${title} (${qualifier})`;
}

/** Characters a search result shows of a page title. */
export const TITLE_LIMIT = 60;
/** Characters a search result shows of a page description. */
export const DESCRIPTION_LIMIT = 155;

/** The first of `forms`, ordered from fullest to shortest, that fits `limit` characters; undefined when none does. */
export function firstFitting(forms: readonly string[], limit: number): string | undefined {
  return forms.find(form => form.length <= limit);
}

/**
 * Document title of a song lesson, shared by the app and its prerendered page. It reads as people search for a song (its name,
 * then "Ocarina of Time", "tabs", "notes") and drops words until it fits TITLE_LIMIT; `qualifier` tells apart songs that share
 * a title and is left out when the keywords already say it.
 */
export function songDocumentTitle(title: string, qualifier: string): string {
  const named = qualifiedSongName(title, qualifier);
  const forms = [`${named}: Ocarina of Time Tabs & Notes`, `${named}: Ocarina of Time Tabs`, `${named} Ocarina Tabs`];
  return firstFitting(forms, TITLE_LIMIT) ?? forms[1]!;
}
