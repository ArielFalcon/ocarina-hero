import type { VisitOutcome } from '../core/suggestions';
import { beaconBodies, createUsageLog, type FollowedSuggestion, type MoveVia, type SuggestionReasonKind, type SuggestionSurface } from '../core/usage-counters';
import { arrivalEntry, BANNER_ARMS, createViewTimer, DAY_MS, handoffFor, measuredView, songOfView, widthBand } from '../core/view-time';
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
const extraWide = window.matchMedia('(min-width: 1100px)');

/** The click that left the previous page of the tab, read once: it says how this page was reached. */
const handoff = enabled ? takeHandoff() : null;
const referrerInternal = (() => {
  try { return !!document.referrer && new URL(document.referrer).origin === location.origin; } catch { return false; }
})();

const usage = createUsageLog({ now: () => Date.now(), arm: () => currentVisit().arm });
const timer = createViewTimer({
  now: () => Date.now(),
  device: () => wide.matches ? 'desktop' : 'mobile',
  widthBand: () => widthBand(wide.matches, extraWide.matches),
  id: () => crypto.randomUUID(),
  bannerArm: () => BANNER_ARMS.find(arm => arm === document.documentElement.dataset.mobileBanner),
  arm: () => currentVisit().arm,
  arrival: key => {
    const facts = { arrival: documentArrival(), handoff, referrerInternal, now: Date.now() };
    const matched = handoffFor(key, facts);
    if (matched) usage.arrived(matched, songOfView(key));
    return arrivalEntry(key, facts);
  },
});

/** The song this page shows or last showed; the song a player leaves when a link takes them to another page. */
let pageSong: string | null = null;

/** The views and counters that grew since the last report, in one request (more only past a batch cap); fire and forget, like plays. */
function flush(): void {
  for (const body of beaconBodies(timer.take(), usage.take(currentVisit().summary()), MAX_BATCH_VIEWS)) {
    fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
  }
}

/** The player leaves for the page of `songId`, chosen `via`; the next page reads it once. */
export function navigatingTo(songId: string, via: MoveVia, suggestion?: FollowedSuggestion): void {
  if (!enabled) return;
  handOff({ to: measuredView('lesson', songId).key, from: pageSong, via, at: Date.now(), ...suggestion && { suggestion } });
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
  if (song) {
    pageSong = song;
    currentVisit().record(song, 'opened');
  }
  if (timer.enter(kind, key, document.visibilityState === 'visible', song) && song) usage.songViewed();
  if (timer.closedCount() >= MAX_BATCH_VIEWS) flush();
}

/** A suggestion surface now shows these slots (one reason each); an empty list is nothing shown. */
export function suggestionsShowing(surface: SuggestionSurface, reasons: readonly SuggestionReasonKind[]): void {
  if (enabled) usage.showing(surface, reasons);
}

/** The player has a suggestion surface on screen. */
export function suggestionsSeen(surface: SuggestionSurface): void {
  if (enabled) usage.seen(surface);
}

/**
 * The player chose a suggested song, which loads as its own page: the click counts for the suggestion, and that page
 * reports its view as reached by it and adds its outcomes to it. Without the slot that showed it, the page is still tagged.
 */
export function suggestionFollowed(songId: string, shown?: { surface: SuggestionSurface; slot: number; reason: SuggestionReasonKind }): void {
  if (!enabled) return;
  const suggestion = shown && pageSong ? { ...shown, day: Math.floor(Date.now() / DAY_MS), arm: currentVisit().arm, from: pageSong, to: songId } : undefined;
  if (suggestion) usage.clicked(suggestion);
  navigatingTo(songId, 'suggestion', suggestion);
}

/** The player went as far as `outcome` with the lesson's song. */
export function outcomeReached(songId: string, outcome: VisitOutcome): void {
  if (enabled) {
    usage.reached(songId, outcome);
    if (outcome !== 'opened') timer.engaged(songId);
  }
}
