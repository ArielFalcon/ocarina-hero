import type { Suggestion, VisitOutcome } from '../../core/suggestions';
import type { SuggestionReasonKind, SuggestionSurface } from '../../core/usage-counters';
import { songCardsHtml } from '../../site/song-article';
import { UP_NEXT_COUNT } from '../../site/song-pages';
import { nextSong } from '../featured';
import { loadPopular, type PopularEntry } from '../popularity';
import { completedIds } from '../progress';
import { currentVisit } from '../session-history';
import { songSuggestions, suggestionLink } from '../song-affinity';
import { outcomeReached, suggestionFollowed, suggestionsSeen, suggestionsShowing } from '../view-time';
import type { SongbookEntry } from '../songbook';
import { APP_BASE, nextSongButton, songComplete, state } from './state';
import { must } from './dom';
import { catalogue } from './songbook';

/** The visit shows ranked suggestions; a control visit keeps the old next-song behavior for comparison. */
export function rankedVisit(): boolean {
  return currentVisit().arm === 'ranked';
}

let popular: readonly PopularEntry[] = [];
let popularRequested = false;

/** Fetch the shared ranking once the page is idle; suggestions use it as soon as it arrives. */
function prefetchPopularity(): void {
  if (popularRequested) return;
  popularRequested = true;
  const fetchRanking = () => void loadPopular().then(list => { popular = list; refreshUpNext(); });
  if ('requestIdleCallback' in window) window.requestIdleCallback(fetchRanking, { timeout: 4000 });
  else setTimeout(fetchRanking, 1500);
}

/** Ranked songs to play after the lesson's song. */
export function lessonSuggestions(count = 3): Suggestion<SongbookEntry>[] {
  if (!state.selectedEntry) return [];
  prefetchPopularity();
  const visit = currentVisit();
  return songSuggestions(catalogue.entries, {
    currentId: state.selectedEntry.id,
    visit: visit.songs(state.progress),
    history: state.progress,
    saved: new Set(catalogue.savedIds()),
    popular,
    today: new Date(),
    seed: visit.seed,
  }, count);
}

/** How far the player went with the lesson's song in this visit. */
export function recordOutcome(outcome: VisitOutcome): void {
  if (!state.selectedEntry) return;
  currentVisit().record(state.selectedEntry.id, outcome);
  outcomeReached(state.selectedEntry.id, outcome);
}

interface ShownPick { surface: SuggestionSurface; slot: number; reason: SuggestionReasonKind }
/** The song the Next button offers, and where and why. */
let nextPick: ShownPick & { song: string } | null = null;
/** The Up next cards as they show now, by song. */
let upNextPicks = new Map<string, ShownPick>();

/**
 * At the end of the song: another run and the song to play next, the ranked visit's first suggestion.
 * After Listen the run is "Play again" or "Practice"; after Practice it is "Retry". A control visit
 * keeps the old panel: only after Practice, with the next song of the same difficulty tier.
 */
export function offerNextStep(after: 'listen' | 'practice'): void {
  const entry = state.selectedEntry;
  const ranked = rankedVisit();
  if (!entry || (!ranked && after === 'listen')) return;
  const pick = ranked ? lessonSuggestions(1)[0] : undefined;
  const upcoming = ranked ? pick?.song : nextSong(catalogue.entries, entry.id, completedIds(state.progress));
  nextSongButton.hidden = !upcoming;
  nextPick = upcoming ? { surface: ranked ? 'next' : 'next-tier', slot: 1, reason: pick?.reason.kind ?? 'tier', song: upcoming.id } : null;
  if (nextPick) {
    suggestionsShowing(nextPick.surface, [nextPick.reason]);
    suggestionsSeen(nextPick.surface);
  }
  if (upcoming) {
    nextSongButton.querySelector('.stitched-label')!.textContent = ranked ? `Next: ${upcoming.title}` : upcoming.title;
    nextSongButton.setAttribute('aria-label', `Next song: ${upcoming.title}`);
    nextSongButton.dataset.song = upcoming.id;
  }
  must('#practice-again').hidden = after !== 'practice';
  must('#listen-again').hidden = after !== 'listen';
  must('#practice-from-listen').hidden = after !== 'listen';
  songComplete.hidden = false;
}

const upNext = must('#up-next');
const upNextCards = must('#up-next-cards');
let upNextSong: string | null = null;
/** Once the strip has been on screen, or the player reaches for it (pointer, touch or focus), its cards stay where they are. */
let upNextHeld = false;
let upNextOnScreen = false;
let upNextHtml = '';

function fillUpNext(): void {
  const picks = lessonSuggestions(UP_NEXT_COUNT);
  const html = songCardsHtml(picks.map(pick => suggestionLink(pick, catalogue.entries)), APP_BASE);
  if (html === upNextHtml) return;
  upNextHtml = html;
  upNextCards.innerHTML = html;
  upNextPicks = new Map(picks.map((pick, index) => [pick.song.id, { surface: 'up-next', slot: index + 1, reason: pick.reason.kind }]));
  suggestionsShowing('up-next', picks.map(pick => pick.reason.kind));
}

/** The player follows an Up next card to its song's page. */
export function upNextFollowed(songId: string): void {
  suggestionFollowed(songId, upNextPicks.get(songId));
}

/** The player follows the Next button to its song's page. */
export function nextFollowed(songId: string): void {
  suggestionFollowed(songId, nextPick?.song === songId ? nextPick : undefined);
}

/** The Up next strip of a ranked visit's song lesson, ranked again whenever another song opens. */
export function renderUpNext(): void {
  const entry = state.selectedEntry;
  upNext.hidden = !entry || !state.current || !rankedVisit();
  if (upNext.hidden || !entry || entry.id === upNextSong) return;
  upNextSong = entry.id;
  fillUpNext();
  upNextHeld = upNextOnScreen;
}

/** New information (the shared ranking) re-ranks the strip until it is seen or the player reaches for it. */
function refreshUpNext(): void {
  if (!upNext.hidden && !upNextHeld) fillUpNext();
}

for (const type of ['pointerover', 'touchstart', 'focusin'] as const) upNext.addEventListener(type, () => { upNextHeld = true; }, { passive: true });

/** The strip is seen once half of it is on screen: the arrangement seen is the one counted and the one clicked. */
function upNextShown(onScreen: boolean): void {
  upNextOnScreen = onScreen;
  if (!onScreen) return;
  upNextHeld = true;
  suggestionsSeen('up-next');
}

if ('IntersectionObserver' in window) new IntersectionObserver(entries => upNextShown(entries.some(entry => entry.isIntersecting)), { threshold: 0.5 }).observe(upNext);
else upNextShown(true);
