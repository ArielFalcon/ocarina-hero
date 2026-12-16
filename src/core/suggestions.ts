/**
 * Songs to play next: a hand-tuned score, no learned model. Each candidate is scored by its affinity with
 * the current song and the songs played earlier in the visit, then by difficulty fit, popularity, novelty,
 * season and a small per-visit jitter. Slot A keeps "more of this"; the other slots stay diverse.
 * Pure: the caller passes the catalogue, the visit, the stored history and the date.
 */

export interface SuggestionSong {
  readonly id: string;
  readonly universe: string;
  /** Primary first. */
  readonly categories: readonly string[];
  readonly version?: string;
  readonly artist?: string;
  readonly collections?: readonly string[];
  readonly difficulty: { readonly score: number };
}

/** How far the player went with a song of this visit, from least to most. */
export const VISIT_OUTCOMES = ['opened', 'played', 'listened', 'practiced', 'completed'] as const;
export type VisitOutcome = typeof VISIT_OUTCOMES[number];
export interface VisitSong { readonly id: string; readonly outcome: VisitOutcome }

/** Why a song is suggested; the interface words it. */
export type SuggestionReason =
  | { readonly kind: 'franchise'; readonly universe: string }
  | { readonly kind: 'artist'; readonly artist: string }
  | { readonly kind: 'pair'; readonly anchorId: string }
  | { readonly kind: 'category'; readonly category: string }
  | { readonly kind: 'christmas' | 'popular' | 'harder' | 'easier' | 'different' };

export interface Suggestion<T> { readonly song: T; readonly reason: SuggestionReason }

export interface SuggestionContext {
  readonly currentId: string;
  /** Songs opened in this visit, the current one included, most recent first. */
  readonly visit?: readonly VisitSong[];
  /** Stored progress of earlier visits. */
  readonly history?: Readonly<Record<string, { readonly completed: boolean; readonly openedAt: number }>>;
  readonly saved?: ReadonlySet<string>;
  /** The shared ranking (top songs by plays); empty when unknown. */
  readonly popular?: readonly { readonly id: string; readonly plays: number }[];
  /** Local date for the seasonal boost; without it there is none. */
  readonly today?: Date;
  /** Per-visit seed for the jitter; without it there is none and the list is deterministic. */
  readonly seed?: number;
  /** Songs whose players are known to like each other, both ways. */
  readonly pairs?: readonly (readonly [string, string])[];
  /** Ordered collections: a song of one suggests the next not completed song of it first. */
  readonly sequences?: readonly (readonly string[])[];
}

const OUTCOME_WEIGHT: Record<VisitOutcome, number> = { completed: 1, practiced: 0.8, listened: 0.7, played: 0.5, opened: 0.2 };
const EARLIER_DECAY = 0.6;
const MAX_EARLIER = 5;
/** Universes that collect unrelated songs; there an artist plays the part of a franchise. */
export const GENERIC_UNIVERSES: ReadonlySet<string> = new Set(['Pop', 'Classics']);
const SHARED_ARTIST_EXCLUDED = 'Traditional';
const CHRISTMAS = 'christmas';
const JITTER = 0.3;
/** Difficulty gap, in score units, from which a suggestion is worded as a step up or easier. */
const NOTICEABLE_STEP = 1;

const franchise = (song: SuggestionSong): string | null => GENERIC_UNIVERSES.has(song.universe) ? null : song.universe;
const sharedArtist = (a: SuggestionSong, b: SuggestionSong): boolean => !!a.artist && a.artist === b.artist && a.artist !== SHARED_ARTIST_EXCLUDED;
/** What diversity and bounces group by: the franchise, or the artist inside Pop and Classics. */
const family = (song: SuggestionSong): string => franchise(song) ?? (song.artist ? `artist:${song.artist}` : song.universe);

/** Christmas songs lead from November 15 to January 6 inclusive. */
function christmasSeason(today: Date): boolean {
  const month = today.getMonth();
  const day = today.getDate();
  return (month === 10 && day >= 15) || month === 11 || (month === 0 && day <= 6);
}

/** A stable number in [0, 1) for a song and a seed (FNV-1a). */
function jitter(seed: number, id: string): number {
  let hash = 2166136261 ^ seed;
  for (const character of id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0) / 2 ** 32;
}

interface Similarity { franchise: number; artist: number; pair: number; collection: number; category: number }

function similarity(a: SuggestionSong, x: SuggestionSong, paired: boolean): Similarity {
  const sameFranchise = franchise(a) !== null && franchise(a) === franchise(x);
  const sharesCategory = x.categories.some(category => a.categories.includes(category));
  return {
    franchise: sameFranchise ? 3 + (a.version && a.version === x.version ? 1 : 0) : 0,
    artist: sharedArtist(a, x) ? 2.5 : 0,
    pair: paired ? 2 : 0,
    collection: (a.collections ?? []).some(collection => x.collections?.includes(collection)) ? 2 : 0,
    category: a.categories[0] === x.categories[0] ? 1 : sharesCategory ? 0.5 : 0,
  };
}

interface Scored<T> { song: T; score: number; reason: SuggestionReason }

export function suggestSongs<T extends SuggestionSong>(songs: readonly T[], context: SuggestionContext, count = 3): Suggestion<T>[] {
  const byId = new Map(songs.map(song => [song.id, song]));
  const current = byId.get(context.currentId);
  if (!current) return [];
  const visit = context.visit ?? [];
  const excluded = new Set([current.id, ...visit.map(item => item.id)]);
  const pairKey = (a: string, b: string) => a < b ? `${a}\n${b}` : `${b}\n${a}`;
  const pairs = new Set((context.pairs ?? []).map(([a, b]) => pairKey(a, b)));

  const outcomeOf = (id: string) => visit.find(item => item.id === id)?.outcome ?? 'opened';
  const earlier = visit.filter(item => item.id !== current.id && byId.has(item.id)).slice(0, MAX_EARLIER);
  const anchors = [
    { song: current, weight: 1, outcome: outcomeOf(current.id) },
    ...earlier.map((item, index) => ({ song: byId.get(item.id)!, weight: OUTCOME_WEIGHT[item.outcome] * EARLIER_DECAY ** (index + 1), outcome: item.outcome })),
  ];
  const totalWeight = anchors.reduce((sum, anchor) => sum + anchor.weight, 0);

  // Difficulty target: the current song's, or where the practice of this visit points.
  const practiced = anchors.filter(anchor => anchor.outcome === 'practiced' || anchor.outcome === 'completed');
  const practicedWeight = practiced.reduce((sum, anchor) => sum + anchor.weight, 0);
  const target = practiced.length
    ? practiced.reduce((sum, anchor) => sum + anchor.weight * anchor.song.difficulty.score, 0) / practicedWeight
      + practiced.reduce((sum, anchor) => sum + (anchor.outcome === 'completed' ? 0.5 : -1), 0)
    : current.difficulty.score;
  const fitWeight = practiced.length ? 1.5 : 0.5;

  const plays = new Map((context.popular ?? []).map(entry => [entry.id, entry.plays]));
  const maxPlays = Math.max(0, ...plays.values());
  const popularWeight = earlier.length ? 0.75 : 1.5;
  const inSeason = context.today ? christmasSeason(context.today) : null;
  const bounced = new Set(earlier.filter(item => item.outcome === 'opened').map(item => family(byId.get(item.id)!)));
  bounced.delete(family(current));

  const score = (x: T): Scored<T> => {
    const parts = { franchise: 0, artist: 0, pair: 0, collection: 0, category: 0 };
    let pairAnchor = current.id;
    let strongestPair = 0;
    for (const anchor of anchors) {
      const share = anchor.weight / totalWeight;
      const sim = similarity(anchor.song, x, pairs.has(pairKey(anchor.song.id, x.id)));
      for (const key of Object.keys(parts) as (keyof Similarity)[]) parts[key] += share * sim[key];
      if (share * sim.pair > strongestPair) { strongestPair = share * sim.pair; pairAnchor = anchor.song.id; }
    }
    const affinity = parts.franchise + parts.artist + parts.pair + parts.collection + parts.category;
    const fit = fitWeight * Math.exp(-((x.difficulty.score - target) ** 2) / 4.5);
    const popularity = maxPlays > 0 && plays.has(x.id) ? popularWeight * Math.log1p(plays.get(x.id)!) / Math.log1p(maxPlays) : 0;
    const progress = context.history?.[x.id];
    const novelty = (progress && progress.openedAt > 0 ? 0 : 0.8)
      + (context.saved?.has(x.id) && !progress?.completed ? 0.8 : 0)
      + (progress?.completed ? -0.8 : 0);
    const isChristmas = !!x.collections?.includes(CHRISTMAS);
    const season = isChristmas && inSeason !== null ? (inSeason ? 1.5 : -1) : 0;
    const bounce = bounced.has(family(x)) ? -1 : 0;
    const noise = context.seed === undefined ? 0 : JITTER * jitter(context.seed, x.id);

    const step = x.difficulty.score - current.difficulty.score;
    const worded: [number, SuggestionReason][] = [
      [parts.franchise, { kind: 'franchise', universe: x.universe }],
      [parts.artist, { kind: 'artist', artist: x.artist ?? '' }],
      [parts.pair, { kind: 'pair', anchorId: pairAnchor }],
      [(isChristmas ? parts.collection : 0) + Math.max(0, season), { kind: 'christmas' }],
      [popularity, { kind: 'popular' }],
      [Math.abs(step) >= NOTICEABLE_STEP ? fit : 0, { kind: step > 0 ? 'harder' : 'easier' }],
    ];
    const [strength, dominant] = worded.reduce((best, item) => item[0] > best[0] ? item : best);
    const fallback: SuggestionReason = x.categories[0] === current.categories[0] ? { kind: 'category', category: x.categories[0]! } : { kind: 'different' };
    return { song: x, score: affinity + fit + popularity + novelty + season + bounce + noise, reason: strength > 0 ? dominant : fallback };
  };

  // Equal scores rank by id, so the order the songs arrive in (the catalogue's at build, by title in the app) never changes the picks.
  const ranked = songs.filter(song => !excluded.has(song.id)).map(score).sort((a, b) => b.score - a.score || (a.song.id < b.song.id ? -1 : a.song.id > b.song.id ? 1 : 0));
  const picks: Scored<T>[] = [];

  // Slot A, "more of this": the game's next song, else the best song of the same franchise, artist or pair.
  const sequence = context.sequences?.find(ids => ids.includes(current.id));
  let fromFranchise = false;
  if (sequence) {
    const position = sequence.indexOf(current.id);
    const following = [...sequence.slice(position + 1), ...sequence.slice(0, position)];
    const next = following.find(id => !context.history?.[id]?.completed && !excluded.has(id) && byId.has(id));
    if (next) { picks.push({ song: byId.get(next)!, score: Infinity, reason: { kind: 'franchise', universe: byId.get(next)!.universe } }); fromFranchise = true; }
  }
  if (!picks.length) {
    const related = ranked.find(({ song }) => (franchise(current) !== null && franchise(song) === franchise(current))
      || sharedArtist(current, song) || pairs.has(pairKey(current.id, song.id)));
    if (related) {
      const relation: SuggestionReason = franchise(related.song) === franchise(current) && franchise(current) !== null
        ? { kind: 'franchise', universe: related.song.universe }
        : sharedArtist(current, related.song) ? { kind: 'artist', artist: related.song.artist! } : { kind: 'pair', anchorId: current.id };
      picks.push({ ...related, reason: relation });
      fromFranchise = relation.kind === 'franchise';
    }
  }

  // The other slots: the best remaining songs from families, and collections other than the current song's, not picked yet;
  // the third leaves the category after a franchise slot A.
  while (picks.length < count) {
    const taken = new Set(picks.map(pick => family(pick.song)));
    const takenCollections = new Set(picks.flatMap(pick => pick.song.collections ?? []).filter(collection => !current.collections?.includes(collection)));
    const fresh = (candidate: Scored<T>) => !taken.has(family(candidate.song)) && !candidate.song.collections?.some(collection => takenCollections.has(collection));
    const remaining = ranked.filter(candidate => !picks.some(pick => pick.song.id === candidate.song.id));
    if (!remaining.length) break;
    const leaveCategory = fromFranchise && picks.length === 2;
    const preferences = [
      (candidate: Scored<T>) => fresh(candidate) && (!leaveCategory || candidate.song.categories[0] !== current.categories[0]),
      fresh,
      (candidate: Scored<T>) => !taken.has(family(candidate.song)),
      () => true,
    ];
    const next = preferences.map(accepts => remaining.find(accepts)).find(Boolean)!;
    picks.push(next);
  }
  return picks.slice(0, count).map(({ song, reason }) => ({ song, reason }));
}
