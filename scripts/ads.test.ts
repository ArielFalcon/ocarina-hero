import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { AD_FILL_TIMEOUT_MS, AD_PLACEMENTS, AD_RAIL, AD_REQUEST_LIMITS, AD_REQUEST_MARGINS, AD_SIZES, mobileBannerArm, adRequestBudget, adRequestObserverInit, adsLoaderHtml, adsLoaderUrl, AD_FREE_SONGS, pageAds, adSlotHtml, adSlotState, type AdsConfig, adWithinReach, feedAdPositions, loaderInHead } from '../src/site/ads';
import { chooseMobileBanner } from '../src/ui/ads';
import { DEMOS } from './catalogue-loader';

const SLOTS = { 'song-banner': '1111111111', 'song-rect': '2222222222', 'list-top': '3333333333', feed: '4444444444', rail: '5555555555' };
const ON: AdsConfig = { enabled: true, siteCode: true, client: 'ca-pub-0000000000000001', slots: SLOTS };
const OFF: AdsConfig = { ...ON, enabled: false };

test('with the ads flag off no placement renders, whatever ids are configured', () => {
  for (const placement of AD_PLACEMENTS) assert.equal(adSlotHtml(placement, OFF), '', placement);
  assert.equal(adSlotHtml('feed', { ...ON, client: 'pub-0000000000000001' }), '', 'a malformed publisher id serves nothing');
  assert.equal(adSlotHtml('feed', { ...ON, slots: { ...SLOTS, feed: '' } }), '', 'a placement without its ad unit shows nothing');
});

test('with the flag on every placement is a labelled manual ad unit that reserves its size on phones and wide screens', () => {
  const expected = {
    'song-banner': '--ad-w:320px;--ad-h:50px;--ad-w-wide:468px;--ad-h-wide:60px;--ad-w-tall:320px;--ad-h-tall:100px',
    'song-rect': '--ad-w:300px;--ad-h:250px;--ad-w-wide:300px;--ad-h-wide:250px',
    'list-top': '--ad-w:320px;--ad-h:50px',
    feed: '--ad-w:300px;--ad-h:250px;--ad-w-wide:728px;--ad-h-wide:90px;--ad-w-narrow:250px;--ad-h-narrow:250px',
    rail: '--ad-w:300px;--ad-h:600px',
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

test('the request observers of the units inside the scroller are rooted on it, with the margin of each placement', () => {
  const scroller = { id: 'main-content' };
  for (const placement of AD_PLACEMENTS.filter(placement => placement !== 'rail')) {
    const init = adRequestObserverInit(scroller, placement);
    assert.equal(init.root, scroller, placement);
    assert.equal(init.rootMargin, `${AD_REQUEST_MARGINS[placement]}px 0px`, placement);
  }
  assert.equal(adRequestObserverInit(scroller, 'song-rect').rootMargin, '-50px 0px');
});

test('the desktop rail is one 300x600 unit in its own column, only where the content keeps its 1280px layout', () => {
  const scroller = { id: 'main-content' };
  assert.deepEqual(AD_SIZES.rail, { base: [300, 600] }, 'AdSense allows sticky units at most 300px wide');
  assert.equal(AD_REQUEST_LIMITS.rail, 1);
  // The rail sits beside the scroller, outside it: a scroller-rooted observer would never see it.
  assert.deepEqual(adRequestObserverInit(scroller, 'rail'), { root: null, rootMargin: '0px 0px' });
  assert.equal(AD_RAIL.minWidth - AD_RAIL.column, 1280, 'from the threshold the content is as wide as the 1280px layout');
  const frame = AD_SIZES.rail.base[0] + 2;
  assert.ok((AD_RAIL.column - frame) / 2 >= 24, 'clear space on both sides of the framed unit, to the window edge and to the content');
  const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes(`@media (min-width: ${AD_RAIL.minWidth}px) and (min-height: ${AD_RAIL.minHeight}px)`), 'styles.css shows the rail at the AD_RAIL threshold');
  assert.ok(css.includes(`--ad-rail-column: ${AD_RAIL.column}px`), 'styles.css reserves the AD_RAIL column');
});

test('a requested slot stays pending until AdSense answers, the loader fails or the timeout passes', () => {
  const t0 = 1000;
  const state = (status: string | null, loaderFailed: boolean, now: number, requestedAt: number | null = t0) => adSlotState({ requestedAt, status }, loaderFailed, now);
  assert.equal(state(null, false, t0, null), 'idle', 'an unrequested slot keeps its place');
  assert.equal(state(null, false, t0 + AD_FILL_TIMEOUT_MS - 1), 'pending');
  assert.equal(state(null, false, t0 + AD_FILL_TIMEOUT_MS), 'timed-out', 'no answer within the timeout collapses it');
  assert.equal(state('filled', false, t0 + 10), 'filled');
  assert.equal(state('unfill-optimized', false, t0 + 10), 'filled', 'a unit AdSense optimized shows what it placed');
  assert.equal(state('unfilled', false, t0 + 10), 'unfilled');
  assert.equal(state(null, true, t0 + 10), 'failed', 'a blocked or failed loader collapses a requested slot');
  assert.equal(state(null, true, t0, null), 'failed', 'and every slot not requested yet');
  assert.equal(state('filled', false, t0 + AD_FILL_TIMEOUT_MS * 3), 'filled', 'a late fill shows even after the timeout');
  assert.equal(state('unfilled', false, t0 + AD_FILL_TIMEOUT_MS * 3), 'unfilled');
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

test('mobile banner stages require distinct slots and use the assigned tab variant only in the experiment', () => {
  assert.equal(mobileBannerArm('experiment', '111', '222', () => 'fixed'), 'fixed');
  assert.equal(mobileBannerArm('experiment', '111', '222', () => 'responsive'), 'responsive');
  assert.equal(mobileBannerArm('responsive', '111', '', () => null), null);
  assert.equal(mobileBannerArm('fixed', '111', '111', () => null), null);
  assert.equal(mobileBannerArm('anchor', '', '', () => null), 'anchor');
  assert.equal(mobileBannerArm('off', '111', '222', () => null), null);
});

test('the mobile trial keeps a tab in its first 50/50 assignment, or skips an unpersistable assignment', () => {
  let stored: string | null = null;
  const storage = { getItem: () => stored, setItem: (_key: string, value: string) => { stored = value; } };
  assert.equal(chooseMobileBanner(storage, () => 0.49), 'fixed');
  assert.equal(chooseMobileBanner(storage, () => 0.5), 'fixed');
  stored = null;
  assert.equal(chooseMobileBanner(storage, () => 0.5), 'responsive');
  assert.equal(chooseMobileBanner(null, () => 0), null);
});

test('the AdSense code goes in the head once, with or without ad units, and only while the site code is on', () => {
  const tag = `<script async src="${adsLoaderUrl(ON)}" crossorigin="anonymous"></script>`;
  assert.equal(adsLoaderHtml(OFF), tag, 'the site code does not wait for the ad units');
  assert.equal(adsLoaderHtml(ON), tag);
  assert.ok(!/adsbygoogle\s*\|\||\.push\(|<ins/.test(tag), 'it requests no ad unit');
  // The page script adds its own loader only when the head has none: one loader per page either way.
  assert.equal(loaderInHead(ON), true);
  for (const off of [{ ...ON, siteCode: false }, { ...ON, client: 'pub-0000000000000001' }]) {
    assert.equal(adsLoaderHtml(off), '');
    assert.equal(loaderInHead(off), false);
  }
});

test('the page of an ad-free song carries no AdSense code and no ad unit; every other page keeps its own', () => {
  const [song] = [...AD_FREE_SONGS];
  assert.ok(song, 'the fixture needs an ad-free song');
  const quiet = pageAds({ songId: song }, ON);
  assert.equal(adsLoaderHtml(quiet), '');
  for (const placement of AD_PLACEMENTS) assert.equal(adSlotHtml(placement, quiet), '', placement);
  for (const page of [{ songId: 'song-of-storms' }, { songId: undefined }, {}]) assert.equal(pageAds(page, ON), ON);
  assert.equal(adsLoaderHtml(pageAds({ noindex: true }, ON)), '', 'a page kept out of search has no ad code either');
  // A renamed or removed song must not leave a stale id that silently protects nothing.
  const ids = new Set(DEMOS.map(demo => demo.id));
  assert.deepEqual([...AD_FREE_SONGS].filter(id => !ids.has(id)), []);
  // Every loader and slot a page builds takes the page's configuration, never the site's directly.
  for (const file of ['components/Head.astro', 'layouts/AppShell.astro', 'components/views/LessonView.astro', 'components/views/CatalogView.astro', 'components/views/PopularView.astro']) {
    const markup = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').split('---').slice(2).join('---');
    assert.doesNotMatch(markup, /adsLoaderHtml\(\)|adSlotHtml\('[a-z-]+'\)|\bADS\b/, file);
  }
  const page = readFileSync(new URL('../src/ui/ads.ts', import.meta.url), 'utf8');
  assert.match(page, /export function startAds\(\): void \{\n  if \(!__ADS__ \|\| !documentHasAds\(\)\) return;/, 'the page script requests nothing on that document');
});

test('the Content-Security-Policy lets the AdSense loader, its requests and its frames through and opens nothing else', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const policy = new Map(/^\s+Content-Security-Policy: (.+)$/m.exec(headers)![1]!.split(';').map(directive => {
    const [name, ...sources] = directive.trim().split(/\s+/);
    return [name!, sources] as const;
  }));
  const allows = (directive: string, host: string) => policy.get(directive)!.some(source => source === `https://${host}` || source.startsWith('https://*.') && host.endsWith(source.slice('https://*'.length)));
  const loader = new URL(adsLoaderUrl(ON)).host;
  // Measured with the loader alone on 2026-12-16: its script and frames come from the loader's host, and it calls the traffic quality hosts.
  for (const directive of ['script-src', 'frame-src', 'connect-src', 'img-src']) assert.ok(allows(directive, loader), directive);
  assert.ok(allows('connect-src', 'ep1.adtrafficquality.google'));
  assert.ok(allows('script-src', 'fundingchoicesmessages.google.com'), "Google's consent message");
  for (const [name, sources] of policy) {
    for (const source of sources) assert.doesNotMatch(source, /^(\*|https?:|'unsafe-eval')$/, `${name} stays a list of named hosts`);
  }
  assert.ok(!policy.get('script-src')!.includes("'unsafe-inline'"));
  assert.deepEqual(policy.get('default-src'), ["'self'"]);
  // Who may frame this site is a separate question from the ad frames it shows.
  assert.deepEqual(policy.get('frame-ancestors'), ["'none'"]);
  assert.match(headers, /^\s+X-Frame-Options: DENY$/m);
});
