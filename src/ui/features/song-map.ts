import { nearestNote } from '../lesson';
import { must } from './dom';
import { jumpToNote } from './practice';
import { openSheet } from './sheet';

/** Horizontal travel, in pixels, that turns a press on the song map from a tap into a drag. */
const DRAG_THRESHOLD_PX = 6;

/**
 * A tap on the song map opens the whole-song sheet. A drag along it moves the lesson note by note to the stitch under the
 * finger, and the staff turns to the passage that holds it.
 */
export function bindSongMap(): void {
  const map = must<HTMLButtonElement>('#song-map');
  let press: { pointerId: number; startX: number; centers: number[] | null; note: number } | null = null;
  /** A drag ends in a click on the map; it must not open the sheet. */
  let dragged = false;

  map.addEventListener('pointerdown', event => {
    dragged = false;
    if (!event.isPrimary || event.button !== 0) return;
    press = { pointerId: event.pointerId, startX: event.clientX, centers: null, note: -1 };
  });
  map.addEventListener('pointermove', event => {
    if (!press || event.pointerId !== press.pointerId) return;
    if (!press.centers) {
      if (Math.abs(event.clientX - press.startX) < DRAG_THRESHOLD_PX) return;
      map.setPointerCapture(event.pointerId);
      press.centers = [...map.querySelectorAll<HTMLElement>('[data-map-note]')].map(stitch => {
        const box = stitch.getBoundingClientRect();
        return box.left + box.width / 2;
      });
      dragged = true;
    }
    const note = nearestNote(event.clientX, press.centers);
    if (note === press.note) return;
    press.note = note;
    jumpToNote(note);
  });
  const release = (): void => { press = null; };
  map.addEventListener('pointerup', release);
  map.addEventListener('pointercancel', release);
  map.addEventListener('click', () => {
    if (dragged) dragged = false;
    else openSheet();
  });
}
