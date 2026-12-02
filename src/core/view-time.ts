/**
 * Visible time per view: how long each song, Songbook or Popular view stays on screen. It sizes the in-view ad
 * refresh decision (a slot may refresh after 30 to 60 s in view), so only time with the page visible counts.
 * A view is one route of the app: the first one arrives with the page load (every song is its own page), later ones
 * by in-page navigation between the hash views. Each view gets a random id that names nothing but that view; no visitor or session data is kept.
 * A view also reports how deep its content was scrolled, to see how far down a placement would still be seen.
 * A song view names its catalogue song, so time and suggestions can be read per song.
 */
import type { PageHandoff } from './usage-counters';

export const VIEW_KINDS = ['song', 'songbook', 'popular', 'other'] as const;
export type ViewKind = typeof VIEW_KINDS[number];
export const VIEW_DEVICES = ['mobile', 'desktop'] as const;
export type ViewDevice = typeof VIEW_DEVICES[number];
export const VIEW_WIDTH_BANDS = ['under-800', '800-1099', '1100-plus'] as const;
export type ViewWidthBand = typeof VIEW_WIDTH_BANDS[number];
/** Media query results use the same fractional CSS pixel boundaries as the layout. */
export function widthBand(wide: boolean, extraWide: boolean): ViewWidthBand {
  return extraWide ? '1100-plus' : wide ? '800-1099' : 'under-800';
}
/**
 * How the view was reached: `load` is a page load from outside the site (a search result, a shared link, a typed address,
 * a reload or the history buttons); `internal` a page load from a link or button of another page of the site; `suggestion`
 * such a load from a song suggestion; `spa` an in-page navigation between the hash views. See `arrivalEntry`.
 */
export const VIEW_ENTRIES = ['load', 'spa', 'suggestion', 'internal'] as const;
export type ViewEntry = typeof VIEW_ENTRIES[number];
/** The suggestion experiment arm of the visit: `control` keeps the old next-song behavior, `ranked` shows ranked suggestions. */
export const VIEW_ARMS = ['control', 'ranked'] as const;
export type ViewArm = typeof VIEW_ARMS[number];

export const BANNER_ARMS = ['fixed', 'responsive', 'anchor'] as const;
export type BannerArm = typeof BANNER_ARMS[number];

export const DAY_MS = 86_400_000;
/** Longer visible times are reported as this. */
export const MAX_VIEW_SECONDS = 6 * 3600;
/** Deeper scrolls, in CSS pixels, are reported as this. */
export const MAX_VIEW_DEPTH = 100_000;

export interface ViewReport {
  view: string;
  /** UTC day the view began, as whole days since the epoch. */
  day: number;
  kind: ViewKind;
  device: ViewDevice;
  entry: ViewEntry;
  /** Coarse CSS viewport width at entry; absent from older clients. */
  widthBand?: ViewWidthBand;
  /** Whole visible seconds so far; every report of a view carries its total, never an increment. */
  seconds: number;
  /** Initial mobile song page assignment, independent of ad fill. */
  bannerArm?: BannerArm;
  /** Whether playback or practice began on this view. */
  engaged?: boolean;
  /** Absent for visits outside the experiment and for tabs older than it. */
  arm?: ViewArm;
  /** Deepest scroll of the view so far, in whole CSS pixels from its top; absent from tabs older than the measure. */
  depth?: number;
  /** The catalogue song of a song view; absent from other views and from tabs older than the measure. */
  song?: string;
}

interface OpenView {
  report: Omit<ViewReport, 'seconds'>;
  key: string;
  visibleMs: number;
  visibleSince: number | null;
  reportedSeconds: number;
  depth: number;
  reportedDepth: number;
  reportedEngaged: boolean;
}

/** The measured view for an app view: a lesson with a song is that song; a lesson without one is free play. */
export function measuredView(view: 'catalog' | 'popular' | 'lesson' | 'workshop' | 'settings', songId: string | null): { kind: ViewKind; key: string } {
  if (view === 'lesson') return songId ? { kind: 'song', key: `song:${songId}` } : { kind: 'other', key: 'free' };
  if (view === 'catalog') return { kind: 'songbook', key: view };
  if (view === 'popular') return { kind: 'popular', key: view };
  return { kind: 'other', key: view };
}

/** The song of a view key from `measuredView`, or null for another view. */
export function songOfView(key: string): string | null {
  return key.startsWith('song:') ? key.slice('song:'.length) : null;
}

export interface ViewTimerOptions {
  now(): number;
  device(): ViewDevice;
  widthBand?(): ViewWidthBand | undefined;
  id(): string;
  bannerArm?(): BannerArm | undefined;
  /** The visit's experiment arm, when it has one. */
  arm?(): ViewArm | undefined;
  /** How the page was reached, asked once for the first view the page shows (its key); `load` when absent. */
  arrival?(key: string): ViewEntry;
}

/** A click that left a page names its destination for this long; a later page is not its destination. */
export const HANDOFF_MAX_AGE_MS = 5 * 60_000;

export interface ArrivalFacts {
  /** The Navigation Timing type of the page load. */
  arrival: 'navigate' | 'reload' | 'back_forward' | 'prerender';
  /** What the click that left the previous page of the tab wrote for this page, if anything. */
  handoff: PageHandoff | null;
  /** The page's referrer is a page of this site. */
  referrerInternal: boolean;
  now: number;
}

/**
 * How the page's first view (`key`) was reached. The root is the click that leaves a page: it hands its destination,
 * how it was chosen and the song it left to the next page of the tab, in session storage (`src/ui/session-history.ts`),
 * and that page reads it once. A same-origin referrer also counts as internal, for links from pages that do not run the
 * app (the hubs, the info pages) and for tabs where session storage is blocked. A reload or the history buttons bring
 * back a page already reached, so they stay `load` whatever their referrer.
 */
export function arrivalEntry(key: string, facts: ArrivalFacts): ViewEntry {
  const matched = handoffFor(key, facts);
  if (matched) return matched.via === 'suggestion' ? 'suggestion' : 'internal';
  return facts.arrival === 'navigate' && facts.referrerInternal ? 'internal' : 'load';
}

/**
 * The handoff when this page is the navigation its click started: a fresh load from a page of the site, to the view the
 * handoff names, soon after. A click whose navigation was cancelled leaves its handoff behind; without the same-origin
 * referrer a later typed or bookmarked visit of that page would be credited to it.
 */
export function handoffFor(key: string, { arrival, handoff, referrerInternal, now }: ArrivalFacts): PageHandoff | null {
  if (arrival !== 'navigate' || !referrerInternal || !handoff) return null;
  return handoff.to === key && handoff.at <= now && now - handoff.at < HANDOFF_MAX_AGE_MS ? handoff : null;
}

export interface ViewTimer {
  /** The route now on screen, with its song for a song view; entering the view already open (same key) continues it. True when a view began. */
  enter(kind: ViewKind, key: string, visible: boolean, song?: string): boolean;
  /** The view's content is scrolled `offset` pixels down; only its deepest point is kept. */
  scrolled(offset: number): void;
  setVisible(visible: boolean): void;
  engaged(song: string): void;
  /** Reports for closed views and for the open view's time gained since its last report; closed views leave here. */
  take(): ViewReport[];
  /** Closed views not yet taken. */
  closedCount(): number;
}

export function createViewTimer({ now, device, id, widthBand = () => undefined, bannerArm = () => undefined, arm = () => undefined, arrival = () => 'load' }: ViewTimerOptions): ViewTimer {
  let current: OpenView | null = null;
  let closed: OpenView[] = [];
  let firstShown = false;

  const pause = (view: OpenView, at: number): void => {
    if (view.visibleSince === null) return;
    view.visibleMs += at - view.visibleSince;
    view.visibleSince = null;
  };
  const due = (view: OpenView, at: number): ViewReport | null => {
    const running = view.visibleSince === null ? 0 : at - view.visibleSince;
    const seconds = Math.min(MAX_VIEW_SECONDS, Math.floor((view.visibleMs + running) / 1000));
    if (seconds < 1 || seconds <= view.reportedSeconds && view.depth <= view.reportedDepth && (!view.report.engaged || view.reportedEngaged)) return null;
    view.reportedSeconds = seconds;
    view.reportedDepth = view.depth;
    view.reportedEngaged = !!view.report.engaged;
    return { ...view.report, seconds, depth: view.depth };
  };

  return {
    enter(kind, key, visible, song) {
      if (current?.key === key) return false;
      const at = now();
      const entry: ViewEntry = firstShown ? 'spa' : arrival(key);
      firstShown = true;
      if (current) { pause(current, at); closed.push(current); }
      const visitArm = arm();
      const band = widthBand();
      const viewDevice = device();
      const banner = entry !== 'spa' && kind === 'song' && viewDevice === 'mobile' ? bannerArm() : undefined;
      current = {
        report: { view: id(), day: Math.floor(at / DAY_MS), kind, device: viewDevice, entry, ...banner && { bannerArm: banner, engaged: false }, ...band && { widthBand: band }, ...visitArm && { arm: visitArm }, ...song && { song } },
        key,
        visibleMs: 0,
        visibleSince: visible ? at : null,
        reportedSeconds: 0,
        depth: 0,
        reportedDepth: 0,
        reportedEngaged: false,
      };
      return true;
    },
    scrolled(offset) {
      if (current) current.depth = Math.max(current.depth, Math.min(MAX_VIEW_DEPTH, Math.round(offset)));
    },
    engaged(song) {
      if (current?.report.bannerArm && current.report.song === song) current.report.engaged = true;
    },
    setVisible(visible) {
      if (!current) return;
      const at = now();
      if (!visible) pause(current, at);
      else if (current.visibleSince === null) current.visibleSince = at;
    },
    take() {
      const at = now();
      const reports = [...closed, ...current ? [current] : []].map(view => due(view, at)).filter(report => report !== null);
      closed = [];
      return reports;
    },
    closedCount: () => closed.length,
  };
}
