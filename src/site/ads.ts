/**
 * Google AdSense, the single source of the ad configuration. Ads are manual ad units with a size reserved per
 * placement, each requested once per page load when it nears the screen (`AD_REQUEST_MARGINS`);
 * nothing refreshes them.
 * While `enabled` is false the build carries no ad unit, no ad markup and no reserved space. The AdSense code of every
 * page's `<head>` is a separate switch (`siteCode`): it lets AdSense review and recognise the site and places no ad by
 * itself while Auto ads are off in the AdSense account. A page takes its configuration from `pageAds`, which turns both
 * off on the pages of `AD_FREE_SONGS`. Activation steps (slot ids, Content-Security-Policy, consent)
 * are in docs/project-notes.md, "Ads (AdSense)".
 */
import { ADSENSE_CLIENT } from './config';

/**
 * Where ads may appear: above a song's notes (`song-banner`, in the page header on wide screens), under its Up next
 * strip (`song-rect`), at the start of the Songbook and Popular lists on phones (`list-top`, inside the scroller so it
 * scrolls away like the songs: AdSense allows no sticky ad on phones), between letter groups of the Songbook list
 * (`feed`) and, on wide desktop windows, in a column of its own left of the scroller (`rail`, see `AD_RAIL`).
 */
export const AD_PLACEMENTS = ['song-banner', 'song-rect', 'list-top', 'feed', 'rail'] as const;
export type AdPlacement = typeof AD_PLACEMENTS[number];

export interface AdsConfig {
  /** The manual ad units of `slots`. */
  readonly enabled: boolean;
  /** The AdSense code (its loader script) in the `<head>` of every indexable page, with or without ad units. */
  readonly siteCode: boolean;
  /** The AdSense publisher id, `ca-pub-` and 16 digits. */
  readonly client: string;
  /** The AdSense ad unit id of each placement; a placement without one shows nothing. */
  readonly slots: Readonly<Record<AdPlacement, string>>;
}

export type MobileBannerStage = 'off' | 'experiment' | 'fixed' | 'responsive' | 'anchor';
/** Only the anchor window uses Auto ads. The fixed and responsive IDs are exclusive to mobile assignments. */
export const MOBILE_BANNER = {
  stage: 'experiment' as MobileBannerStage,
  fixedSlot: '3420847471',
  responsiveSlot: '4159214078',
};

export const ADS: AdsConfig = {
  enabled: false,
  siteCode: true,
  client: ADSENSE_CLIENT,
  slots: { 'song-banner': '3309166839', 'song-rect': '', 'list-top': '', feed: '', rail: '' },
};

/**
 * Songs whose pages carry no ad code and no ad unit, by id. They stay in the songbook, but their subject is one that
 * Google's Publisher Policies keep ads away from (sensitive events), so nothing of AdSense loads on their pages.
 */
export const AD_FREE_SONGS: ReadonlySet<string> = new Set(['catalogue-we-are-charlie-kirk']);

/** Whether a page may carry ads: not one kept out of search (it has no content of its own), not the page of an ad-free song. */
export function pageHasAds(page: { readonly songId?: string | null; readonly noindex?: boolean }): boolean {
  return !page.noindex && !(page.songId && AD_FREE_SONGS.has(page.songId));
}

/** The ad configuration a page is built with: `config`, or everything off where `pageHasAds` says no. Every loader and slot of a page takes it. */
export function pageAds(page: Parameters<typeof pageHasAds>[0], config: AdsConfig = ADS): AdsConfig {
  return pageHasAds(page) ? config : { ...config, enabled: false, siteCode: false };
}

/** The active stage and its independently reportable units determine the format for this tab. */
export function mobileBannerArm(stage: MobileBannerStage, fixedSlot: string, responsiveSlot: string, choose: () => 'fixed' | 'responsive' | null) {
  if (stage === 'anchor') return 'anchor';
  if (stage === 'off' || !fixedSlot || !responsiveSlot || fixedSlot === responsiveSlot) return null;
  return stage === 'experiment' ? choose() : stage;
}

type AdSize = readonly [width: number, height: number];

/**
 * Reserved ad size per placement, in CSS pixels: `base` wherever no other size applies (on phones, for every placement
 * but the rail, which shows only from `AD_RAIL.minWidth`), from the 800px layout breakpoint (`wide`), on phones at least
 * 808px tall (`tall`: there the song banner's extra 50px still keeps the staff, the Play row and the pad above the
 * bottom navigation) and, where the phone size does not fit, below 390px (`narrow`: the Songbook column beside the
 * letter rail is 302px wide at 390px). The styles hide a placement where it has no room. CSS media queries pick the
 * size, so it is fixed from the first paint.
 */
export const AD_SIZES: Readonly<Record<AdPlacement, { readonly base: AdSize; readonly wide?: AdSize; readonly tall?: AdSize; readonly narrow?: AdSize }>> = {
  'song-banner': { base: [320, 50], wide: [468, 60], tall: [320, 100] },
  'song-rect': { base: [300, 250], wide: [300, 250] },
  'list-top': { base: [320, 50] },
  feed: { base: [300, 250], wide: [728, 90], narrow: [250, 250] },
  rail: { base: [300, 600] },
};

/**
 * The desktop rail: a 300x600 unit that stays in view in a column left of the scroller, on song lessons and the
 * Songbook and Popular lists. AdSense allows sticky units on desktop only, at most 300px wide, never overlapping or too
 * close to content, navigation, scrollbars or another ad (https://support.google.com/adsense/answer/10734935). It shows
 * from `minWidth` (the content then keeps the width of the 1280px layout) and `minHeight` (the band, the framed unit and
 * clear space above and below it fit). The column (`column`, `--ad-rail-column` in styles.css) is held while the request
 * is pending and gives its width back to the content when the slot ends up empty.
 */
export const AD_RAIL = { minWidth: 1640, minHeight: 720, column: 360 } as const;

/**
 * Ad requests one page load may make per placement: one unit each (the twins of a placement, such as the Songbook
 * and Popular list-top units, share it) and four in-feed ads, wherever in the list the visitor scrolls.
 */
export const AD_REQUEST_LIMITS: Readonly<Record<AdPlacement, number>> = { 'song-banner': 1, 'song-rect': 1, 'list-top': 1, feed: 4, rail: 1 };
/**
 * How far beyond the visible part of the scroller (`#main-content`), in CSS pixels, a unit is requested; a negative
 * margin asks that much of it to show first. The song rect starts under the fold on most phones and most song views
 * never scroll to it, and a song page can load with a sliver of it above the navigation (when Up next is hidden), so it
 * waits until 50px of it show, a fifth of its height; the next 75px of scroll, to half of it in view, are the time the
 * ad has to render. An empty in-feed place opens 200px ahead, so opening it never moves rows on screen. The song banner
 * and list-top units are on the first screen; the rail, outside the scroller, is requested as soon as it shows.
 */
export const AD_REQUEST_MARGINS: Readonly<Record<AdPlacement, number>> = { 'song-banner': 200, 'song-rect': -50, 'list-top': 200, feed: 200, rail: 0 };
/**
 * How long a requested slot may stay without an answer before it collapses, in milliseconds. A slot on the first screen
 * holds an empty labelled frame (or the rail's column) while it waits; past twice the 2.5s "good" Largest Contentful
 * Paint budget it reads as broken. A fill that arrives later still shows (`adSlotState`).
 */
export const AD_FILL_TIMEOUT_MS = 5000;
/** Songs between two in-feed slots, and before the first one, so none shows on the first screen. */
export const FEED_AD_SPACING = 12;

const CLIENT_ID = /^ca-pub-\d{16}$/;

export function adsActive(config: AdsConfig): boolean {
  return config.enabled && CLIENT_ID.test(config.client);
}

export function adsLoaderUrl(config: AdsConfig): string {
  return `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${config.client}`;
}

/** Whether every page's `<head>` carries the AdSense loader. The page script then reuses it and never adds a second one. */
export function loaderInHead(config: AdsConfig): boolean {
  return config.siteCode && CLIENT_ID.test(config.client);
}

/** The AdSense code for a page's `<head>`, as AdSense gives it; empty while `siteCode` is off. It requests no ad unit. */
export function adsLoaderHtml(config: AdsConfig = ADS): string {
  return loaderInHead(config) ? `<script async src="${adsLoaderUrl(config)}" crossorigin="anonymous"></script>` : '';
}

/**
 * One ad slot: a quiet labelled frame that reserves its size, with the ad unit the page requests when it nears the
 * screen. The unit becomes an `adsbygoogle` element only when it is requested (src/ui/ads.ts): each AdSense push fills
 * the first unprocessed `ins.adsbygoogle` of the page, hidden ones included, so no other unit may carry the class.
 * `variant` tells apart two elements of one placement (the song banner of the header and of the lesson).
 * Empty while ads are off or the placement has no ad unit.
 */
export function adSlotHtml(placement: AdPlacement, config: AdsConfig = ADS, variant = ''): string {
  const slot = config.slots[placement];
  if (!adsActive(config) || !slot) return '';
  const { base, ...variants } = AD_SIZES[placement];
  const size = [`--ad-w:${base[0]}px;--ad-h:${base[1]}px`, ...(['wide', 'tall', 'narrow'] as const).flatMap(key => {
    const box = variants[key];
    return box ? [`--ad-w-${key}:${box[0]}px;--ad-h-${key}:${box[1]}px`] : [];
  })].join(';');
  return `<aside class="ad-slot ad-slot--${placement}${variant ? ` ad-slot--${variant}` : ''}" aria-label="Advertisement" style="${size}">`
    + '<span class="ad-label" aria-hidden="true">Advertisement</span>'
    + `<ins class="ad-unit" data-ad-client="${config.client}" data-ad-slot="${slot}" data-ad-placement="${placement}"></ins></aside>`;
}

/**
 * Rows of the Songbook list before which an in-feed slot goes, along the whole list: at the first letter group that
 * starts at least `FEED_AD_SPACING` songs after the list's start or the previous slot. A page load fills only the
 * slots it reaches, up to its `AD_REQUEST_LIMITS.feed`, so a visit that lands mid-list still has slots near it.
 * `letters` holds, per song row, the letter it starts a group of, if any.
 */
export function feedAdPositions(letters: readonly (string | undefined)[]): number[] {
  const positions: number[] = [];
  let since = 0;
  letters.forEach((letter, index) => {
    if (letter !== undefined && since >= FEED_AD_SPACING) {
      positions.push(index);
      since = 0;
    }
    since++;
  });
  return positions;
}

/**
 * The IntersectionObserver settings that request a placement's units. The root is the scroller (`#main-content`): with
 * the viewport as root, the scroller's clipping hides every unit below its visible part and no margin reaches them. The
 * rail lives beside the scroller, not in it, so the viewport (`null`) watches it.
 */
export function adRequestObserverInit<Root>(scroller: Root, placement: AdPlacement): { root: Root | null; rootMargin: string } {
  return { root: placement === 'rail' ? null : scroller, rootMargin: `${AD_REQUEST_MARGINS[placement]}px 0px` };
}

/**
 * What a slot shows: `idle` before its request, `pending` while AdSense works on it, `filled` once it shows an ad, and
 * three empty endings that collapse it with no frame, label or reserved space (styles.css): `unfilled` (AdSense found no
 * ad and set `data-ad-status="unfilled"` on the unit, https://support.google.com/adsense/answer/10762946), `failed` (the
 * loader failed or was blocked: every slot, requested or not) and `timed-out` (no answer within `AD_FILL_TIMEOUT_MS`).
 * `unfill-optimized` means AdSense placed something of its own in the unit, so it shows. An answer always wins over the
 * timeout: a late fill shows. `status` is the unit's `data-ad-status`, `requestedAt` the request time or null.
 */
export type AdSlotState = 'idle' | 'pending' | 'filled' | 'unfilled' | 'failed' | 'timed-out';
export function adSlotState(slot: { readonly requestedAt: number | null; readonly status: string | null }, loaderFailed: boolean, now: number): AdSlotState {
  if (slot.status === 'filled' || slot.status === 'unfill-optimized') return 'filled';
  if (slot.status === 'unfilled') return 'unfilled';
  if (loaderFailed) return 'failed';
  if (slot.requestedAt === null) return 'idle';
  return now - slot.requestedAt >= AD_FILL_TIMEOUT_MS ? 'timed-out' : 'pending';
}

/**
 * Whether a unit, or an empty in-feed place, is within `margin` pixels of the visible span of the scroller, vertically.
 * The page checks it again when an intersection report arrives: a report describes an earlier frame, and on a phone a
 * song page still moves the song rect down while its pad is built.
 */
export function adWithinReach(box: { readonly top: number; readonly bottom: number }, view: { readonly top: number; readonly bottom: number }, margin: number): boolean {
  return box.bottom >= view.top - margin && box.top <= view.bottom + margin;
}

/** Counts the ad requests of one page load and refuses those beyond `AD_REQUEST_LIMITS`. */
export function adRequestBudget(limits: Readonly<Record<AdPlacement, number>> = AD_REQUEST_LIMITS) {
  const made = new Map<AdPlacement, number>();
  const spent = (placement: AdPlacement): boolean => (made.get(placement) ?? 0) >= limits[placement];
  return {
    spent,
    /** Spends one request of `placement`; false when its limit is reached. */
    take(placement: AdPlacement): boolean {
      if (spent(placement)) return false;
      made.set(placement, (made.get(placement) ?? 0) + 1);
      return true;
    },
  };
}
