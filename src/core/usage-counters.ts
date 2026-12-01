/**
 * Usage counters that tune the next-song suggestions: which suggestions are seen and followed, how far a followed song
 * goes, where players move from song to song and how, and what a visit adds up to. They are totals keyed by day,
 * experiment arm and catalogue ids, never by visitor, session or device. Each page keeps its own counters and sends
 * only what grew since its last report, with its view-time report (`src/ui/view-time.ts`): one request, one D1 batch.
 * Storage, and the queries that read it, are in `migrations/0008_usage_counters.sql` and `src/server/usage-counters.ts`.
 */
import { VISIT_OUTCOMES, type SuggestionReason, type VisitOutcome } from './suggestions';
import { DAY_MS, VIEW_ARMS, type ViewArm, type ViewReport } from './view-time';

/** How the player chose the song a page load opened: a song suggestion, the Songbook or Popular lists, or another link. */
export const MOVE_VIAS = ['suggestion', 'songbook', 'other'] as const;
export type MoveVia = typeof MOVE_VIAS[number];

/** Where a suggestion shows: the Up next strip, the end-of-song Next button, and the control arm's old next-song button. */
export const SUGGESTION_SURFACES = ['up-next', 'next', 'next-tier'] as const;
export type SuggestionSurface = typeof SUGGESTION_SURFACES[number];
/** Why a song is suggested (`SuggestionReason`), and `tier`: the control arm's next song of the same difficulty tier. */
export const SUGGESTION_REASONS = ['franchise', 'artist', 'pair', 'category', 'christmas', 'popular', 'harder', 'easier', 'different', 'tier'] as const satisfies readonly (SuggestionReason['kind'] | 'tier')[];
export type SuggestionReasonKind = typeof SUGGESTION_REASONS[number];
/** Most slots a surface shows; it bounds what the server accepts. */
export const MAX_SUGGESTION_SLOTS = 6;
/** The outcome columns: each counts what reached at least that outcome, in the order of `VISIT_OUTCOMES`. */
export const COUNTED_OUTCOMES = ['played', 'listened', 'practiced', 'completed'] as const satisfies readonly VisitOutcome[];
type CountedOutcome = typeof COUNTED_OUTCOMES[number];

/** Most rows of each counter one request may carry; they also bound the D1 rows a request writes. */
export const MAX_BATCH_SHOWN = 4;
export const MAX_BATCH_FOLLOWS = 4;
export const MAX_BATCH_MOVES = 2;
export const MAX_BATCH_VISITS = 2;
/** Largest count one row of a request may add. */
export const MAX_COUNT = 100;

/** A suggestion the player clicked: the day and arm of the click, the song it left and the one it opens, and where it showed. */
export interface FollowedSuggestion {
  readonly day: number;
  readonly arm: ViewArm;
  readonly from: string;
  readonly to: string;
  readonly surface: SuggestionSurface;
  /** 1 is the first card. */
  readonly slot: number;
  readonly reason: SuggestionReasonKind;
}

/**
 * What the click that leaves a page tells the next page of the tab: the view it opens (`song:<id>` or another view
 * key, see `measuredView`), the song the player left (null from a page without one), how the destination was chosen
 * and, for a suggestion, which one.
 */
export interface PageHandoff {
  readonly to: string;
  readonly from: string | null;
  readonly via: MoveVia;
  /** When the click happened, in epoch milliseconds. */
  readonly at: number;
  readonly suggestion?: FollowedSuggestion;
}

/** A surface seen on one page: the reason of each slot, in slot order. */
export interface ShownCount { day: number; arm: ViewArm; surface: SuggestionSurface; reasons: SuggestionReasonKind[]; shown: number }
export interface FollowCount extends FollowedSuggestion { clicked: number; played: number; listened: number; practiced: number; completed: number }
export interface MoveCount { day: number; from: string; to: string; via: MoveVia; moves: number }
export interface VisitCount { day: number; arm: ViewArm; visits: number; songViews: number; played: number; practiced: number; completed: number; followed: number; multiSong: number }
export interface UsageReport { shown: ShownCount[]; follows: FollowCount[]; moves: MoveCount[]; visits: VisitCount[] }

/** The body of one view-time request: the views, then each counter only when it has rows. */
export interface BeaconBody { views: ViewReport[]; shown?: ShownCount[]; follows?: FollowCount[]; moves?: MoveCount[]; visits?: VisitCount[] }

export const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);

function readSuggestion(stored: unknown): FollowedSuggestion | undefined | null {
  if (stored === undefined) return undefined;
  if (typeof stored !== 'object' || stored === null) return null;
  const { day, arm, from, to, surface, slot, reason } = stored as Record<string, unknown>;
  if (!Number.isInteger(day) || !oneOf(VIEW_ARMS, arm) || typeof from !== 'string' || typeof to !== 'string') return null;
  if (!oneOf(SUGGESTION_SURFACES, surface) || !Number.isInteger(slot) || !oneOf(SUGGESTION_REASONS, reason)) return null;
  return { day: day as number, arm, from, to, surface, slot: slot as number, reason };
}

/** A stored handoff, or null when there is none or it is not one this build writes. */
export function readHandoff(stored: unknown): PageHandoff | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { to, from, via, at, suggestion: storedSuggestion } = stored as Record<string, unknown>;
  if (typeof to !== 'string' || !to || (from !== null && typeof from !== 'string') || !oneOf(MOVE_VIAS, via) || !Number.isFinite(at)) return null;
  const suggestion = readSuggestion(storedSuggestion);
  if (suggestion === null) return null;
  return { to, from, via, at: at as number, ...suggestion && { suggestion } };
}

export interface UsageLog {
  /** What `surface` shows now, one reason per slot; an empty list is nothing shown. */
  showing(surface: SuggestionSurface, reasons: readonly SuggestionReasonKind[]): void;
  /** The player has `surface` on screen. */
  seen(surface: SuggestionSurface): void;
  /** The player followed a suggestion of this page. */
  clicked(suggestion: FollowedSuggestion): void;
  /** How this page was reached, once, with the song it opens on (null for another view). */
  arrived(handoff: PageHandoff, song: string | null): void;
  /** The player went as far as `outcome` with `song` on this page. */
  reached(song: string, outcome: VisitOutcome): void;
  /** A song view began on this page. */
  songViewed(): void;
  /**
   * What grew since the last take, with the visit's own totals (`Visit.summary`) in its row; rows older than yesterday
   * are dropped, as the server would refuse them.
   */
  take(visit?: VisitTotals): UsageReport;
}

/** The totals a visit adds, kept by the visit itself across the pages of the tab. */
export type VisitTotals = Pick<VisitCount, 'visits' | 'played' | 'practiced' | 'completed' | 'multiSong'>;

interface SurfaceState { reasons: readonly SuggestionReasonKind[]; seen: boolean; counted: boolean }

const followKey = (s: FollowedSuggestion) => [s.day, s.arm, s.from, s.to, s.surface, s.slot, s.reason].join('\n');

/**
 * The counters of one page. A surface counts one impression per page: once it has been on screen, the slots it shows
 * when the page first reports it (the shared ranking may re-rank the strip in its first seconds). The outcomes of a page
 * opened by a suggestion add to that suggestion, each once: a column counts the pages that reached at least it.
 */
export function createUsageLog({ now, arm }: { now(): number; arm(): ViewArm }): UsageLog {
  const surfaces = new Map<SuggestionSurface, SurfaceState>();
  let follows = new Map<string, FollowCount>();
  let moves: MoveCount[] = [];
  let followedBy: FollowedSuggestion | null = null;
  let reachedIndex = 0;
  let songViews = 0;
  let followed = 0;

  const surface = (name: SuggestionSurface): SurfaceState => {
    let state = surfaces.get(name);
    if (!state) surfaces.set(name, state = { reasons: [], seen: false, counted: false });
    return state;
  };
  const follow = (suggestion: FollowedSuggestion): FollowCount => {
    const key = followKey(suggestion);
    let row = follows.get(key);
    if (!row) follows.set(key, row = { ...suggestion, clicked: 0, played: 0, listened: 0, practiced: 0, completed: 0 });
    return row;
  };

  return {
    showing(name, reasons) { surface(name).reasons = [...reasons]; },
    seen(name) { surface(name).seen = true; },
    clicked(suggestion) {
      surface(suggestion.surface).seen = true;
      follow(suggestion).clicked++;
      followed++;
    },
    arrived(handoff, song) {
      if (!song) return;
      if (handoff.from) moves.push({ day: Math.floor(now() / DAY_MS), from: handoff.from, to: song, via: handoff.via, moves: 1 });
      if (handoff.via === 'suggestion' && handoff.suggestion?.to === song) followedBy = handoff.suggestion;
    },
    reached(song, outcome) {
      const index = VISIT_OUTCOMES.indexOf(outcome);
      if (!followedBy || song !== followedBy.to || index <= reachedIndex) return;
      const row = follow(followedBy);
      for (const counted of COUNTED_OUTCOMES) {
        const at = VISIT_OUTCOMES.indexOf(counted);
        if (at > reachedIndex && at <= index) row[counted as CountedOutcome]++;
      }
      reachedIndex = index;
    },
    songViewed() { songViews++; },
    take(visit = { visits: 0, played: 0, practiced: 0, completed: 0, multiSong: 0 }) {
      const today = Math.floor(now() / DAY_MS);
      const grew = [visit.visits, visit.played, visit.practiced, visit.completed, visit.multiSong, songViews, followed].some(count => count > 0);
      const visits: VisitCount[] = grew ? [{ day: today, arm: arm(), ...visit, songViews, followed }] : [];
      const shown: ShownCount[] = [];
      for (const [name, state] of surfaces) {
        if (!state.seen || state.counted || !state.reasons.length) continue;
        state.counted = true;
        shown.push({ day: today, arm: arm(), surface: name, reasons: [...state.reasons], shown: 1 });
      }
      const recent = <T extends { day: number }>(rows: T[]) => rows.filter(row => row.day >= today - 1);
      const report = { shown, follows: recent([...follows.values()]), moves: recent(moves), visits };
      follows = new Map();
      moves = [];
      songViews = 0;
      followed = 0;
      return report;
    },
  };
}

/** The requests that carry these views and counters: one, unless a list is longer than its cap; none when there is nothing. */
export function beaconBodies(views: readonly ViewReport[], usage: UsageReport, maxViews: number): BeaconBody[] {
  const caps = { shown: MAX_BATCH_SHOWN, follows: MAX_BATCH_FOLLOWS, moves: MAX_BATCH_MOVES, visits: MAX_BATCH_VISITS } as const;
  const keys = Object.keys(caps) as (keyof typeof caps)[];
  const count = Math.max(Math.ceil(views.length / maxViews), ...keys.map(key => Math.ceil(usage[key].length / caps[key])));
  return Array.from({ length: count }, (_, index) => {
    const body: BeaconBody = { views: views.slice(index * maxViews, (index + 1) * maxViews) };
    for (const key of keys) {
      const rows = usage[key].slice(index * caps[key], (index + 1) * caps[key]);
      if (rows.length) (body as unknown as Record<string, unknown>)[key] = rows;
    }
    return body;
  });
}
