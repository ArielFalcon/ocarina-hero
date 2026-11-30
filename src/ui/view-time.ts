import { createViewTimer, measuredView, type ViewReport } from '../core/view-time';
import { MAX_BATCH_VIEWS } from '../server/view-time';
import { currentVisit, followSuggestion, takeFollowedSuggestion } from './session-history';
import type { AppView } from './features/state';

const ENDPOINT = '/api/view-time';
/** The Vite dev server has no Functions; only built pages talk to the API. */
const enabled = import.meta.env.PROD;
/** The app's desktop layout breakpoint in styles.css. */
const wide = window.matchMedia('(min-width: 800px)');

const timer = createViewTimer({ now: () => Date.now(), device: () => wide.matches ? 'desktop' : 'mobile', id: () => crypto.randomUUID(), arm: () => currentVisit().arm });
// A suggestion clicked on the previous page of the tab names the song this page opens on.
const followed = enabled ? takeFollowedSuggestion() : null;
if (followed) timer.suggested(followed);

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

if (enabled) {
  document.addEventListener('visibilitychange', () => {
    const visible = document.visibilityState === 'visible';
    timer.setVisible(visible);
    if (!visible) flush();
  });
  window.addEventListener('pagehide', () => { timer.setVisible(false); flush(); });
  window.addEventListener('pageshow', event => { if (event.persisted) timer.setVisible(document.visibilityState === 'visible'); });
  // The app scrolls inside its main region; each view keeps its deepest point.
  const scroller = document.querySelector<HTMLElement>('#main-content');
  scroller?.addEventListener('scroll', () => timer.scrolled(scroller.scrollTop), { passive: true });
}

/** The app now shows this view; called by navigation whenever the view or the lesson's song changes. */
export function viewEntered(view: AppView, songId: string | null): void {
  if (!enabled) return;
  const { kind, key } = measuredView(view, songId);
  timer.enter(kind, key, document.visibilityState === 'visible');
  if (timer.closedCount() >= MAX_BATCH_VIEWS) flush();
}

/** The player chose a suggested song, which loads as its own page; that page reports its view as reached by a suggestion. */
export function suggestionFollowed(songId: string): void {
  if (!enabled) return;
  followSuggestion(measuredView('lesson', songId).key);
}
