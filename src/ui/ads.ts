/**
 * The page side of the ads of `src/site/ads.ts`: every slot is requested once, when it first comes within its
 * placement's `AD_REQUEST_MARGINS` of the visible scroller, and never again in this page load, within the load's
 * `AD_REQUEST_LIMITS`. Supporters and play views get none. Every function is a no-op unless the build has ads on
 * (`__ADS__`), so with ads off the minifier drops this module's ad code from the bundles.
 */
import { ADS, AD_REQUEST_MARGINS, adRequestBudget, adsLoaderUrl, adSlotHtml, adWithinReach, type AdPlacement } from '../site/ads';
import type { AdBox } from './arrival';
import { isSupporter, readSupporter, SUPPORTER_STORAGE } from './supporter';
import { readStored } from './storage';
import { must } from './features/dom';

declare global {
  interface Window { adsbygoogle?: unknown[] }
}

const budget = adRequestBudget();
/** In-feed slots already requested in this page, by their place in the list. */
const requestedFeed = new Map<number, Element>();
let loaderAdded = false;

function supporter(): boolean {
  return isSupporter(readStored(SUPPORTER_STORAGE, readSupporter).value, Date.now());
}

/** Twins of a spent placement (the other list-top or song banner) leave the page instead of showing an empty frame. */
function hideUnrequestable(placement: AdPlacement): void {
  for (const unit of document.querySelectorAll<HTMLElement>(`ins[data-ad-placement="${placement}"]:not([data-ad-requested])`)) unit.closest<HTMLElement>('.ad-slot')!.dataset.adSpent = 'true';
}

function request(unit: HTMLElement): void {
  const placement = unit.dataset.adPlacement as AdPlacement;
  if (unit.dataset.adRequested || !budget.take(placement)) return;
  if (placement === 'feed') requestedFeed.set(Number(unit.closest<HTMLElement>('[data-feed-ad]')?.dataset.feedAd), unit);
  unit.dataset.adRequested = 'true';
  if (budget.spent(placement)) hideUnrequestable(placement);
  if (!loaderAdded) {
    loaderAdded = true;
    const script = document.createElement('script');
    script.async = true;
    script.src = adsLoaderUrl(ADS);
    script.crossOrigin = 'anonymous';
    document.head.append(script);
  }
  (window.adsbygoogle ??= []).push({});
}

/**
 * The in-feed slot for the `index`-th place of the Songbook list, or null. It takes no space until it is requested
 * (styles.css), so the places a page load never reaches leave no gap. A slot requested earlier keeps its markup while
 * it is on the page; once a redraw has removed it, its place stays empty rather than ask for another ad.
 */
export function feedAdHtml(index: number): string | null {
  if (!__ADS__) return null;
  if (requestedFeed.get(index)?.isConnected === false) return null;
  const slot = adSlotHtml('feed', ADS);
  return slot && `<div class="feed-ad" data-feed-ad="${index}">${slot}</div>`;
}

/** The Songbook's in-feed slots in the scroller's content, in list order, for a Songbook place kept without them. */
export function feedAdBoxes(scroller: HTMLElement): AdBox[] {
  if (!__ADS__) return [];
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
  return [...document.querySelectorAll<HTMLElement>('#demos .feed-ad')].map(slot => {
    const box = slot.getBoundingClientRect();
    return { top: box.top - origin, height: box.height };
  });
}

/** Start the slots: a supporter's are hidden, the others are requested as they near the screen. */
export function startAds(): void {
  if (!__ADS__) return;
  if (supporter()) { document.documentElement.dataset.ads = 'off'; return; }
  // The scroller is the root: with the viewport as root its clipping hides every unit below its visible part, so a
  // margin would reach nothing. Hidden slots (another view, a phone or wide layout's twin) never intersect, so they are
  // never requested. An empty in-feed slot has no height and hides its frame, so its place in the list is what nears.
  const scroller = must('#main-content');
  const observers = new Map<number, IntersectionObserver>();
  const observerFor = (margin: number): IntersectionObserver => {
    const known = observers.get(margin);
    if (known) return known;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        // A report describes an earlier frame; a box that has since moved away waits for a fresh report.
        const shown = entry.target.getClientRects().length > 0;
        if (shown && adWithinReach(entry.target.getBoundingClientRect(), scroller.getBoundingClientRect(), margin)) request(entry.target.matches('ins') ? entry.target as HTMLElement : entry.target.querySelector<HTMLElement>('ins')!);
        else observer.observe(entry.target);
      }
    }, { root: scroller, rootMargin: `${margin}px 0px` });
    observers.set(margin, observer);
    return observer;
  };
  const watch = (root: ParentNode) => {
    for (const unit of root.querySelectorAll<HTMLElement>('ins.adsbygoogle:not([data-ad-requested])')) {
      observerFor(AD_REQUEST_MARGINS[unit.dataset.adPlacement as AdPlacement]).observe(unit.closest('.feed-ad') ?? unit);
    }
  };
  watch(document);
  const songList = must('#demos');
  new MutationObserver(() => watch(songList)).observe(songList, { childList: true });
}
