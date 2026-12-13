import { pitchById, type ControllerButton } from '../../core/pitches';
import { advancePractice, advancePracticeByEar, comboTier, scoreCombo, type ComboMilestone } from '../lesson';
import { centreIn, haptic, retrigger, ribbon, sparkBurst, stitchRipple } from '../practice-fx';
import { instruction, platform } from '../platform';
import { markPractice, PROGRESS_STORAGE, type Progress } from '../progress';
import { writeStored } from '../storage';
import { bends, comboBadge, engine, pad, practiceLine, practiceStatus, progressTrack, recorded, repeatPassage, songComplete, state, statusSlot, tab } from './state';
import { clearActive, controls } from './pad';
import { refreshPracticeStatus, renderLessonMeta, renderTab } from './staff';
import { playback, replay, stopPlayback } from './playback';
import { catalogue } from './songbook';
import { offerNextStep, recordOutcome } from './suggestions';
import { sceneOnPracticeNote } from './scenes';

let comboHideTimer: number | undefined;

/** One-shot motions of the combo slot; only one plays at a time. */
function moveCombo(motion: 'is-entering' | 'is-bumped' | 'is-raised' | 'is-broken'): void {
  comboBadge.classList.remove('is-entering', 'is-bumped', 'is-raised', 'is-broken');
  retrigger(comboBadge, motion);
}

/**
 * Show the running streak from the second hit: the slot is sewn in, each hit rolls the
 * count, a new tier stamps the slot and a broken streak drops away.
 */
export function renderCombo(broken = false): void {
  window.clearTimeout(comboHideTimer);
  comboBadge.classList.remove('is-broken');
  if (broken && !comboBadge.hidden) {
    moveCombo('is-broken');
    comboHideTimer = window.setTimeout(() => { comboBadge.hidden = true; comboBadge.classList.remove('is-broken'); }, 500);
    return;
  }
  const visible = state.practiceMode && state.combo.streak >= 2;
  const count = comboBadge.querySelector('.combo-count')!;
  const entering = comboBadge.hidden;
  comboBadge.hidden = !visible;
  if (!visible) { count.textContent = ''; return; }
  if (count.textContent === `×${state.combo.streak}`) return;
  const tier = String(comboTier(state.combo.streak));
  const raised = !entering && comboBadge.dataset.tier !== tier;
  comboBadge.dataset.tier = tier;
  count.textContent = `×${state.combo.streak}`;
  retrigger(count, 'is-rolled');
  moveCombo(entering ? 'is-entering' : raised ? 'is-raised' : 'is-bumped');
  if (raised) stitchRipple(comboBadge);
}

export function resetCombo(): void {
  state.combo = { streak: 0, best: state.combo.best };
  renderCombo();
}

/** Reward a correct note: sparks on the staff, a ripple on the pressed controls, ribbons at milestones. */
function rewardHit(point: { x: number; y: number } | null, button: ControllerButton, noteBend: number, milestone: ComboMilestone | null, cleared: boolean, finished: boolean): void {
  const tier = comboTier(state.combo.streak);
  if (point) sparkBurst(tab, point, tier);
  stitchRipple(pad.querySelector(`[data-button="${button}"]`));
  if (noteBend) stitchRipple(bends.querySelector(`[data-bend="${noteBend}"]`));
  retrigger(progressTrack, 'is-hit');
  if (cleared || finished) retrigger(progressTrack, 'is-swept');
  if (finished) {
    ribbon(practiceLine, 'Song complete', state.combo.best > 1 ? `Best combo ×${state.combo.best}` : '', 'song');
    haptic([18, 50, 18, 50, 40]);
  } else if (milestone) {
    ribbon(statusSlot, `${milestone.label}!`, '', 'combo');
    haptic([14, 40, 22]);
  } else if (cleared) {
    ribbon(statusSlot, 'Passage clear', '', 'passage');
    haptic([10, 30, 10]);
  } else {
    haptic(8);
  }
}

export function saveProgress(next: Progress): void {
  state.progress = next;
  if (!writeStored(PROGRESS_STORAGE, state.progress)) catalogue.noteSessionOnly();
}

function recordPractice(finished: boolean): void {
  if (!state.selectedEntry) return;
  const next = markPractice(state.progress, state.selectedEntry.id, { finished, bestCombo: state.combo.best });
  if (next === state.progress) return;
  saveProgress(next);
  renderLessonMeta();
}

/** A note played on the pad, keyboard or a gamepad: judged on the button and bend pressed. */
export function practiceNote(button: ControllerButton): void {
  if (!recorded[state.practiceCursor]) return;
  judgePractice(advancePractice(recorded, state.practiceCursor, button, state.bend), button);
}

/**
 * A note the microphone heard from the player's own game: judged on its pitch for the console chosen in Settings.
 * Ignored outside practice, and while the app is sounding itself, so it never takes its own playback for the player.
 */
export function practiceHeard(hz: number): void {
  if (!state.practiceMode || state.isPlaying || engine.isSounding() || !recorded[state.practiceCursor]) return;
  judgePractice(advancePracticeByEar(recorded, state.practiceCursor, hz, platform().tuning), null);
}

/** Apply one practice attempt: `pressed` is the key the player pressed, or null when the note was heard. */
function judgePractice(next: number, pressed: ControllerButton | null): void {
  const expected = recorded[state.practiceCursor]!;
  const button = pressed ?? pitchById(expected.pitch).button;
  const result = scoreCombo(state.combo, next !== state.practiceCursor);
  state.combo = result.combo;
  if (next === state.practiceCursor) {
    if (pressed) retrigger(pad.querySelector(`[data-button="${pressed}"]`), 'is-miss');
    if (result.broken) haptic(24);
    renderCombo(result.broken);
    sceneOnPracticeNote({ hit: false, milestone: false, cleared: false, finished: false });
    practiceStatus.textContent = `${result.broken ? 'Combo broken · try' : 'Keep your place. Try'} ${instruction(pitchById(expected.pitch).button, expected.bend ?? 0)}.`;
    return;
  }
  const hitIndex = state.practiceCursor;
  const passage = state.passages[state.passageIndex]!;
  const cleared = next > passage[passage.length - 1]!;
  const finished = next >= recorded.length;
  state.practiceCursor = repeatPassage.checked && cleared ? passage[0]! : next;
  const nextPassage = state.passages.findIndex(indices => indices.includes(state.practiceCursor));
  if (nextPassage >= 0) state.passageIndex = nextPassage;
  renderTab();
  renderCombo();
  const stillDrawnHit = centreIn(tab, tab.querySelector(`[data-note-index="${hitIndex}"]`));
  const songFinished = finished && !repeatPassage.checked;
  rewardHit(stillDrawnHit, button, expected.bend ?? 0, result.milestone, cleared, songFinished);
  sceneOnPracticeNote({ hit: true, milestone: result.milestone !== null, cleared, finished: songFinished });
  refreshPracticeStatus(result.milestone ? `${result.milestone.label}! ` : '');
  recordPractice(songFinished);
  recordOutcome(songFinished ? 'completed' : 'practiced');
  if (songFinished) offerNextStep('practice');
}

export function selectPassage(index: number): void {
  const resume = playback.playing || state.repeatingTimer !== undefined;
  stopPlayback();
  controls.reset();
  clearActive();
  state.passageIndex = Math.max(0, Math.min(state.passages.length - 1, index));
  songComplete.hidden = true;
  state.practiceCursor = state.passages[state.passageIndex]?.[0] ?? 0;
  state.playbackCursor = state.practiceCursor;
  state.activeNote = null;
  resetCombo();
  renderTab();
  refreshPracticeStatus();
  if (resume) replay();
}

/** Put the lesson on one note, as a tap on it in the staff or the whole-song sheet does: playback stops and practice resumes there. */
export function jumpToNote(index: number): void {
  stopPlayback();
  songComplete.hidden = true;
  state.practiceCursor = index;
  state.playbackCursor = index;
  resetCombo();
  renderTab(index);
  refreshPracticeStatus();
}
