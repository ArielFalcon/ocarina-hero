import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEW_SHELF_LIMIT, NEW_SONG_DAYS, firstNewSongsState, hideNewShelf, localDay, newShelf, newSongIds, parseNewSongsState, playsQueryIds, withTouched,
  type NewSongsState,
} from '../src/ui/new-songs';
import type { Progress } from '../src/ui/progress';

const song = (id: string, added?: string, title = id) => ({ id, title, ...added && { added } });
const state = (since: string, hiddenThrough: string | null = null, touched: string[] = []): NewSongsState => ({ since, hiddenThrough, touched });
const opened = (at: number) => ({ completed: false, bestCombo: 0, openedAt: at });

test('a song is new to a visitor only when added after their first visit, inside the window, and never opened', () => {
  const today = '2026-12-01';
  const entries = [
    song('launch'),
    song('first-day', '2026-11-20'),
    song('after', '2026-11-21'),
    song('window-edge', '2026-11-18'),
    song('window-out', '2026-11-17'),
    song('opened', '2026-11-25'),
    song('future', '2026-12-02'),
  ];
  const progress: Progress = { opened: opened(1) };
  assert.equal(NEW_SONG_DAYS, 14);
  assert.deepEqual([...newSongIds(entries, state('2026-11-20'), progress, today)].sort(), ['after']);
  assert.deepEqual([...newSongIds(entries, state('2026-11-01'), progress, today)].sort(), ['after', 'first-day', 'window-edge'],
    'the window keeps day 13 and drops day 14');
  assert.deepEqual([...newSongIds(entries, state('2026-12-01'), {}, today)], [], 'a first visit today has nothing new');
  assert.deepEqual([...newSongIds(entries, state('2026-11-20', null, ['after']), progress, today)], [], 'a song played without opening it is no longer new');
});

test('touching a song records it once and forgets songs that left the window', () => {
  const entries = [song('a', '2026-11-25'), song('b', '2026-11-28'), song('old', '2026-11-10'), song('launch')];
  const touched = withTouched(state('2026-11-01', null, ['old', 'a', 'gone']), 'b', entries, '2026-12-01');
  assert.deepEqual(touched, state('2026-11-01', null, ['a', 'b']));
  assert.equal(withTouched(touched, 'b', entries, '2026-12-01'), touched, 'touching again changes nothing');
  assert.equal(withTouched(touched, 'launch', entries, '2026-12-01'), touched, 'a song that cannot be new is not recorded');
});

test('the shelf ranks new songs by plays, then newest, then title, and keeps the first ten', () => {
  const entries = Array.from({ length: NEW_SHELF_LIMIT + 3 }, (_, index) => song(`s${index}`, '2026-11-25'));
  entries.push(song('newer', '2026-11-28', 'Zed'), song('older', '2026-11-22', 'Abe'), song('stale'));
  const ids = new Set(entries.filter(entry => entry.id !== 'stale').map(entry => entry.id));
  const plays = new Map([['s3', 40], ['s7', 90], ['stale', 500]]);
  const shelf = newShelf(entries, ids, plays, null).map(entry => entry.id);
  assert.equal(shelf.length, NEW_SHELF_LIMIT);
  assert.deepEqual(shelf.slice(0, 4), ['s7', 's3', 'newer', 's0'], 'plays first, then the newest day, then the title');
  assert.ok(!shelf.includes('stale'), 'a song outside the new set never enters, however played');
  assert.ok(!shelf.includes('older'), 'the oldest unplayed song is the one cut');
});

test('a hidden shelf stays hidden until a song newer than the hidden ones arrives', () => {
  const entries = [song('a', '2026-11-22'), song('b', '2026-11-25')];
  const hidden = hideNewShelf(state('2026-11-01'), entries, new Set(['a', 'b']));
  assert.deepEqual(hidden, state('2026-11-01', '2026-11-25'));
  assert.deepEqual(newShelf(entries, new Set(['a', 'b']), new Map(), hidden.hiddenThrough), []);
  const arrived = [...entries, song('c', '2026-11-27')];
  assert.deepEqual(newShelf(arrived, new Set(['a', 'b', 'c']), new Map(), hidden.hiddenThrough).map(entry => entry.id), ['c', 'b', 'a'],
    'the newer song brings the whole shelf back');
});

test('a first state counts from the first lesson ever opened, or from today', () => {
  const now = new Date(2026, 11, 1, 12).getTime();
  const earliest = new Date(2026, 10, 14, 9).getTime();
  assert.deepEqual(firstNewSongsState({ a: opened(now), b: opened(earliest), c: opened(0) }, now), state('2026-11-14'));
  assert.deepEqual(firstNewSongsState({ c: opened(0) }, now), state(localDay(now)));
});

test('stored state is validated field by field', () => {
  assert.deepEqual(parseNewSongsState({ since: '2026-11-14', hiddenThrough: '2026-11-25', touched: ['a', 3, 'b'] }), state('2026-11-14', '2026-11-25', ['a', 'b']));
  assert.deepEqual(parseNewSongsState({ since: '2026-11-14', hiddenThrough: 'soon', touched: 'a' }), state('2026-11-14'));
  for (const bad of [null, [], { since: 20261114 }, { since: '14/11/2026' }]) assert.equal(parseNewSongsState(bad), null);
});

test('the plays query names the newest candidates, sorted, up to the limit', () => {
  const entries = [song('b', '2026-11-25'), song('a', '2026-11-28'), song('c', '2026-11-22'), song('x', '2026-11-29')];
  assert.deepEqual(playsQueryIds(entries, new Set(['a', 'b', 'c']), 2), ['a', 'b']);
  assert.deepEqual(playsQueryIds(entries, new Set(['c']), 2), ['c']);
});
