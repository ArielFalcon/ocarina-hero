import assert from 'node:assert/strict';
import test from 'node:test';
import { AD_PLACEMENTS, AD_REQUEST_MARGINS, adRequestBudget, adRequestObserverInit, adSlotHtml, type AdsConfig, adWithinReach, feedAdPositions, supporterAdsGate } from '../src/site/ads';
import { isSupporter, readSupporter, SUPPORTER_STORAGE } from '../src/ui/supporter';

const SLOTS = { 'song-banner': '1111111111', 'song-rect': '2222222222', 'list-top': '3333333333', feed: '4444444444' };
const ON: AdsConfig = { enabled: true, client: 'ca-pub-0000000000000001', slots: SLOTS };
const OFF: AdsConfig = { ...ON, enabled: false };

test('with the ads flag off no placement renders and no supporter gate ships, whatever ids are configured', () => {
  for (const placement of AD_PLACEMENTS) assert.equal(adSlotHtml(placement, OFF), '', placement);
  assert.equal(supporterAdsGate(OFF), '');
  assert.equal(adSlotHtml('feed', { ...ON, client: 'pub-0000000000000001' }), '', 'a malformed publisher id serves nothing');
  assert.equal(adSlotHtml('feed', { ...ON, slots: { ...SLOTS, feed: '' } }), '', 'a placement without its ad unit shows nothing');
});

test('with the flag on every placement is a labelled manual ad unit that reserves its size on phones and wide screens', () => {
  const expected = {
    'song-banner': '--ad-w:320px;--ad-h:50px;--ad-w-wide:468px;--ad-h-wide:60px;--ad-w-tall:320px;--ad-h-tall:100px',
    'song-rect': '--ad-w:300px;--ad-h:250px;--ad-w-wide:300px;--ad-h-wide:250px',
    'list-top': '--ad-w:320px;--ad-h:50px',
    feed: '--ad-w:300px;--ad-h:250px;--ad-w-wide:728px;--ad-h-wide:90px;--ad-w-narrow:250px;--ad-h-narrow:250px',
  };
  for (const placement of AD_PLACEMENTS) {
    const html = adSlotHtml(placement, ON);
    assert.ok(html.includes(`style="${expected[placement]}"`), placement);
    assert.ok(html.includes('aria-label="Advertisement"') && html.includes('>Advertisement</span>'), placement);
    assert.ok(html.includes(`<ins class="ad-unit" data-ad-client="${ON.client}" data-ad-slot="${SLOTS[placement]}"`), placement);
    // AdSense fills the first unprocessed ins.adsbygoogle in the page on each push, hidden ones included, so a unit
    // carries the class only from its own request: a push can never land on a hidden twin or an unreached slot.
    assert.ok(!html.includes('adsbygoogle'), `${placement} is not an AdSense unit until it is requested`);
    assert.ok(!/data-ad-format|data-full-width-responsive/.test(html), 'fixed sizes, never an auto-sized unit that could shift the page');
  }
});

test('a unit is requested within its placement margin of the visible scroller: the song rect only once it shows', () => {
  // Measured: the scroller ends above the navigation at 779px at 390x844 and at 827px at 1440x900.
  const phone = { top: 14, bottom: 779 };
  const loads: [number, { top: number; bottom: number }, string][] = [
    [885, phone, '390x844, 320x50 banner: the unit starts 106px under the fold'],
    [816, { top: 32, bottom: 827 }, '1440x900, Up next hidden: 11px of it above the navigation'],
    [760, phone, '390x844, 320x100 banner, Up next hidden: 19px of it above the navigation'],
  ];
  for (const [top, view, where] of loads) assert.equal(adWithinReach({ top, bottom: top + 250 }, view, AD_REQUEST_MARGINS['song-rect']), false, `a song page loaded without scrolling leaves it alone (${where})`);
  assert.equal(adWithinReach({ top: 729, bottom: 979 }, phone, AD_REQUEST_MARGINS['song-rect']), true, 'once 50px of it show it is requested');
  // An empty in-feed place has no height: it opens ahead of the screen, so opening it never moves rows in view.
  assert.equal(adWithinReach({ top: 979, bottom: 979 }, phone, AD_REQUEST_MARGINS.feed), true, 'exactly its margin under the screen opens it');
  assert.equal(adWithinReach({ top: 980, bottom: 980 }, phone, AD_REQUEST_MARGINS.feed), false, 'beyond its margin it waits');
  assert.equal(adWithinReach({ top: -200, bottom: -186 }, phone, AD_REQUEST_MARGINS.feed), true, 'the margin also reaches above the screen');
  assert.equal(adWithinReach({ top: -250, bottom: -187 }, phone, AD_REQUEST_MARGINS.feed), false);
  for (const placement of ['song-banner', 'list-top'] as const) assert.equal(AD_REQUEST_MARGINS[placement], AD_REQUEST_MARGINS.feed, placement);
});

test('the request observers are rooted on the scroller, with the margin of each placement', () => {
  const scroller = { id: 'main-content' };
  for (const placement of AD_PLACEMENTS) {
    const init = adRequestObserverInit(scroller, placement);
    assert.equal(init.root, scroller, placement);
    assert.equal(init.rootMargin, `${AD_REQUEST_MARGINS[placement]}px 0px`, placement);
  }
  assert.equal(adRequestObserverInit(scroller, 'song-rect').rootMargin, '-50px 0px');
});

test('in-feed slots open letter groups at least twelve songs apart along the whole list, never before the twelfth song', () => {
  // A letter group starts every five songs: rows 0, 5, 10, 15, ...
  const letters = Array.from({ length: 200 }, (_, index) => index % 5 === 0 ? 'x' : undefined);
  assert.deepEqual(feedAdPositions(letters), [15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195], 'a page load that lands deep in the list still has slots near it');
  assert.deepEqual(feedAdPositions(letters.slice(0, 15)), [], 'a short list gets none');
  const long = Array.from({ length: 40 }, (_, index) => index === 3 || index === 12 || index === 30 ? 'x' : undefined);
  assert.deepEqual(feedAdPositions(long), [12, 30], 'exactly twelve songs before a group is enough');
});

test('a page load requests at most four in-feed ads and one unit of every other placement', () => {
  const budget = adRequestBudget();
  assert.deepEqual(Array.from({ length: 6 }, () => budget.take('feed')), [true, true, true, true, false, false]);
  assert.ok(budget.spent('feed'));
  assert.ok(!budget.spent('list-top'), 'placements keep separate counts');
  assert.deepEqual([budget.take('list-top'), budget.take('list-top')], [true, false], 'the Songbook and Popular list-top units share one request');
  assert.ok(budget.spent('list-top'));
  assert.deepEqual([budget.take('song-banner'), budget.take('song-banner')], [true, false], 'the header and lesson twins of the song banner share one request');
});

test('the pre-paint gate hides ads for exactly the visitors the supporter rule names', () => {
  const now = Date.now();
  const day = 86_400_000;
  const cases: unknown[] = [{ since: now - day }, { since: now - 364 * day }, { since: now - 366 * day }, { since: now + day }, { since: 'x' }, { since: -5 }, null, 'garbage'];
  for (const stored of cases) {
    const item = stored === 'garbage' ? '{' : JSON.stringify(stored);
    const dataset: Record<string, string> = {};
    const run = new Function('localStorage', 'document', supporterAdsGate(ON));
    run({ getItem: (key: string) => key === SUPPORTER_STORAGE ? item : null }, { documentElement: { dataset } });
    const expected = stored !== 'garbage' && isSupporter(readSupporter(stored), now);
    assert.equal(dataset.ads === 'off', expected, JSON.stringify(stored));
  }
});
