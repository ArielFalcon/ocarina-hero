/**
 * The page side of the ads of `src/site/ads.ts`: every slot is requested once, when it first nears the screen, and
 * never again in this page load. Supporters and play views get none. Every function is a no-op unless the build has
 * ads on (`__ADS__`), so with ads off the minifier drops this module's ad code from the bundles.
 */
import { ADS, adsLoaderUrl, adSlotHtml, FEED_AD_LIMIT } from '../site/ads';
import { isSupporter, readSupporter, SUPPORTER_STORAGE } from './supporter';
import { readStored } from './storage';

declare global {
  interface Window { adsbygoogle?: unknown[] }
}

/** In-feed slots already requested in this page, by their place in the list. */
const requestedFeed = new Map<number, Element>();
let loaderAdded = false;

function supporter(): boolean {
  return isSupporter(readStored(SUPPORTER_STORAGE, readSupporter).value, Date.now());
}

function request(unit: HTMLElement): void {
  if (unit.dataset.adRequested) return;
  if (unit.dataset.adPlacement === 'feed') {
    if (requestedFeed.size >= FEED_AD_LIMIT) return;
    requestedFeed.set(Number(unit.closest<HTMLElement>('[data-feed-ad]')?.dataset.feedAd), unit);
  }
  unit.dataset.adRequested = 'true';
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
 * The in-feed slot for the `index`-th place of the Songbook list, or null. A slot requested earlier keeps its markup
 * while it is on the page; once a redraw has removed it, its place stays empty rather than ask for another ad.
 */
export function feedAdHtml(index: number): string | null {
  if (!__ADS__ || index >= FEED_AD_LIMIT) return null;
  if (requestedFeed.get(index)?.isConnected === false) return null;
  const slot = adSlotHtml('feed', ADS);
  return slot && `<div class="feed-ad" data-feed-ad="${index}">${slot}</div>`;
}

/** Start the slots: a supporter's are hidden, the others are requested as they near the screen. */
export function startAds(): void {
  if (!__ADS__) return;
  if (supporter()) { document.documentElement.dataset.ads = 'off'; return; }
  // Hidden slots (another view, a phone or wide layout's twin) never intersect, so they are never requested.
  const near = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      near.unobserve(entry.target);
      request(entry.target as HTMLElement);
    }
  }, { rootMargin: '200px 0px' });
  const watch = (root: ParentNode) => { for (const unit of root.querySelectorAll<HTMLElement>('ins.adsbygoogle:not([data-ad-requested])')) near.observe(unit); };
  watch(document);
  // The Songbook redraws its list, in-feed slots included.
  new MutationObserver(() => watch(document.querySelector('#demos') ?? document)).observe(document.querySelector('#demos') ?? document.body, { childList: true });
  // The quick player opens under the bottom strip, which then rises above it: the player moves down by the strip's height.
  const strip = document.querySelector<HTMLElement>('.ad-slot--bottom-strip');
  if (strip) new ResizeObserver(() => strip.parentElement?.style.setProperty('--ad-strip-space', `${strip.offsetHeight}px`)).observe(strip);
}
