import { sheetLayout, staffHasModifiers } from '../lesson';
import { sheetRowHtml } from '../staff';
import { must } from './dom';
import { recorded, state } from './state';
import { notesSignature, paintNotes } from './staff';
import { jumpToNote } from './practice';

/** The whole-song sheet: every note of the lesson at once, scaled to fit the dialog so it never scrolls. */
const dialog = must<HTMLDialogElement>('#sheet-dialog');
const body = must<HTMLDivElement>('#sheet-body');
const sheet = must<HTMLDivElement>('#sheet');
/** Box size and notes of the drawn layout; the sheet is laid out again only when one of them changes. */
let laidOut = '';

function contentBox(element: HTMLElement): { width: number; height: number } {
  const style = getComputedStyle(element);
  return {
    width: element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    height: element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
  };
}

function layoutSheet(): void {
  if (!dialog.open || !state.current || !recorded.length) return;
  sheet.classList.toggle('has-modifiers', staffHasModifiers(recorded));
  const box = contentBox(body);
  const rowHeight = parseFloat(getComputedStyle(sheet).getPropertyValue('--row-h'));
  const key = `${box.width}x${box.height}:${rowHeight}:${notesSignature(recorded.map((_, index) => index))}`;
  if (key === laidOut) return;
  laidOut = key;
  const layout = sheetLayout(recorded, state.current.tempoBpm, state.current.phraseStarts, box, rowHeight);
  sheet.style.setProperty('--columns', String(layout.columns));
  sheet.style.setProperty('--sheet-scale', String(layout.scale));
  sheet.innerHTML = layout.passages.map(indices => sheetRowHtml(recorded, indices, layout.columns)).join('');
  paintSheet();
}

/** Keep the open sheet in step with the lesson: the sounding note, the expected one and the current passage. */
export function paintSheet(): void {
  if (dialog.open) paintNotes(sheet, state.passages[state.passageIndex]);
}

function openSheet(): void {
  if (!state.current || !recorded.length) return;
  must('#sheet-title').textContent = state.selectedEntry?.title ?? state.current.title;
  must('#sheet-meta').textContent = `${recorded.length} notes · tap one to start there`;
  laidOut = '';
  dialog.showModal();
  layoutSheet();
}

export function bindSheet(): void {
  must('#song-map').addEventListener('click', openSheet);
  must('#sheet-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  sheet.addEventListener('click', event => {
    const target = (event.target as Element).closest<HTMLElement>('[data-note-index]');
    if (!target) return;
    dialog.close();
    jumpToNote(Number(target.dataset.noteIndex));
  });
  new ResizeObserver(layoutSheet).observe(body);
}
