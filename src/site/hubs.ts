import { DESCRIPTION_LIMIT, firstFitting, songPath, TITLE_LIMIT } from '../ui/route';
import { universeLabel, type SongCategory } from '../ui/songbook';
import { GAME_SONG_IDS } from '../ui/featured';
import { GENERIC_UNIVERSES } from '../core/suggestions';
import { websiteNode, type PageHead } from './site';
import type { SongPage } from './song-pages';
import { UNIVERSE_INTROS } from './universe-intros';
import { DIFFICULTY_LEVELS, difficultyName, type DifficultyLevel } from '../core/difficulty';

/** The franchise the app is named after: its hub lists every song with its tab, at its own address. */
export const ZELDA_UNIVERSE = 'The Legend of Zelda';
/** The games whose songs lead the Zelda hub, in this order (names as the songbook spells them). */
export const OCARINA_GAMES = ['Ocarina of Time', 'Majora’s Mask'] as const;
/** A hub with fewer songs is too thin to rank: it is linked but kept out of the index and the sitemap. */
export const MIN_INDEXED_SONGS = 3;
/** The notes of a song's tab the Zelda hub shows before it sends the reader to the lesson. */
export const OPENING_NOTES = 12;

/** The New songs hub lists whole days of additions, newest first, until it holds at least this many songs. */
export const NEW_HUB_MIN_SONGS = 20;

const ZELDA_PATH = 'zelda-ocarina-songs/';
const NEW_PATH = 'songs/new/';

/** URL-safe name of a universe: lowercase ASCII words joined by hyphens. */
export function universeSlug(universe: string): string {
  const slug = universe.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug) throw new Error(`The universe "${universe}" has no ASCII letters or digits to build a hub address from`);
  return slug;
}

/** Address of a universe's hub below the site root, ending with a slash. */
export function hubPath(universe: string): string {
  return universe === ZELDA_UNIVERSE ? ZELDA_PATH : `songs/${universeSlug(universe)}/`;
}

/** The name a hub goes by in a breadcrumb trail and a link. */
export function hubName(universe: string): string {
  return universe === ZELDA_UNIVERSE ? 'Zelda ocarina songs' : `${universeLabel(universe)} songs`;
}

/** A thematic collection: songs from several universes that a search for the theme should find together. */
export interface Collection {
  readonly name: string;
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  readonly intro: string;
}
/** The collections a song may declare in the songbook, by slug; the slug is the address `songs/<slug>/`. */
export const COLLECTIONS: Readonly<Record<string, Collection>> = {
  christmas: {
    name: 'Christmas songs',
    title: 'Christmas Songs on Ocarina of Time: Ocarina Tabs & Notes',
    h1: 'Christmas songs for Ocarina of Time',
    description: 'Christmas carols and holiday hits as ocarina tabs and notes for Ocarina of Time and the remake, from Jingle Bells to Last Christmas. Practice free.',
    intro: 'Christmas carols and holiday hits as button tabs for the ocarina of The Legend of Zelda: Ocarina of Time and its remake. Open one to listen to it and practice it one passage at a time.',
  },
};

/**
 * The categories whose songs mostly come from franchises too small for a hub of their own: each gets a hub at
 * `songs/<slug>/` grouping its songs by universe, so every song is listed by an indexable page.
 */
export const CATEGORY_HUBS = {
  Games: { slug: 'video-games', name: 'Video game songs', title: 'Video Game Songs on Ocarina of Time: Tabs & Notes', h1: 'Video game songs for Ocarina of Time', noun: 'video game song' },
  Anime: { slug: 'anime', name: 'Anime songs', title: 'Anime Songs on Ocarina of Time: Tabs & Notes', h1: 'Anime songs for Ocarina of Time', noun: 'anime song' },
  Film: { slug: 'movies-and-tv', name: 'Movie and TV songs', title: 'Movie and TV Songs on Ocarina of Time: Tabs & Notes', h1: 'Movie and TV songs for Ocarina of Time', noun: 'movie and TV song' },
} as const satisfies Partial<Record<SongCategory, { slug: string; name: string; title: string; h1: string; noun: string }>>;
type HubCategory = keyof typeof CATEGORY_HUBS;
const isHubCategory = (category: string): category is HubCategory => category in CATEGORY_HUBS;

/** Where a link to a hub points and what it reads. */
export interface HubLink { readonly name: string; readonly path: string }

/**
 * The indexable hub a song belongs to first: its universe's own hub when the universe has enough songs to be indexed,
 * else the hub of its first category that has one; null when neither exists. `entries` is the whole songbook.
 */
export function songHomeHub(entries: readonly { readonly universe: string }[], song: { readonly universe: string; readonly categories: readonly string[] }): HubLink | null {
  if (entries.filter(entry => entry.universe === song.universe).length >= MIN_INDEXED_SONGS) return { name: hubName(song.universe), path: hubPath(song.universe) };
  const category = song.categories.find(isHubCategory);
  return category ? { name: CATEGORY_HUBS[category].name, path: `songs/${CATEGORY_HUBS[category].slug}/` } : null;
}

export interface HubSong {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  /** Opening notes of the button tab, on the ocarina hub only. */
  readonly tab?: string;
  /** The tab stops before the song's last note. */
  readonly tabCut?: boolean;
}
export interface HubSection {
  readonly heading: string;
  readonly songs: readonly HubSong[];
  /** The section's own indexable hub, which its heading links. */
  readonly path?: string;
}
export interface Hub {
  readonly kind: 'zelda' | 'universe' | 'collection' | 'new' | 'category';
  /** Below the site root, ending with a slash. */
  readonly path: string;
  readonly name: string;
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  readonly intro: string;
  /** The franchise's curated introduction (`UNIVERSE_INTROS`), on the hub of its universe. */
  readonly about?: string;
  /** Where to start: the easiest and hardest songs of the hub, by their measured difficulty. */
  readonly start: string;
  readonly sections: readonly HubSection[];
  readonly songIds: readonly string[];
  readonly indexable: boolean;
}

export const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** A hub description: `lead`, then as many example titles as fit DESCRIPTION_LIMIT, then the closing call to practice. */
function describe(lead: string, titles: readonly string[]): string {
  const close = ' Listen, then practice free.';
  const forms = [3, 2, 1].filter(count => count <= titles.length).map(count => `${lead}: ${titles.slice(0, count).join(', ')}${titles.length > count ? ' and more' : ''}.${close}`);
  return firstFitting([...forms, `${lead}.${close}`], DESCRIPTION_LIMIT) ?? `${lead}.`;
}
const byTitle = (a: { title: string }, b: { title: string }): number => a.title.localeCompare(b.title, 'en');

const aboutOf = (universe: string): { about?: string } => UNIVERSE_INTROS[universe] ? { about: UNIVERSE_INTROS[universe] } : {};

/** "A", "A and B", "A, B and C". */
const listed = (titles: readonly string[]): string => titles.length > 1 ? `${titles.slice(0, -1).join(', ')} and ${titles.at(-1)}` : titles[0] ?? '';

/** How many songs of each end of the difficulty range a hub names. */
const START_SONGS = 3;

/** The hub's easiest and hardest songs by measured difficulty level (title order within a level), or the one level they share. */
function startLine(songs: readonly SongPage[]): string {
  const rank = (song: SongPage): number => DIFFICULTY_LEVELS.indexOf(song.difficulty);
  const sorted = [...songs].sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, 'en'));
  const low = sorted[0]!.difficulty;
  const high = sorted.at(-1)!.difficulty;
  if (low === high) return `Every song here is rated ${difficultyName(low)}.`;
  const at = (level: DifficultyLevel) => sorted.filter(song => song.difficulty === level).map(song => song.title).slice(0, START_SONGS);
  const easiest = at(low);
  const hardest = at(high);
  return `The easiest ${easiest.length === 1 ? 'song here is' : 'songs here are'} ${listed(easiest)}, rated ${difficultyName(low)}; the hardest ${hardest.length === 1 ? 'is' : 'are'} ${listed(hardest)}, rated ${difficultyName(high)}.`;
}

const idsOf = (sections: readonly HubSection[]): string[] => sections.flatMap(section => section.songs.map(song => song.id));

function hubSong(page: SongPage, withTab: boolean, underItsGame = false): HubSong {
  const detail = [page.artist, underItsGame ? undefined : page.version].filter(Boolean).join(' · ');
  if (!withTab) return { id: page.id, title: page.title, detail };
  const notes = page.tab.split(', ');
  return { id: page.id, title: page.title, detail, tab: notes.slice(0, OPENING_NOTES).join(', '), tabCut: notes.length > OPENING_NOTES };
}

/** Songs grouped by version; the ocarina games lead, the other versions follow by size, then name, and songs without one come last. */
function byGame(songs: readonly SongPage[], withTab: boolean): HubSection[] {
  const games = new Map<string, SongPage[]>();
  for (const song of songs) games.set(song.version ?? '', [...games.get(song.version ?? '') ?? [], song]);
  const rank = (game: string): number => (OCARINA_GAMES as readonly string[]).indexOf(game);
  return [...games].sort(([a, listA], [b, listB]) =>
    Number(a === '') - Number(b === '') || Number(rank(b) >= 0) - Number(rank(a) >= 0) || rank(a) - rank(b) || listB.length - listA.length || a.localeCompare(b, 'en'))
    .map(([game, list]) => ({ heading: game || 'Other Zelda songs', songs: list.map(song => hubSong(song, withTab, true)).sort(byTitle) }));
}

function zeldaHub(zelda: readonly SongPage[]): Hub {
  const sections = byGame(zelda, true);
  const split = sections.filter(section => (OCARINA_GAMES as readonly string[]).includes(section.heading)).map(section => `${section.songs.length} from ${section.heading}`).join(', ');
  return {
    kind: 'zelda', path: ZELDA_PATH, name: hubName(ZELDA_UNIVERSE),
    title: 'Zelda Ocarina Songs: All Ocarina of Time Tabs & Notes',
    h1: 'Zelda ocarina songs',
    description: describe('Every Zelda ocarina song as Ocarina of Time tabs and notes, original and remake', GAME_SONG_IDS.flatMap(id => zelda.find(song => song.id === id)?.title ?? [])),
    intro: `${plural(zelda.length, 'song')} from The Legend of Zelda to play on the ocarina of Ocarina of Time and its remake, grouped by game: ${split} and more. Each one lists the controller buttons of its melody in order; a plus sign joins buttons held together. Long songs show their opening notes here and the whole melody in the lesson.`,
    ...aboutOf(ZELDA_UNIVERSE), start: startLine(zelda),
    sections, songIds: idsOf(sections), indexable: zelda.length >= MIN_INDEXED_SONGS,
  };
}

function universeHub(universe: string, songs: readonly SongPage[]): Hub {
  const name = universeLabel(universe);
  const sections = [{ heading: `${name} songs`, songs: songs.map(song => hubSong(song, false)).sort(byTitle) }];
  return {
    kind: 'universe', path: hubPath(universe), name: hubName(universe),
    title: firstFitting([`${name} Ocarina of Time Songs: Tabs & Notes`, `${name} Ocarina of Time Songs`, `${name} Ocarina Tabs`], TITLE_LIMIT) ?? `${name} Ocarina Tabs`,
    h1: `${name} songs for Ocarina of Time`,
    description: describe(`${plural(songs.length, `${name} song`)} as ocarina tabs and notes for Ocarina of Time and the remake`, songs.map(song => song.title)),
    intro: `${plural(songs.length, `${name} song`)} as button tabs for the ocarina of The Legend of Zelda: Ocarina of Time. Open one to listen to it and practice it one passage at a time.`,
    ...aboutOf(universe), start: startLine(songs),
    sections, songIds: idsOf(sections), indexable: songs.length >= MIN_INDEXED_SONGS,
  };
}

function collectionHub(slug: string, songs: readonly SongPage[]): Hub {
  const collection = COLLECTIONS[slug]!;
  const sections = [{ heading: collection.name, songs: songs.map(song => hubSong(song, false)).sort(byTitle) }];
  return {
    kind: 'collection', path: `songs/${slug}/`, name: collection.name,
    title: collection.title, h1: collection.h1, description: collection.description, intro: collection.intro, start: startLine(songs),
    sections, songIds: idsOf(sections), indexable: songs.length >= MIN_INDEXED_SONGS,
  };
}

function categoryHub(category: HubCategory, songs: readonly SongPage[], pages: readonly SongPage[]): Hub {
  const copy = CATEGORY_HUBS[category];
  const universes = new Map<string, SongPage[]>();
  for (const song of songs) universes.set(song.universe, [...universes.get(song.universe) ?? [], song]);
  const sections = [...universes].sort(([a, listA], [b, listB]) => listB.length - listA.length || a.localeCompare(b, 'en'))
    .map(([universe, list]) => ({
      heading: universeLabel(universe), songs: list.map(song => hubSong(song, false, true)).sort(byTitle),
      ...songHomeHub(pages, list[0]!)?.path === hubPath(universe) && { path: hubPath(universe) },
    }));
  return {
    kind: 'category', path: `songs/${copy.slug}/`, name: copy.name, title: copy.title, h1: copy.h1,
    description: describe(`${plural(songs.length, copy.noun)} as ocarina tabs and notes for Ocarina of Time and the remake`, songs.map(song => song.title)),
    start: startLine(songs),
    intro: `${plural(songs.length, copy.noun)} grouped by series, as button tabs for the ocarina of The Legend of Zelda: Ocarina of Time and its remake. Open one to listen to it and practice it one passage at a time.`,
    sections, songIds: idsOf(sections), indexable: songs.length >= MIN_INDEXED_SONGS,
  };
}

const ADDED_DAY = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function newSongsHub(pages: readonly SongPage[]): Hub | null {
  const days = new Map<string, SongPage[]>();
  for (const page of pages) if (page.added) days.set(page.added, [...days.get(page.added) ?? [], page]);
  const sections: HubSection[] = [];
  const listedSongs: SongPage[] = [];
  let count = 0;
  for (const day of [...days.keys()].sort().reverse()) {
    if (count >= NEW_HUB_MIN_SONGS) break;
    const songs = days.get(day)!;
    listedSongs.push(...songs);
    sections.push({ heading: `Added ${ADDED_DAY.format(new Date(`${day}T00:00:00Z`))}`, songs: songs.map(song => ({ ...hubSong(song, false), detail: song.meta })).sort(byTitle) });
    count += songs.length;
  }
  if (!sections.length) return null;
  return {
    kind: 'new', path: NEW_PATH, name: 'New songs',
    title: 'New Ocarina of Time Songs: Latest Ocarina Tabs & Notes',
    h1: 'New songs for Ocarina of Time',
    description: describe(`The latest ${plural(count, 'song')} added as ocarina tabs and notes for Ocarina of Time and the remake`, sections.flatMap(section => section.songs.map(song => song.title))),
    intro: 'The songs most recently added to Ocarina Hero, grouped by the day they arrived, the most played first. Open one to listen to it and practice it one passage at a time.',
    start: startLine(listedSongs),
    sections, songIds: idsOf(sections), indexable: count >= MIN_INDEXED_SONGS,
  };
}

/** The New songs hub as its page shows it: each day's songs most played first, then by title. */
export function newHubByPlays(hub: Hub, plays: ReadonlyMap<string, number>): Hub {
  const sections = hub.sections.map(section => ({ ...section, songs: [...section.songs].sort((a, b) => (plays.get(b.id) ?? 0) - (plays.get(a.id) ?? 0) || byTitle(a, b)) }));
  return { ...hub, sections, songIds: idsOf(sections) };
}

/** Every hub of the site, built from the songbook's pages: the Zelda hub first, then a hub per collection a song declares, the New songs hub and the category hubs, then a hub per other universe. Throws when a song names an unknown collection or two hubs would share an address. */
export function buildHubs(pages: readonly SongPage[]): Hub[] {
  const universes = new Map<string, SongPage[]>();
  for (const page of pages) universes.set(page.universe, [...universes.get(page.universe) ?? [], page]);
  const zelda = universes.get(ZELDA_UNIVERSE) ?? [];
  const hubs: Hub[] = zelda.length ? [zeldaHub(zelda)] : [];
  for (const [universe, songs] of [...universes].sort(([a, listA], [b, listB]) => listB.length - listA.length || a.localeCompare(b, 'en'))) {
    if (universe !== ZELDA_UNIVERSE) hubs.push(universeHub(universe, songs));
  }
  const collections = new Map<string, SongPage[]>();
  for (const page of pages) for (const slug of page.collections) {
    if (!COLLECTIONS[slug]) throw new Error(`The song "${page.id}" names the unknown collection "${slug}"`);
    collections.set(slug, [...collections.get(slug) ?? [], page]);
  }
  const newHub = newSongsHub(pages);
  const categories = (Object.keys(CATEGORY_HUBS) as HubCategory[]).flatMap(category => {
    const songs = pages.filter(page => page.categories.includes(category));
    return songs.length ? [categoryHub(category, songs, pages)] : [];
  });
  hubs.splice(zelda.length ? 1 : 0, 0, ...Object.keys(COLLECTIONS).filter(slug => collections.has(slug)).map(slug => collectionHub(slug, collections.get(slug)!)), ...newHub ? [newHub] : [], ...categories);
  const seen = new Map<string, string>();
  for (const hub of hubs) {
    if (seen.has(hub.path)) throw new Error(`The hubs "${seen.get(hub.path)}" and "${hub.name}" share the address ${hub.path}`);
    seen.set(hub.path, hub.name);
  }
  return hubs;
}

/** The guide hubs the home links, in site order: every indexable hub that is not a single franchise's (Pop and Classics are groups, not franchises). */
export function guideHubs(hubs: readonly Hub[]): Hub[] {
  const groups = new Set([...GENERIC_UNIVERSES].map(hubPath));
  return hubs.filter(hub => hub.indexable && (hub.kind !== 'universe' || groups.has(hub.path)));
}

export const hubUrl = (siteUrl: string, hub: Pick<Hub, 'path'>): string => new URL(hub.path, siteUrl).href;

/** What a hub tells search engines and link previews: title, description, canonical address, robots and structured data. */
export function hubHead(hub: Hub, siteUrl: string): PageHead {
  const url = hubUrl(siteUrl, hub);
  return {
    title: hub.title, description: hub.description, url, shareTitle: hub.title,
    ...!hub.indexable && { robots: 'noindex,follow' },
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage', url, name: hub.title, description: hub.description, inLanguage: 'en',
          isPartOf: { '@id': `${siteUrl}#website` },
          mainEntity: {
            '@type': 'ItemList', numberOfItems: hub.songIds.length,
            itemListElement: hub.songIds.map((id, index) => ({ '@type': 'ListItem', position: index + 1, url: new URL(songPath('', id), siteUrl).href })),
          },
        },
        { '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Ocarina Hero', item: siteUrl },
          { '@type': 'ListItem', position: 2, name: hub.name, item: url },
        ] },
        websiteNode(siteUrl),
      ],
    },
  };
}
