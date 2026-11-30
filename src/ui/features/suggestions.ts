import type { Suggestion, VisitOutcome } from '../../core/suggestions';
import { nextSong } from '../featured';
import { loadPopular, type PopularEntry } from '../popularity';
import { completedIds } from '../progress';
import { currentVisit } from '../session-history';
import { songSuggestions } from '../song-affinity';
import type { SongbookEntry } from '../songbook';
import { nextSongButton, songComplete, state } from './state';
import { must } from './dom';
import { catalogue } from './songbook';

/** The visit shows ranked suggestions; a control visit keeps the old next-song behavior for comparison. */
export function rankedVisit(): boolean {
  return currentVisit().arm === 'ranked';
}

let popular: readonly PopularEntry[] = [];
let popularRequested = false;

/** Fetch the shared ranking once the page is idle; suggestions use it as soon as it arrives. */
export function prefetchPopularity(): void {
  if (popularRequested) return;
  popularRequested = true;
  const fetchRanking = () => void loadPopular().then(list => { popular = list; }, () => {});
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
  if (state.selectedEntry) currentVisit().record(state.selectedEntry.id, outcome);
}

/**
 * At the end of the song: another run and the song to play next, the ranked visit's first suggestion.
 * After Listen the run is "Play again" or "Practice"; after Practice it is "Retry". A control visit
 * keeps the old panel: only after Practice, with the next song of the same difficulty tier.
 */
export function offerNextStep(after: 'listen' | 'practice'): void {
  const entry = state.selectedEntry;
  const ranked = rankedVisit();
  if (!entry || (!ranked && after === 'listen')) return;
  const upcoming = ranked ? lessonSuggestions(1)[0]?.song : nextSong(catalogue.entries, entry.id, completedIds(state.progress));
  nextSongButton.hidden = !upcoming;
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
