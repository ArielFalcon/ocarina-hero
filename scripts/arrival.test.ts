import assert from 'node:assert/strict';
import test from 'node:test';
import { countsAsOpen, listTopWithAds, listTopWithoutAds, readSongbookPlace, restoresSongbookPlace } from '../src/ui/arrival';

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

test('the Songbook place leaves out the in-feed ads, so a page load that fills other slots lands on the same song', () => {
  // Leaving: two filled in-feed slots (290 px tall) open above the scroll.
  const leaving = [{ top: 1000, height: 290 }, { top: 5000, height: 290 }, { top: 9000, height: 290 }];
  assert.equal(listTopWithoutAds(6000, leaving), 5420, 'only the slots above the scroll count');
  assert.equal(listTopWithoutAds(1100, leaving), 1000, 'a scroll inside a slot counts the part above it');
  // Returning: a new page load whose slots are still empty (no height), or one that has filled the first slot again.
  assert.equal(listTopWithAds(5420, [{ top: 1000, height: 0 }, { top: 4710, height: 0 }]), 5420);
  assert.equal(listTopWithAds(5420, [{ top: 1000, height: 290 }, { top: 5000, height: 0 }]), 5710);
  assert.equal(listTopWithAds(1000, [{ top: 1000, height: 290 }]), 1290, 'a place at a slot lands on the song after it');
  assert.equal(listTopWithAds(4900, [{ top: 1000, height: 290 }, { top: 5100, height: 290 }]), 5480, 'a slot counts by where it opens in the list without the slots above it');
  assert.equal(listTopWithAds(listTopWithoutAds(6000, leaving), leaving), 6000, 'the same page lands where it left');
});
