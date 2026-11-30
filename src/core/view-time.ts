/**
 * Visible time per view: how long each song, Songbook or Popular view stays on screen. It sizes the in-view ad
 * refresh decision (a slot may refresh after 30 to 60 s in view), so only time with the page visible counts.
 * A view is one route of the app: the first one arrives with the page load (every song is its own page), later ones
 * by in-page navigation between the hash views. Each view gets a random id that names nothing but that view; no visitor or session data is kept.
 * A view also reports how deep its content was scrolled, to see how far down a placement would still be seen.
 */

export const VIEW_KINDS = ['song', 'songbook', 'popular', 'other'] as const;
export type ViewKind = typeof VIEW_KINDS[number];
export const VIEW_DEVICES = ['mobile', 'desktop'] as const;
export type ViewDevice = typeof VIEW_DEVICES[number];
/** How the view was reached: with the page load, by in-page navigation (hash views), or by following a song suggestion. */
export const VIEW_ENTRIES = ['load', 'spa', 'suggestion'] as const;
export type ViewEntry = typeof VIEW_ENTRIES[number];
/** The suggestion experiment arm of the visit: `control` keeps the old next-song behavior, `ranked` shows ranked suggestions. */
export const VIEW_ARMS = ['control', 'ranked'] as const;
export type ViewArm = typeof VIEW_ARMS[number];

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
  /** Whole visible seconds so far; every report of a view carries its total, never an increment. */
  seconds: number;
  /** Absent for visits outside the experiment and for tabs older than it. */
  arm?: ViewArm;
  /** Deepest scroll of the view so far, in whole CSS pixels from its top; absent from tabs older than the measure. */
  depth?: number;
}

interface OpenView {
  report: Omit<ViewReport, 'seconds'>;
  key: string;
  visibleMs: number;
  visibleSince: number | null;
  reportedSeconds: number;
  depth: number;
  reportedDepth: number;
}

/** The measured view for an app view: a lesson with a song is that song; a lesson without one is free play. */
export function measuredView(view: 'catalog' | 'popular' | 'lesson' | 'workshop' | 'settings', songId: string | null): { kind: ViewKind; key: string } {
  if (view === 'lesson') return songId ? { kind: 'song', key: `song:${songId}` } : { kind: 'other', key: 'free' };
  if (view === 'catalog') return { kind: 'songbook', key: view };
  if (view === 'popular') return { kind: 'popular', key: view };
  return { kind: 'other', key: view };
}

export interface ViewTimerOptions {
  now(): number;
  device(): ViewDevice;
  id(): string;
  /** The visit's experiment arm, when it has one. */
  arm?(): ViewArm | undefined;
}

export interface ViewTimer {
  /** The route now on screen; entering the view already open (same key) continues it. */
  enter(kind: ViewKind, key: string, visible: boolean): void;
  /** The view's content is scrolled `offset` pixels down; only its deepest point is kept. */
  scrolled(offset: number): void;
  /**
   * The player followed a suggestion to this view; only the next entry, and only into this view, counts as reached by it.
   * Before the page's first view it is the suggestion the previous page's click followed: that view is tagged, not `load`.
   */
  suggested(key: string): void;
  setVisible(visible: boolean): void;
  /** Reports for closed views and for the open view's time gained since its last report; closed views leave here. */
  take(): ViewReport[];
  /** Closed views not yet taken. */
  closedCount(): number;
}

export function createViewTimer({ now, device, id, arm = () => undefined }: ViewTimerOptions): ViewTimer {
  let current: OpenView | null = null;
  let closed: OpenView[] = [];
  let suggestedKey: string | null = null;

  const pause = (view: OpenView, at: number): void => {
    if (view.visibleSince === null) return;
    view.visibleMs += at - view.visibleSince;
    view.visibleSince = null;
  };
  const due = (view: OpenView, at: number): ViewReport | null => {
    const running = view.visibleSince === null ? 0 : at - view.visibleSince;
    const seconds = Math.min(MAX_VIEW_SECONDS, Math.floor((view.visibleMs + running) / 1000));
    if (seconds < 1 || seconds <= view.reportedSeconds && view.depth <= view.reportedDepth) return null;
    view.reportedSeconds = seconds;
    view.reportedDepth = view.depth;
    return { ...view.report, seconds, depth: view.depth };
  };

  return {
    enter(kind, key, visible) {
      if (current?.key === key) return;
      const at = now();
      const entry: ViewEntry = suggestedKey === key ? 'suggestion' : !current ? 'load' : 'spa';
      suggestedKey = null;
      if (current) { pause(current, at); closed.push(current); }
      const visitArm = arm();
      current = {
        report: { view: id(), day: Math.floor(at / DAY_MS), kind, device: device(), entry, ...visitArm && { arm: visitArm } },
        key,
        visibleMs: 0,
        visibleSince: visible ? at : null,
        reportedSeconds: 0,
        depth: 0,
        reportedDepth: 0,
      };
    },
    scrolled(offset) {
      if (current) current.depth = Math.max(current.depth, Math.min(MAX_VIEW_DEPTH, Math.round(offset)));
    },
    suggested(key) { suggestedKey = key; },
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
