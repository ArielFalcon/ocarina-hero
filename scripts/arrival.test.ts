import assert from 'node:assert/strict';
import test from 'node:test';
import { countsAsOpen, readSongbookPlace, restoresSongbookPlace } from '../src/ui/arrival';

test('the Songbook comes back where the player left it on a return, and starts at the top on a fresh visit', () => {
  assert.ok(restoresSongbookPlace('in-page'), 'the Songbook link of a song page');
  assert.ok(restoresSongbookPlace('back_forward'), 'the back button, when the browser had to load the page again');
  assert.ok(restoresSongbookPlace('reload'));
  assert.ok(!restoresSongbookPlace('navigate'), 'a link from elsewhere opens the Songbook from its top');
});

test('a stored Songbook place keeps its scroll and filters; anything malformed reads as none', () => {
  const place = { top: 1834.6, filters: { query: 'zelda', category: 'Games', universe: 'The Legend of Zelda', difficulty: 'hard' } };
  assert.deepEqual(readSongbookPlace(place), { top: 1835, filters: place.filters }, 'the position is whole pixels');
  assert.deepEqual(readSongbookPlace({ ...place, filters: { ...place.filters, difficulty: '' } })?.filters.difficulty, '');
  for (const stored of [null, 'x', { top: -1, filters: place.filters }, { top: Number.NaN, filters: place.filters }, { top: 10 },
    { top: 10, filters: { ...place.filters, difficulty: 'legendary' } }, { top: 10, filters: { ...place.filters, query: 4 } }]) {
    assert.equal(readSongbookPlace(stored), null, JSON.stringify(stored));
  }
});

test('opening a song counts once: going back to its page with the history buttons is not a new open', () => {
  assert.ok(countsAsOpen('navigate'));
  assert.ok(countsAsOpen('reload'));
  assert.ok(!countsAsOpen('back_forward'));
});
