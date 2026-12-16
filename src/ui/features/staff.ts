import type { DemoTrack } from '../../core/demo';
import type { Arrangement } from '../../core/ir';
import { pitchById } from '../../core/pitches';
import type { Projection } from '../../core/project';
import { prepareMelody } from '../../core/prepare';
import { createPassages, FREE_PLAY_TEMPO_BPM, lessonDetails, staffCapacity, staffHasModifiers, staffTransition } from '../lesson';
import { swapStaff, timeNoteThread } from '../staff-motion';
import { songMapHtml, staffClef, staffTokenHtml } from '../staff';
import { threadIcon } from '../thread-icons';
import { instruction, platform, tabInstructions } from '../platform';
import type { SongbookEntry } from '../songbook';
import { songArticleHtml, songIntroHtml } from '../../site/song-article';
import { songGuide } from '../../site/song-guide';
import { songHomeHub } from '../../site/hubs';
import { rankedVisit, renderUpNext } from './suggestions';
import { relatedSongs, songGroups, songPageLinks, type SongGroup, type SongPageLinks } from '../../site/song-pages';
import { APP_BASE, type Source, analysisDownload, bends, bendsInput, fileName, pad, passageSelect, playButton, practiceStatus, preferences, progressTrack, recorded, simplifyInput, songComplete, songHint, state, tab } from './state';
import { must } from './dom';
import { closeAudioEditor, isImporting } from './workshop';
import { renderCombo } from './practice';
import { syncListening } from './listen';
import { syncScene } from './scenes';
import { replay, stopPlayback } from './playback';
import { paintSheet } from './sheet';
import { catalogue, songOpening } from './songbook';

/** The tab line of the song article; absent on pages that open without a song until one is opened. */
let tabText = document.querySelector<HTMLParagraphElement>('#tab-text');

/**
 * A song page arrives showing its song's lesson. While its notes load, the staff, the lesson line and the article keep
 * that markup: free play's would show for a few frames and move the page.
 */
const awaitingSong = (): boolean => state.current === null && songOpening.pending;

/** The whole song in miniature under the staff; a tap opens the whole-song sheet. */
const songMap = must<HTMLButtonElement>('#song-map');
const songMapTrack = must<HTMLSpanElement>('#song-map .song-map-track');

let capacity = 5;
const desktop = window.matchMedia('(min-width: 800px)');

/** Reflow around the current note when the visible staff gains or loses slots. */
export function bindStaff(): void {
  new ResizeObserver(() => {
    if (!tab.clientWidth) return;
    const next = staffCapacity(tab.clientWidth, desktop.matches);
    if (next === capacity) return;
    const anchor = state.activeNote ?? (state.practiceMode ? state.practiceCursor : state.passages[state.passageIndex]?.[0]);
    capacity = next;
    renderTab(anchor);
    renderLessonMeta();
    renderSongArticle();
  }).observe(tab);
}

function currentTabText(): string {
  return state.current ? tabInstructions(recorded, undefined, state.current.tempoBpm, ', ') : '';
}

export function renderTab(anchor?: number): void {
  if (awaitingSong()) return;
  playButton.disabled = isImporting() || recorded.length === 0;
  state.passages = createPassages(recorded, state.current?.tempoBpm ?? FREE_PLAY_TEMPO_BPM, state.current?.phraseStarts, capacity, desktop.matches);
  if (anchor !== undefined) state.passageIndex = Math.max(0, state.passages.findIndex(indices => indices.includes(anchor)));
  if (tabText) tabText.textContent = currentTabText();
  state.passageIndex = Math.max(0, Math.min(state.passageIndex, state.passages.length - 1));
  const modifiers = staffHasModifiers(state.current ? recorded : null);
  tab.classList.toggle('has-modifiers', modifiers);
  bends.hidden = !modifiers;
  passageSelect.disabled = state.passages.length === 0;
  if (recorded.length === 0) {
    delete tab.dataset.notes;
    state.renderedWindow = null;
    passageSelect.replaceChildren(new Option('1 of 1', '0'));
    must<HTMLButtonElement>('#previous-passage').disabled = true;
    must<HTMLButtonElement>('#next-passage').disabled = true;
    tab.innerHTML = `${staffClef()}<p class="empty">Your notes will appear on this staff.</p>`;
    renderSongMap();
    updateProgress();
    return;
  }
  if (passageSelect.options.length !== state.passages.length || passageSelect.options[0]?.text !== `1 of ${state.passages.length}`) {
    passageSelect.replaceChildren(...state.passages.map((_, index) => new Option(`${index + 1} of ${state.passages.length}`, String(index))));
  }
  passageSelect.value = String(state.passageIndex);
  must<HTMLButtonElement>('#previous-passage').disabled = state.passageIndex === 0;
  must<HTMLButtonElement>('#next-passage').disabled = state.passageIndex === state.passages.length - 1;
  const indices = state.passages[state.passageIndex]!;
  const signature = notesSignature(indices);
  if (tab.dataset.notes !== signature) {
    const focused = tab.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.noteIndex : undefined;
    const nextWindow = { song: state.songArrangement, indices };
    swapStaff(tab, staffTransition(state.renderedWindow, nextWindow), () => { tab.innerHTML = staffClef() + indices.map((index, slot) => {
    const expected = state.practiceMode && !state.isPlaying && state.practiceCursor === index;
    const classes = [state.activeNote === index && 'is-playing', expected && 'is-expected', state.practiceMode && index < state.practiceCursor && 'is-played'].filter(Boolean).join(' ');
    return staffTokenHtml(recorded[index]!, index, slot, indices.length, classes, state.activeNote === index || expected);
    }).join(''); });
    state.renderedWindow = nextWindow;
    tab.dataset.notes = signature;
    if (focused !== undefined) {
      (tab.querySelector<HTMLButtonElement>(`[data-note-index="${focused}"]`) ?? tab.querySelector<HTMLButtonElement>('.tok'))?.focus({ preventScroll: true });
    }
  }
  paintNotes(tab);
  renderSongMap();
  paintSheet();
  updateProgress();
}

export function notesSignature(indices: readonly number[]): string {
  return indices.map(index => `${index}:${recorded[index]!.pitch}:${recorded[index]!.bend ?? 0}`).join('|');
}

/**
 * Give every drawn note its playing, expected and played state. The whole-song sheet passes the current passage, whose
 * notes it marks so the player sees where the lesson staff is.
 */
export function paintNotes(root: ParentNode, passage?: readonly number[]): void {
  for (const token of root.querySelectorAll<HTMLElement>('[data-note-index]')) {
    const index = Number(token.dataset.noteIndex);
    const expected = state.practiceMode && !state.isPlaying && state.practiceCursor === index;
    token.classList.toggle('is-playing', state.activeNote === index);
    token.classList.toggle('is-expected', expected);
    token.classList.toggle('is-played', state.practiceMode && index < state.practiceCursor);
    token.classList.toggle('is-past', !state.practiceMode && state.activeNote !== null && index < state.activeNote);
    if (passage) token.classList.toggle('is-in-passage', passage.includes(index));
    timeNoteThread(token, state.activeNote === index, (recorded[index]!.durationBeats || 1) * state.playbackBeatMs);
    if (state.activeNote === index || expected) token.setAttribute('aria-current', 'true');
    else token.removeAttribute('aria-current');
  }
}

/** The minimap follows the lesson live: the current passage is framed, sung notes are filled and the sounding or expected note stands out. */
function renderSongMap(): void {
  songMap.hidden = state.current === null || recorded.length === 0;
  if (songMap.hidden) return;
  const signature = state.passages.map(notesSignature).join('/');
  if (songMapTrack.dataset.notes !== signature) {
    songMapTrack.innerHTML = songMapHtml(recorded, state.passages);
    songMapTrack.dataset.notes = signature;
  }
  songMapTrack.querySelectorAll('.map-passage').forEach((segment, passage) => segment.classList.toggle('is-current', passage === state.passageIndex));
  const position = state.practiceMode ? state.practiceCursor : state.playbackCursor;
  const now = state.practiceMode && !state.isPlaying ? state.practiceCursor : state.activeNote;
  for (const note of songMapTrack.querySelectorAll<HTMLElement>('[data-map-note]')) {
    const index = Number(note.dataset.mapNote);
    note.classList.toggle('is-done', index < position);
    note.classList.toggle('is-now', index === now);
  }
}

function arrangementLabel(projection: Projection): string {
  const percent = Math.round(projection.confidence * 100);
  const shift = projection.transpositionSemitones;
  return `${percent}% arrangement fit · transposition ${shift > 0 ? '+' : ''}${shift} semitones · ${projection.shiftedNotes}/${projection.notes.length} notes moved · ${projection.bentNotes} bent`;
}

function show(arrangement: Arrangement, label: string, play = false): void {
  state.songArrangement = arrangement;
  songComplete.hidden = true;
  state.practiceCursor = 0;
  state.combo = { streak: 0, best: 0 };
  state.playbackCursor = 0;
  state.passageIndex = 0;
  state.activeNote = null;
  recorded.length = 0;
  recorded.push(...arrangement.notes);
  renderTab();
  if (play) void replay();
  songHint.textContent = label;
  updateLessonHeading();
}

export function renderSource(source: Source, play = false): void {
  if (isImporting()) return;
  stopPlayback();
  state.current = source;
  analysisDownload.disabled = !source.analysis;

  const fixed = source.fixedNotes !== undefined;
  simplifyInput.disabled = fixed || !!source.preserveTiming;
  simplifyInput.title = fixed ? 'Fixed arrangements preserve their notes and timing.' : source.preserveTiming ? 'Audio preserves detected notes and timing.' : '';
  bendsInput.disabled = fixed;
  bendsInput.title = fixed ? 'Fixed arrangements preserve their notes and timing.' : '';
  const prepared = prepareMelody(source, {
    simplify: preferences.get().simplify,
    maxBend: preferences.get().bends ? 2 : 0,
    tuning: platform().tuning,
  });

  const removed = prepared.removed ? ` · ${prepared.removed} ornaments removed` : '';
  const label = prepared.projection
    ? `${source.subtitle}${removed} · ${arrangementLabel(prepared.projection)}`
    : source.subtitle;

  show(
    { title: source.title, tempoBpm: source.tempoBpm, notes: prepared.notes },
    label,
    play,
  );
}

export function runDemo(demo: DemoTrack): void {
  closeAudioEditor();
  fileName.textContent = demo.title;
  stopPlayback();
  renderSource({
    title: demo.title,
    subtitle: demo.subtitle,
    tempoBpm: demo.tempoBpm,
    beatsPerBar: demo.beatsPerBar ?? 4,
    melody: demo.melody,
    fixedNotes: demo.fixedNotes,
    phraseStarts: demo.phraseStarts,
  });
}

export function updateProgress(): void {
  const progressBar = must<HTMLProgressElement>('#progress');
  const position = Math.min(recorded.length, state.practiceMode ? state.practiceCursor : state.playbackCursor);
  progressBar.max = Math.max(1, recorded.length);
  progressBar.value = position;
  progressTrack.style.setProperty('--progress-ratio', String(position / Math.max(1, recorded.length)));
  must('#song-progress').hidden = state.current === null || recorded.length === 0;
  must('#progress-label').textContent = `${position} / ${recorded.length} notes`;
  must('#progress-percent').textContent = `${Math.round(position / Math.max(1, recorded.length) * 100)}%`;
  must('#progress-caption').textContent = state.practiceMode ? 'Practice progress' : 'Song progress';
  if (!state.practiceMode) renderCombo();
  const expected = state.practiceMode && !state.isPlaying ? recorded[state.practiceCursor] : undefined;
  for (const key of pad.querySelectorAll<HTMLElement>('[data-button]')) {
    key.classList.toggle('is-expected', !!expected && key.dataset.button === pitchById(expected.pitch).button);
  }
  for (const key of bends.querySelectorAll<HTMLElement>('[data-bend]')) {
    key.classList.toggle('is-expected', !!expected?.bend && Number(key.dataset.bend) === expected.bend);
  }
}

export function renderLessonMeta(): void {
  if (awaitingSong()) return;
  const songProgress = state.selectedEntry ? state.progress[state.selectedEntry.id] : undefined;
  must('#lesson-meta').textContent = state.current
    ? [...lessonDetails(state.selectedEntry?.version, recorded.length, state.passages.length), songProgress?.completed && 'Completed', songProgress && songProgress.bestCombo > 1 && `Best combo ×${songProgress.bestCombo}`].filter(Boolean).join(' · ')
    : 'Make a little music.';
}

let songGroupsCache: { entries: readonly SongbookEntry[]; groups: SongGroup[] } | undefined;
type ArticleLinks = Pick<SongPageLinks, 'related' | 'alsoLike' | 'home'>;
let pageLinksCache: { entries: readonly SongbookEntry[]; id: string; links: ArticleLinks } | undefined;

/** The songs the article links: what the song's page links in a ranked visit, the other songs of its universe by name in a control one. */
function articleLinks(entry: SongbookEntry): ArticleLinks {
  if (!rankedVisit()) {
    if (songGroupsCache?.entries !== catalogue.entries) songGroupsCache = { entries: catalogue.entries, groups: songGroups(catalogue.entries) };
    return { related: relatedSongs(songGroupsCache.groups, entry), alsoLike: [], home: songHomeHub(catalogue.entries, entry) };
  }
  if (pageLinksCache?.entries !== catalogue.entries || pageLinksCache.id !== entry.id) pageLinksCache = { entries: catalogue.entries, id: entry.id, links: songPageLinks(catalogue.entries, entry.id) };
  return pageLinksCache.links;
}

let introHtml = '';

/** The curated introduction under the title, written by the renderer the page is built with; a new song starts folded again. */
function renderSongIntro(): void {
  const intro = must('#song-intro');
  const html = state.selectedEntry && state.current ? songIntroHtml(state.selectedEntry.id) : '';
  intro.hidden = !html;
  if (html === introHtml) return;
  introHtml = html;
  intro.innerHTML = html;
  syncIntroToggle();
}

/** "Read more" shows only while the folded introduction is cut short: a text that fits whole has nothing to unfold. */
function syncIntroToggle(): void {
  const text = document.querySelector('.song-intro-text');
  const more = document.querySelector<HTMLElement>('.song-intro-more');
  if (!text || !more || more.querySelector('input')!.checked) return;
  more.hidden = text.scrollHeight <= text.clientHeight;
}
new ResizeObserver(syncIntroToggle).observe(must('#song-intro'));

let articleHtml = '';

/** The text around the player (introduction, facts, tab, related songs): written by the same renderer the page is built with, only for a song of the songbook. */
function renderSongArticle(): void {
  if (awaitingSong()) return;
  renderSongIntro();
  const article = must('#song-article');
  article.hidden = !state.selectedEntry || !state.current;
  if (!state.selectedEntry || !state.current) return;
  const links = articleLinks(state.selectedEntry);
  const html = songArticleHtml({
    id: state.selectedEntry.id, title: state.selectedEntry.title, universe: state.selectedEntry.universe, version: state.selectedEntry.version,
    noteCount: recorded.length, passageCount: state.passages.length, difficulty: state.selectedEntry.difficulty.level, tab: currentTabText(),
    guide: songGuide({ notes: recorded, tempoBpm: state.current.tempoBpm, passages: state.passages, scheme: platform().controls }),
  }, links.related, APP_BASE, links.alsoLike, links.home);
  if (html === articleHtml) return;
  articleHtml = html;
  article.innerHTML = html;
  tabText = must<HTMLParagraphElement>('#tab-text');
}

export function updateLessonHeading(): void {
  must('#lesson-title').textContent = state.selectedEntry?.title ?? state.current?.title ?? 'Free play';
  const universe = must('#lesson-universe');
  universe.innerHTML = threadIcon(state.selectedEntry?.icon ?? 'music');
  universe.append(document.createTextNode(state.selectedEntry?.universe ?? (state.current ? 'Your melody' : 'Your instrument')));
  renderLessonMeta();
  const save = must<HTMLButtonElement>('#save-song');
  const saved = !!state.selectedEntry && catalogue.isSaved(state.selectedEntry.id);
  save.hidden = state.selectedEntry === null;
  save.innerHTML = `${threadIcon(saved ? 'heart-filled' : 'heart-empty')}<span>${saved ? 'Saved' : 'Save'}</span>`;
  save.setAttribute('aria-pressed', String(saved));
  save.setAttribute('aria-label', saved ? 'Remove from saved songs' : 'Save song');
  must('#share-song').hidden = state.selectedEntry === null;
  must('#song-modes').hidden = state.current === null;
  must('.app').classList.toggle('has-song', state.current !== null);
  must('#listen-mode').setAttribute('aria-pressed', String(!state.practiceMode));
  must('#practice-mode').setAttribute('aria-pressed', String(state.practiceMode));
  syncListening();
  must<HTMLButtonElement>('#open-import').disabled = state.current === null || state.selectedEntry !== null || isImporting();
  renderSongArticle();
  renderUpNext();
  syncScene();
  refreshPracticeStatus();
}

export function refreshPracticeStatus(lead = ''): void {
  if (!state.current) {
    practiceStatus.textContent = recorded.length ? 'Your melody is ready to play.' : 'Play any note to start a melody.';
  } else if (!state.practiceMode) {
    practiceStatus.textContent = 'Listen and follow the highlighted button.';
  } else {
    const expected = recorded[state.practiceCursor];
    practiceStatus.textContent = lead + (expected
      ? `Next: ${instruction(pitchById(expected.pitch).button, expected.bend ?? 0)}`
      : `Song complete!${state.combo.best > 1 ? ` Best combo: ${state.combo.best}` : ''}`);
  }
}
