import { arrivalEntry, createViewTimer, measuredView, type ViewReport } from '../core/view-time';
import type { MoveVia } from '../core/usage-counters';
import { MAX_BATCH_VIEWS } from '../server/view-time';
import { documentArrival } from './arrival';
import { parseLocation } from './route';
import { currentVisit, handOff, takeHandoff } from './session-history';
import type { AppView } from './features/state';

const ENDPOINT = '/api/view-time';
/** The Vite dev server has no Functions; only built pages talk to the API. */
const enabled = import.meta.env.PROD;
const BASE = import.meta.env.BASE_URL;
/** The app's desktop layout breakpoint in styles.css. */
const wide = window.matchMedia('(min-width: 800px)');

/** The click that left the previous page of the tab, read once: it says how this page was reached. */
const handoff = enabled ? takeHandoff() : null;
const referrerInternal = (() => {
  try { return !!document.referrer && new URL(document.referrer).origin === location.origin; } catch { return false; }
})();

const timer = createViewTimer({
  now: () => Date.now(),
  device: () => wide.matches ? 'desktop' : 'mobile',
  id: () => crypto.randomUUID(),
  arm: () => currentVisit().arm,
  arrival: key => arrivalEntry(key, { arrival: documentArrival(), handoff, referrerInternal, now: Date.now() }),
});

/** The song this page shows or last showed; the song a player leaves when a link takes them to another page. */
let pageSong: string | null = null;

/** Fire and forget, like plays. */
function send(reports: ViewReport[]): void {
  for (let start = 0; start < reports.length; start += MAX_BATCH_VIEWS) {
    const views = reports.slice(start, start + MAX_BATCH_VIEWS);
    fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ views }), keepalive: true }).catch(() => {});
  }
}

function flush(): void {
  const reports = timer.take();
  if (reports.length > 0) send(reports);
}

/** The player leaves for the page of `songId` (or another app view key), chosen `via`; the next page reads it once. */
export function navigatingTo(songId: string, via: MoveVia): void {
  if (!enabled) return;
  handOff({ to: measuredView('lesson', songId).key, from: pageSong, via, at: Date.now() });
}

/**
 * A plain left click on a link to a song page of the site leaves this page for it: the Songbook and Popular lists,
 * the related songs of an article, the Continue shelf. It runs last, on the window, so links the app handles in place
 * (their default prevented) are no navigation. Suggestions hand off their own click (`suggestionFollowed`).
 */
function linkFollowed(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
  if (!link || link.closest('#up-next') || (link.target && link.target !== '_self')) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin) return;
  const route = parseLocation(BASE, url.pathname, url.hash);
  if (route.view !== 'song') return;
  navigatingTo(route.songId, link.closest('#catalog-view, #popular-view') ? 'songbook' : 'other');
}

if (enabled) {
  document.addEventListener('visibilitychange', () => {
    const visible = document.visibilityState === 'visible';
    timer.setVisible(visible);
    if (!visible) flush();
  });
  window.addEventListener('pagehide', () => { timer.setVisible(false); flush(); });
  window.addEventListener('pageshow', event => { if (event.persisted) timer.setVisible(document.visibilityState === 'visible'); });
  window.addEventListener('click', linkFollowed);
  const scroller = document.querySelector<HTMLElement>('#main-content');
  scroller?.addEventListener('scroll', () => timer.scrolled(scroller.scrollTop), { passive: true });
}

/** The app now shows this view; called by navigation whenever the view or the lesson's song changes. */
export function viewEntered(view: AppView, songId: string | null): void {
  if (!enabled) return;
  const { kind, key } = measuredView(view, songId);
  const song = kind === 'song' ? songId ?? undefined : undefined;
  if (song) pageSong = song;
  timer.enter(kind, key, document.visibilityState === 'visible', song);
  if (timer.closedCount() >= MAX_BATCH_VIEWS) flush();
}

/** The player chose a suggested song, which loads as its own page; that page reports its view as reached by a suggestion. */
export function suggestionFollowed(songId: string): void {
  navigatingTo(songId, 'suggestion');
}
