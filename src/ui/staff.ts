import type { Note } from '../core/ir';
import { pitchById, type ControllerButton } from '../core/pitches';
import { buttonIcon, modifierIcon } from './controller-icons';
import { clefUrl, instruction } from './platform';

/** Vertical staff position of each controller button, in pixels from the staff top. */
const STAFF_LEVELS: Record<ControllerButton, number> = { L: 96, R: 78, A: 60, Y: 42, X: 24 };

/** The staff's clef mark: the ocarina patch on cloth, an orange treble clef on the retro staff. */
export function staffClef(): string {
  return `<span class="staff-clef"><img src="${clefUrl()}" alt="" aria-hidden="true" draggable="false" decoding="async" /></span>`;
}

/** One note token placed in its slot of a staff window; shared by the lesson and the quick player. */
export function staffTokenHtml(note: Note, index: number, slot: number, count: number, classes = '', current = false): string {
  const spec = pitchById(note.pitch);
  return `<button type="button" class="tok${classes ? ` ${classes}` : ''}" data-note-index="${index}" style="--staff-x:calc(42px + min(var(--staff-step, 100%), calc((100% - 64px) / ${count})) * ${slot + .5});--staff-y:${STAFF_LEVELS[spec.button]}px" aria-label="Note ${index + 1}: ${instruction(spec.button, note.bend ?? 0)}"${current ? ' aria-current="true"' : ''}>${buttonIcon(spec.button)}<span class="note-order" aria-hidden="true">${index + 1}</span>${note.bend ? `<span class="staff-modifier">${modifierIcon(note.bend)}</span>` : ''}</button>`;
}

/** The staff line a controller button sits on, from 0 at the top (X) to 4 at the bottom (L). */
function staffLine(button: ControllerButton): number {
  return (STAFF_LEVELS[button] - STAFF_LEVELS.X) / (STAFF_LEVELS.Y - STAFF_LEVELS.X);
}

/** The whole song in miniature: one stitch per note on its staff line, grouped by passage so the current one can be marked. */
export function songMapHtml(notes: readonly Note[], passages: readonly (readonly number[])[]): string {
  return passages.map(indices => `<span class="map-passage" style="flex-grow:${indices.length}">${indices.map(index => `<i class="map-note" data-map-note="${index}" style="--line:${staffLine(pitchById(notes[index]!.pitch).button)}"></i>`).join('')}</span>`).join('');
}

/** One row of the whole-song sheet: a staff `columns` slots wide, so short rows stay aligned under long ones. */
export function sheetRowHtml(notes: readonly Note[], indices: readonly number[], columns: number): string {
  return `<div class="staff-row">${staffClef()}${indices.map((index, slot) => staffTokenHtml(notes[index]!, index, slot, columns)).join('')}</div>`;
}
