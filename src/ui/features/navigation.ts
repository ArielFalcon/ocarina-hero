import type { DemoTrack } from '../../core/demo';
import { parseLocation, popularPath, songDocumentTitle, songPath } from '../route';
import { POPULAR_TITLE } from '../../site/popular';
import { songTitleQualifier, type SongbookEntry } from '../songbook';
import { reportPlay } from '../popularity';
import { viewEntered } from '../view-time';
import { anchorDocument } from '../ads';
import { MOBILE_BANNER } from '../../site/ads';
import { countsAsOpen, documentArrival, readSongbookPlace, restoresSongbookPlace, SONGBOOK_PLACE_STORAGE, type SongbookPlace } from '../arrival';
import { readStored, sessionStore, writeStored } from '../storage';
import { songOpened } from './support';
import { markOpened } from '../progress';
import { APP_BASE, type AppView, state } from './state';
import { must } from './dom';
import { isImporting, loadWorkshopTools, setWorkshopStatus } from './workshop';
import { clearActive, controls, watchGamepads } from './pad';
import { cancelBinding } from './keyboard';
import { renderTab, runDemo, updateLessonHeading } from './staff';
import { saveProgress } from './practice';
import { syncListening } from './listen';
import { stopPlayback } from './playback';
import { catalogue, miniPlayer, refreshPopular, songOpening, trackLoader } from './songbook';

/** The page has shown its first view; until then `state.view` is only the default, not what is on screen (a song page opens on its lesson). */
let viewShown = false;

const songbookOnScreen = (): boolean => viewShown && state.view === 'catalog';

/** Keep where the player leaves the Songbook, for this page and the next ones of the tab (each song is its own page). */
function keepSongbookPlace(): void {
  writeStored(SONGBOOK_PLACE_STORAGE, { anchor: catalogue.place(), filters: catalogue.chosenFilters() } satisfies SongbookPlace, sessionStore() ?? null);
}

/** The place to bring the Songbook back to as it shows: on a return to it, never when it is pressed while already shown. */
function songbookPlaceToRestore(): SongbookPlace | null {
  const arrival = !viewShown ? documentArrival() : state.view !== 'catalog' ? 'in-page' : null;
  if (!arrival || !restoresSongbookPlace(arrival)) return null;
  return readStored(SONGBOOK_PLACE_STORAGE, readSongbookPlace, sessionStore() ?? null).value;
}

/** The view the Settings gear returns to when it is pressed again. */
let settingsReturn: AppView = 'catalog';
let settingsFromAnchorSong = __ADS__ && MOBILE_BANNER.stage === 'anchor' && location.pathname === APP_BASE
  && location.hash === '#settings' && document.referrer.startsWith(location.origin + APP_BASE + 'song/') && history.length > 1;

export function showView(next: AppView, pushHistory = true): void {
  if (anchorDocument() && (next !== 'lesson' || !state.selectedEntry)) {
    const view = next === 'catalog' && catalogue.showingSaved ? 'saved' : next === 'lesson' ? 'free' : next;
    location.assign(view === 'popular' ? popularPath(APP_BASE) : APP_BASE + '#' + view);
    return;
  }
  if (next !== 'settings') settingsFromAnchorSong = false;
  songOpening.cancel();
  if (next === 'settings' && state.view !== 'settings') settingsReturn = state.view;
  cancelBinding();
  const scroller = must('#main-content');
  const returningToCatalog = state.view !== next && next === 'catalog';
  const place = next === 'catalog' ? songbookPlaceToRestore() : null;
  if (songbookOnScreen() && next !== 'catalog') keepSongbookPlace();
  if (next !== 'catalog' && next !== 'popular') miniPlayer.close();
  if (state.view !== next) {
    stopPlayback();
    controls.reset();
    clearActive();
    state.editor?.stopPreview();
    if (state.view === 'workshop' && isImporting()) {
      state.audioLoadVersion++;
      state.importer?.invalidate();
      setWorkshopStatus('Analysis cancelled. Choose Analyze fragment to try again.');
    }
  }
  state.view = next;
  viewEntered(next, state.selectedEntry?.id ?? null);
  if (next === 'workshop') void loadWorkshopTools();
  must('.app').classList.toggle('is-lesson', next === 'lesson');
  must('.app').classList.toggle('is-song-lesson', next === 'lesson' && state.selectedEntry !== null);
  for (const name of ['catalog', 'popular', 'lesson', 'workshop', 'settings'] as const) {
    must(`#${name}-view`).hidden = next !== name;
  }
  syncRoute(pushHistory);
  if (next === 'lesson') updateLessonHeading();
  if (next === 'lesson') watchGamepads();
  if (place) catalogue.restoreFilters(place.filters);
  else if (returningToCatalog) catalogue.refresh();
  if (next === 'catalog' || next === 'popular') refreshPopular();
  document.title = next === 'popular' ? POPULAR_TITLE : next !== 'lesson' || !state.current ? 'Ocarina Hero' : state.selectedEntry ? songDocumentTitle(state.selectedEntry.title, songTitleQualifier(state.selectedEntry)) : `${state.current.title} · Ocarina Hero`;
  if (place) catalogue.showPlace(place.anchor);
  else scroller.scrollTop = 0;
  syncListening();
  viewShown = true;
}

/** Mark the current destination in the navigation and, optionally, record it in the history. */
export function syncRoute(pushHistory: boolean): void {
  const route = state.view === 'lesson' && !state.current ? 'free' : state.view === 'catalog' && catalogue.showingSaved ? 'saved' : state.view;
  for (const link of document.querySelectorAll<HTMLElement>('.app-nav [data-view-link], .settings-link')) {
    if (link.dataset.viewLink === route || state.view === 'lesson' && state.current && link.dataset.viewLink === 'catalog') link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const address = state.view === 'lesson' && state.selectedEntry ? songPath(APP_BASE, state.selectedEntry.id) : state.view === 'popular' ? popularPath(APP_BASE) : `${APP_BASE}#${route}`;
  if (pushHistory && location.pathname + location.hash !== address) history.pushState(null, '', address);
}

/** Opens a song's lesson. Every song is its own page, loaded in this tab, so each open is a page view. */
export function openSong(entry: SongbookEntry): void {
  location.assign(songPath(APP_BASE, entry.id));
}

/**
 * Shows the page's song in the lesson once its notes are in; leaving the lesson first drops a slower load.
 * `countOpen` is false when the history buttons bring the page back: the song was opened already.
 */
function loadSong(entry: SongbookEntry, countOpen: boolean): void {
  const latest = songOpening.begin();
  const begin = (track: DemoTrack): void => {
    if (!latest()) return;
    state.selectedEntry = entry;
    state.practiceMode = false;
    if (countOpen) {
      saveProgress(markOpened(state.progress, entry.id, Date.now()));
      reportPlay(entry.id, 'open');
    }
    songOpened(entry.id);
    runDemo(track);
    showView('lesson', false);
  };
  const ready = trackLoader.cached(entry.id);
  if (ready) { begin(ready); return; }
  trackLoader.load(entry.id).then(begin, error => {
    if (latest()) console.error(`Could not load ${entry.title}`, error);
  });
}

function openFreePlay(): void {
  if (state.current) must<HTMLButtonElement>('#clear').click();
  else { state.practiceMode = false; showView('lesson'); renderTab(); }
}

/** Show the view of the page address: on load, and when the history buttons move between this page's views. */
export function restoreView(): void {
  const route = parseLocation(APP_BASE, location.pathname, location.hash);
  if (route.view === 'song') {
    const entry = catalogue.entries.find(item => item.id === route.songId);
    if (!entry) { history.replaceState(null, '', `${APP_BASE}#catalog`); showView('catalog', false); return; }
    if (entry === state.selectedEntry && state.current) showView('lesson', false);
    else loadSong(entry, viewShown || countsAsOpen(documentArrival()));
    const address = songPath(APP_BASE, entry.id);
    if (location.pathname !== address || location.hash) history.replaceState(null, '', address + location.search);
    return;
  }
  if (anchorDocument()) {
    const target = route.view === 'popular' ? popularPath(APP_BASE) : APP_BASE + '#' + route.view;
    if (location.pathname.startsWith(APP_BASE + 'song/')) location.replace(target);
    else location.reload();
    return;
  }
  if (route.view === 'popular') {
    // The page's own address; an earlier `#popular` link moves to it (a hash cannot be redirected by the server).
    const address = popularPath(APP_BASE);
    if (location.pathname !== address || location.hash) history.replaceState(null, '', address + location.search);
  } else if (location.pathname !== APP_BASE) history.replaceState(null, '', APP_BASE + location.search + location.hash);
  if (route.view === 'free') openFreePlay();
  else if (route.view === 'saved' || route.view === 'catalog') {
    catalogue.showSaved(route.view === 'saved');
    showView('catalog', false);
  } else showView(route.view, false);
}

export function bindNavigation(): void {
  document.addEventListener('click', event => {
    const link = (event.target as Element).closest<HTMLElement>('[data-view-link], .brand');
    if (!link) return;
    event.preventDefault();
    const next = link.dataset.viewLink ?? 'catalog';
    if (next === 'free') openFreePlay();
    else if (next === 'saved') { catalogue.showSaved(true); showView('catalog'); }
    else if (next === 'settings' && state.view === 'settings') {
      if (settingsFromAnchorSong) history.back();
      else showView(settingsReturn);
    }
    else if (['catalog', 'popular', 'lesson', 'workshop', 'settings'].includes(next)) {
      if (next === 'catalog' && link.closest('.app-nav')) catalogue.showSaved(false);
      showView(next as AppView);
    }
  });

  window.addEventListener('popstate', restoreView);
  // A song link leaves the page from the Songbook: keep its place for the way back.
  window.addEventListener('pagehide', () => { if (songbookOnScreen()) keepSongbookPlace(); });

  window.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopPlayback(); miniPlayer.pause(); controls.reset(); clearActive(); state.editor?.stopPreview(); }
    else watchGamepads();
  });
}
