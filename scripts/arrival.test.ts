import assert from 'node:assert/strict';
import test from 'node:test';
import { anchoredScrollTop, countsAsOpen, readSongbookPlace, restoresSongbookPlace, songbookAnchor, type RowBox } from '../src/ui/arrival';

test('the Songbook comes back where the player left it on a return, and starts at the top on a fresh visit', () => {
  assert.ok(restoresSongbookPlace('in-page'), 'the Songbook link of a song page');
  assert.ok(restoresSongbookPlace('back_forward'), 'the back button, when the browser had to load the page again');
  assert.ok(restoresSongbookPlace('reload'));
  assert.ok(!restoresSongbookPlace('navigate'), 'a link from elsewhere opens the Songbook from its top');
});

test('a stored Songbook place keeps its anchor and filters; anything malformed reads as none', () => {
  const place = { anchor: { song: 'zeldas-lullaby', fromEnd: 0, offset: 34.6 }, filters: { query: 'zelda', category: 'Games', universe: 'The Legend of Zelda', difficulty: 'hard' } };
  assert.deepEqual(readSongbookPlace(place), { anchor: { ...place.anchor, offset: 35 }, filters: place.filters }, 'the offset is whole pixels');
  assert.deepEqual(readSongbookPlace({ ...place, anchor: null })?.anchor, null, 'the top of the Songbook');
  assert.deepEqual(readSongbookPlace({ ...place, filters: { ...place.filters, difficulty: '' } })?.filters.difficulty, '');
  for (const stored of [null, 'x', { top: 1834, filters: place.filters }, { anchor: place.anchor }, { anchor: { ...place.anchor, song: '' }, filters: place.filters },
    { anchor: { ...place.anchor, fromEnd: -1 }, filters: place.filters }, { anchor: { ...place.anchor, offset: Number.NaN }, filters: place.filters },
    { anchor: place.anchor, filters: { ...place.filters, difficulty: 'legendary' } }, { anchor: place.anchor, filters: { ...place.filters, query: 4 } }]) {
    assert.equal(readSongbookPlace(stored), null, JSON.stringify(stored));
  }
});

/** Rows stacked from `start`, each with its own height; a gap entry is a block between rows (a shelf title, an ad slot). */
function stack(start: number, items: readonly (readonly [song: string, height: number] | number)[]): RowBox[] {
  const rows: RowBox[] = [];
  let top = start;
  for (const item of items) {
    if (typeof item === 'number') { top += item; continue; }
    rows.push({ song: item[0], top, bottom: top + item[1] });
    top += item[1];
  }
  return rows;
}

test('the Songbook place is the first song row at the top of the scroller and how far it is scrolled past', () => {
  const rows = stack(-150, [['a', 100], ['b', 100], ['c', 100]]);
  assert.deepEqual(songbookAnchor({ scrollTop: 900, edge: 0, rows }), { song: 'b', fromEnd: 0, offset: 50 });
  assert.deepEqual(songbookAnchor({ scrollTop: 900, edge: 60, rows }), { song: 'c', fromEnd: 0, offset: 10 }, 'the edge is the scroller top, not the page top');
  assert.equal(songbookAnchor({ scrollTop: 0, edge: 0, rows }), null, 'an unscrolled Songbook is its top, whatever shows above the rows');
  assert.equal(songbookAnchor({ scrollTop: 900, edge: 500, rows }), null, 'no row at or below the edge');
  // A song shown in a shelf and again in the full list: the copy counts from the end, where the full list is.
  const twice = stack(-10, [['n', 100], 40, ['a', 100], ['n', 100]]);
  assert.deepEqual(songbookAnchor({ scrollTop: 900, edge: 0, rows: twice }), { song: 'n', fromEnd: 1, offset: 10 });
  assert.deepEqual(songbookAnchor({ scrollTop: 900, edge: 240, rows: twice }), { song: 'n', fromEnd: 0, offset: 10 });
});

test('a Songbook place lands on its song row whatever the rows and ad slots above it measure in the new page load', () => {
  const anchor = { song: 'k', fromEnd: 0, offset: 30 };
  // Leaving: rows drawn at their real heights, one in-feed slot filled. Returning: rows not drawn yet take the estimate,
  // a Continue shelf appeared above them and the slot is still empty; or the slot has filled again.
  const leaving = stack(-697, [['a', 89], ['b', 165], 290, ['c', 123], ['k', 89], ['m', 89]]);
  const returning = stack(-200, [105, ['a', 103], ['b', 103], 0, ['c', 103], ['k', 103], ['m', 103]]);
  const filled = stack(-200, [105, ['a', 103], ['b', 103], 290, ['c', 103], ['k', 103], ['m', 103]]);
  const left = songbookAnchor({ scrollTop: 2000, edge: 0, rows: leaving });
  assert.deepEqual(left, anchor, 'the row the player left at the top');
  assert.equal(anchoredScrollTop(left, { scrollTop: 0, edge: 0, rows: returning }), -200 + 105 + 3 * 103 + 30);
  assert.equal(anchoredScrollTop(anchor, { scrollTop: 400, edge: 0, rows: returning }), 400 + 214 + 30, 'the row top in the scroller plus the offset');
  assert.equal(anchoredScrollTop(anchor, { scrollTop: 400, edge: 0, rows: filled }), 400 + 504 + 30, 'an open slot above the row moves the target with it');
  assert.equal(anchoredScrollTop(anchor, { scrollTop: 400, edge: 56, rows: returning }), 400 + 214 - 56 + 30, 'measured from the scroller top');
  assert.equal(anchoredScrollTop({ song: 'gone', fromEnd: 0, offset: 30 }, { scrollTop: 400, edge: 0, rows: returning }), 0, 'a song no longer listed starts at the top');
  assert.equal(anchoredScrollTop(null, { scrollTop: 400, edge: 0, rows: returning }), 0);
  const twice = stack(0, [['n', 100], ['a', 100], ['n', 100]]);
  assert.equal(anchoredScrollTop({ song: 'n', fromEnd: 0, offset: 0 }, { scrollTop: 0, edge: 0, rows: twice }), 200, 'the copy in the full list');
  assert.equal(anchoredScrollTop({ song: 'n', fromEnd: 1, offset: 0 }, { scrollTop: 0, edge: 0, rows: twice }), 0, 'the copy in the shelf');
  assert.equal(anchoredScrollTop({ song: 'n', fromEnd: 1, offset: 0 }, { scrollTop: 0, edge: 0, rows: stack(0, [['a', 100], ['n', 100]]) }), 100, 'a shelf gone since: the copy that is left');
});

test('opening a song counts once: going back to its page with the history buttons is not a new open', () => {
  assert.ok(countsAsOpen('navigate'));
  assert.ok(countsAsOpen('reload'));
  assert.ok(!countsAsOpen('back_forward'));
});
