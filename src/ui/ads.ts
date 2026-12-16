/**
 * The page side of the ads of `src/site/ads.ts`: every slot is requested once, when it first comes within its
 * placement's `AD_REQUEST_MARGINS` of the visible scroller (the rail: once it shows), and never again in this page
 * load, within the load's `AD_REQUEST_LIMITS`. Each slot carries its `adSlotState` in `data-ad-state`; the styles
 * collapse the empty ones. Play views get none. Every function is a no-op unless the build has ads on
 * (`__ADS__`), so with ads off the minifier drops this module's ad code from the bundles.
 */
import { ADS, MOBILE_BANNER, pageHasAds, mobileBannerArm, AD_FILL_TIMEOUT_MS, AD_REQUEST_MARGINS, adRequestBudget, adRequestObserverInit, adsLoaderUrl, adSlotHtml, loaderInHead, adSlotState, adWithinReach, type AdPlacement } from '../site/ads';
import { readStored, sessionStore, writeStored, type StorageLike } from './storage';
import { parseLocation } from './route';
import { everywhere, must } from './features/dom';

declare global {
  interface Window { adsbygoogle?: unknown[] & { loaded?: boolean } }
}

const budget = adRequestBudget();
/** In-feed slots already requested in this page, by their place in the list. */
const requestedFeed = new Map<number, Element>();
/** When each requested unit was requested (`performance.now()`). */
const requestedAt = new Map<Element, number>();
let loaderAdded = false;
let loaderFailed = false;
let songDocument = false;

let pageAllowsAds: boolean | undefined;
/**
 * Whether the document may request ads: the one built for an ad-free song (`AD_FREE_SONGS`) carries no loader and
 * never asks for an ad, whatever view it shows later. Read from the address the document loaded at.
 */
function documentHasAds(): boolean {
  if (pageAllowsAds === undefined) {
    const route = parseLocation(import.meta.env.BASE_URL, location.pathname, location.hash);
    pageAllowsAds = pageHasAds({ songId: route.view === 'song' ? route.songId : null });
  }
  return pageAllowsAds;
}

export function chooseMobileBanner(storage: StorageLike | null = sessionStore() ?? null, random = Math.random): 'fixed' | 'responsive' | null {
  const key = 'ocarina.mobile-banner.v1';
  const { value } = readStored(key, arm => arm === 'fixed' || arm === 'responsive' ? arm : null, storage);
  if (value) return value;
  const arm = random() < 0.5 ? 'fixed' : 'responsive';
  return writeStored(key, arm, storage) ? arm : null;
}

function configureMobileBanner(): void {
  if (MOBILE_BANNER.stage === 'off') return;
  const route = parseLocation(import.meta.env.BASE_URL, location.pathname, location.hash);
  songDocument = route.view === 'song' && !!document.querySelector('.app.is-song-lesson');
  if (!songDocument) return;
  if (matchMedia('(min-width: 800px)').matches) {
    document.documentElement.dataset.mobileBanner = 'outside';
    return;
  }
  const { stage, fixedSlot, responsiveSlot } = MOBILE_BANNER;
  const arm = mobileBannerArm(stage, fixedSlot, responsiveSlot, chooseMobileBanner);
  document.documentElement.dataset.mobileBanner = arm ?? 'unassigned';
  if (arm === 'anchor') { addLoader(); return; }
  if (!arm) return;
  const unit = document.querySelector<HTMLElement>('.ad-slot--lesson .ad-unit');
  if (unit) unit.dataset.adSlot = arm === 'responsive' ? responsiveSlot : fixedSlot;
}

/** A Google-managed overlay lives for the document that requested it. */
export function anchorDocument(): boolean {
  return __ADS__ && MOBILE_BANNER.stage === 'anchor' && songDocument && loaderAdded;
}

/** Twins of a spent placement (the other list-top or song banner) leave the page instead of showing an empty frame. */
function hideUnrequestable(placement: AdPlacement): void {
  for (const unit of everywhere<HTMLElement>(`ins[data-ad-placement="${placement}"]:not([data-ad-requested])`)) unit.closest<HTMLElement>('.ad-slot')!.dataset.adSpent = 'true';
}

/** Writes a slot's `adSlotState` from its unit's request time and AdSense status, at `now`. */
function settle(unit: Element, now = performance.now()): void {
  const slot = unit.closest<HTMLElement>('.ad-slot')!;
  slot.dataset.adState = adSlotState({ requestedAt: requestedAt.get(unit) ?? null, status: unit.getAttribute('data-ad-status') }, loaderFailed, now);
}

/** Watches `data-ad-status`, which AdSense sets on a unit once its request is answered. */
let answers: MutationObserver | undefined;

/** The loader failed or an ad blocker stopped it: every slot on the page collapses, and none is requested again. */
function loaderFailure(): void {
  loaderFailed = true;
  for (const unit of everywhere('ins.ad-unit')) settle(unit);
}

/** The loader ran: it marks the queue as loaded. A blocker can fail the request or answer with a script that never does. */
function checkLoader(): void {
  if (!window.adsbygoogle?.loaded) loaderFailure();
}

/** Starts watching the one AdSense loader of the page: the one of the `<head>` (`loaderInHead`), else one added here. */
function addLoader(): void {
  loaderAdded = true;
  if (loaderInHead(ADS)) {
    // It may have loaded or failed before this script ran; the window's load event waits for it either way.
    if (document.readyState === 'complete') checkLoader();
    else window.addEventListener('load', checkLoader, { once: true });
    return;
  }
  const script = document.createElement('script');
  script.async = true;
  script.src = adsLoaderUrl(ADS);
  script.crossOrigin = 'anonymous';
  script.addEventListener('error', loaderFailure);
  script.addEventListener('load', checkLoader);
  document.head.append(script);
}

function request(unit: HTMLElement): void {
  const placement = unit.dataset.adPlacement as AdPlacement;
  if (placement === 'song-banner') {
    const arm = document.documentElement.dataset.mobileBanner;
    if (arm === 'anchor' || arm === 'unassigned') return;
    if (arm === 'outside' && unit.closest('.ad-slot--lesson')) return;
  }
  // Google's wide-screen switch starts above 1000px. A tablet song document in the gap must not start its loader.
  if (MOBILE_BANNER.stage === 'anchor' && songDocument && document.documentElement.dataset.mobileBanner === 'outside' && matchMedia('(max-width: 1000px)').matches) return;
  if (unit.dataset.adRequested || loaderFailed || !budget.take(placement)) return;
  if (placement === 'feed') requestedFeed.set(Number(unit.closest<HTMLElement>('[data-feed-ad]')?.dataset.feedAd), unit);
  unit.dataset.adRequested = 'true';
  if (budget.spent(placement)) hideUnrequestable(placement);
  const at = performance.now();
  const deadline = at + AD_FILL_TIMEOUT_MS;
  requestedAt.set(unit, at);
  settle(unit, at);
  (answers ??= new MutationObserver(records => { for (const record of records) settle(record.target as Element); })).observe(unit, { attributeFilter: ['data-ad-status'] });
  setTimeout(() => settle(unit, Math.max(performance.now(), deadline)), AD_FILL_TIMEOUT_MS);
  // Each push fills the first unprocessed ins.adsbygoogle of the page, so only a requested unit carries the class.
  unit.classList.add('adsbygoogle');
  if (!loaderAdded) addLoader();
  (window.adsbygoogle ??= []).push({});
}

/**
 * The in-feed slot for the `index`-th place of the Songbook list, or null. It takes no space until it is requested
 * (styles.css), so the places a page load never reaches leave no gap. A slot requested earlier keeps its markup while
 * it is on the page; once a redraw has removed it, its place stays empty rather than ask for another ad.
 */
export function feedAdHtml(index: number): string | null {
  if (!__ADS__ || !documentHasAds()) return null;
  if (requestedFeed.get(index)?.isConnected === false) return null;
  const slot = adSlotHtml('feed', ADS);
  return slot && `<div class="feed-ad" data-feed-ad="${index}">${slot}</div>`;
}

/** Start the slots: each is requested as it nears the screen. */
export function startAds(): void {
  if (!__ADS__ || !documentHasAds()) return;
  configureMobileBanner();
  // Hidden slots (another view, a phone or wide layout's twin, the rail below its threshold) never intersect; an empty
  // in-feed place is watched by its own box.
  const scroller = must('#main-content');
  const observers = new Map<AdPlacement, IntersectionObserver>();
  const observerFor = (placement: AdPlacement): IntersectionObserver => {
    const known = observers.get(placement);
    if (known) return known;
    const init = adRequestObserverInit(scroller, placement);
    const margin = AD_REQUEST_MARGINS[placement];
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const shown = entry.target.getClientRects().length > 0;
        const view = init.root ? scroller.getBoundingClientRect() : { top: 0, bottom: innerHeight };
        if (shown && adWithinReach(entry.target.getBoundingClientRect(), view, margin)) request(entry.target.matches('ins') ? entry.target as HTMLElement : entry.target.querySelector<HTMLElement>('ins')!);
        else observer.observe(entry.target);
      }
    }, init);
    observers.set(placement, observer);
    return observer;
  };
  const pending = 'ins.ad-unit:not([data-ad-requested])';
  const watch = (units: Iterable<HTMLElement>) => {
    for (const unit of units) observerFor(unit.dataset.adPlacement as AdPlacement).observe(unit.closest('.feed-ad') ?? unit);
  };
  // Units of the views not on the page yet are watched too: they cannot intersect until their view shows.
  watch(everywhere<HTMLElement>(pending));
  const songList = must('#demos');
  new MutationObserver(() => watch(songList.querySelectorAll<HTMLElement>(pending))).observe(songList, { childList: true });
}
