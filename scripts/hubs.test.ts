import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMOS } from './catalogue-loader';
import { DESCRIPTION_LIMIT, TITLE_LIMIT } from '../src/ui/route';
import { buildHubs, CATEGORY_HUBS, guideHubs, songHomeHub, COLLECTIONS, hubHead, hubPath, hubRedirects, KEPT_REDIRECTS, redirectsFile, MIN_HUB_SONGS, NEW_HUB_MIN_SONGS, newHubByPlays, OCARINA_GAMES, OPENING_NOTES, universeSlug, ZELDA_UNIVERSE } from '../src/site/hubs';
import { llmsTxt, sitemapXml, songGroups, songHead, songPageOf } from '../src/site/song-pages';
import { songArticleHtml } from '../src/site/song-article';
import { createSongbookEntries, filterSongbook } from '../src/ui/songbook';
import { UNIVERSE_INTROS } from '../src/site/universe-intros';
import type { SongPage } from '../src/site/song-pages';

const SITE = 'https://ocarinahero.app/';
const entries = createSongbookEntries(DEMOS);
const pages = entries.map(songPageOf);
const hubs = buildHubs(pages);
const hubOf = (kind: string) => hubs.find(hub => hub.kind === kind)!;
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => match[1]);

test('every hub link is a catalogued song, and a hub lists a song once', () => {
  const ids = new Set(entries.map(entry => entry.id));
  for (const hub of hubs) {
    assert.ok(hub.songIds.length > 0, hub.path);
    assert.deepEqual(hub.songIds.filter(id => !ids.has(id)), [], hub.path);
    assert.equal(new Set(hub.songIds).size, hub.songIds.length, hub.path);
  }
});

test('the one Zelda hub lists every Zelda song, the ocarina games first, and the universe gets no generic hub', () => {
  const zelda = entries.filter(entry => entry.universe === ZELDA_UNIVERSE).map(entry => entry.id);
  assert.deepEqual([...hubOf('zelda').songIds].sort(), [...zelda].sort());
  assert.deepEqual(hubOf('zelda').sections.slice(0, OCARINA_GAMES.length).map(section => section.heading), [...OCARINA_GAMES]);
  assert.equal(hubOf('zelda').path, 'zelda-ocarina-songs/');
  assert.equal(hubs.filter(hub => hub.kind === 'zelda').length, 1);
  assert.ok(!hubs.some(hub => hub.path === 'songs/the-legend-of-zelda/' || hub.path === 'zelda-songs/'));
  const sizes = new Map<string, number>();
  for (const entry of entries) sizes.set(entry.universe, (sizes.get(entry.universe) ?? 0) + 1);
  assert.deepEqual(hubs.filter(hub => hub.kind === 'universe').map(hub => hub.path).sort(), [...sizes].filter(([universe, size]) => universe !== ZELDA_UNIVERSE && size >= MIN_HUB_SONGS).map(([universe]) => hubPath(universe)).sort());
});

test('the Zelda hub shows each song\'s own tab, cut after the opening notes only when it is longer', () => {
  const songs = hubOf('zelda').sections.flatMap(section => section.songs);
  for (const song of songs) {
    const full = pages.find(page => page.id === song.id)!.tab.split(', ');
    assert.equal(song.tab, full.slice(0, OPENING_NOTES).join(', '), song.id);
    assert.equal(song.tabCut, full.length > OPENING_NOTES, song.id);
  }
  assert.ok(songs.some(song => song.tabCut) && songs.some(song => !song.tabCut));
  assert.ok(hubs.filter(hub => hub.kind === 'universe').every(hub => hub.sections.every(section => section.songs.every(song => song.tab === undefined))));
});

test('hub addresses are unique, URL-safe and stable', () => {
  const paths = hubs.map(hub => hub.path);
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual(paths.filter(path => !/^(zelda-ocarina-songs|songs\/[a-z0-9]+(-[a-z0-9]+)*)\/$/.test(path)), []);
  assert.equal(universeSlug('Pokémon'), 'pokemon');
  assert.equal(universeSlug('Mission: Impossible'), 'mission-impossible');
  assert.equal(universeSlug('Breakfast at Tiffany’s'), 'breakfast-at-tiffany-s');
  assert.equal(universeSlug('Super Smash Bros.'), 'super-smash-bros');
  assert.equal(universeSlug('Rock & Roll'), 'rock-and-roll');
  assert.equal(hubPath('Pokémon'), 'songs/pokemon/');
  assert.throws(() => universeSlug('音楽'), /no ASCII/);
});

test('two universes that share a slug fail the build instead of overwriting each other', () => {
  const page = (universe: string) => ({ ...pages[0]!, universe, id: universe });
  assert.throws(() => buildHubs([page('Pokémon'), page('Pokemon')]), /share the address/);
});

test('a universe of fewer than three songs gets no hub and its address redirects to the hub its songs live in; one of three keeps its page', () => {
  const page = (id: string, universe: string, categories: SongPage['categories']) => ({ ...pages[0]!, id, universe, categories, collections: [], added: undefined });
  const few = [
    page('a1', 'Alpha', ['Games']), page('a2', 'Alpha', ['Games']), page('a3', 'Alpha', ['Games']),
    page('b1', 'Beta', ['Anime']), page('b2', 'Beta', ['Anime']), page('c1', 'Gamma', ['Film', 'Games']), page('d1', 'Delta', ['Pop']),
  ];
  const built = buildHubs(few);
  assert.deepEqual(built.map(hub => hub.path), ['songs/video-games/', 'songs/alpha/'], 'Alpha has three songs; no other grouping does');
  assert.deepEqual(hubRedirects(few), [
    { from: 'songs/beta/', to: '' }, { from: 'songs/delta/', to: '' }, { from: 'songs/gamma/', to: 'songs/video-games/' },
  ], 'a retired address leads to a hub that is built, or home when its songs have none');

  const redirects = hubRedirects(pages);
  const paths = new Set(hubs.map(hub => hub.path));
  const urls = locs(sitemapXml(SITE, pages.map(entry => entry.id), new Map(), hubs));
  assert.ok(redirects.length > 0);
  for (const { from, to } of redirects) {
    assert.ok(!paths.has(from) && !urls.includes(SITE + from), `${from} is not a page`);
    assert.ok(paths.has(to), `${from} leads to the built hub ${to}`);
    const songs = pages.filter(entry => hubPath(entry.universe) === from);
    assert.ok(songs.length > 0 && songs.length < MIN_HUB_SONGS && songs.every(song => hubs.find(hub => hub.path === to)!.songIds.includes(song.id)), `${to} lists every song of ${from}`);
  }
  assert.equal(redirects.length + hubs.filter(hub => hub.kind === 'universe' || hub.kind === 'zelda').length, new Set(pages.map(entry => entry.universe)).size, 'every universe has a hub or a redirect');
  for (const hub of hubs) {
    assert.ok(hub.songIds.length >= MIN_HUB_SONGS, hub.path);
    assert.equal(hubHead(hub, SITE).robots, undefined, hub.path);
    assert.ok(urls.includes(SITE + hub.path), hub.path);
  }
});

test('the redirects file lists every retired address with and without its closing slash, under the deployment base', () => {
  const lines = redirectsFile([...KEPT_REDIRECTS, { from: 'songs/beta/', to: '' }, { from: 'songs/gamma/', to: 'songs/video-games/' }], '/sub/').split('\n');
  assert.deepEqual(lines, [
    '/sub/song/lullaby-game/ /sub/song/lullaby-trigger/ 301', '/sub/song/lullaby-game /sub/song/lullaby-trigger/ 301',
    '/sub/songs/beta/ /sub/ 301', '/sub/songs/beta /sub/ 301',
    '/sub/songs/gamma/ /sub/songs/video-games/ 301', '/sub/songs/gamma /sub/songs/video-games/ 301',
    '',
  ]);
  // The route that writes the file names it and feeds it the kept redirects and the songbook's.
  const route = readFileSync(new URL('../src/pages/[redirects].ts', import.meta.url), 'utf8');
  assert.match(route, /REDIRECTS_FILE = '_redirects'/);
  assert.match(route, /redirectsFile\(\[\.\.\.KEPT_REDIRECTS, \.\.\.hubRedirects\(pages\)\], import\.meta\.env\.BASE_URL\)/);
  const all = redirectsFile([...KEPT_REDIRECTS, ...hubRedirects(pages)], '/').trimEnd().split('\n');
  assert.ok(all.length <= 2000, 'Cloudflare Pages serves at most 2000 static redirects');
  assert.equal(new Set(all.map(line => line.split(' ')[0])).size, all.length, 'no source is listed twice');
});

test('a song page breadcrumb goes home, then to its home hub, then to the song', () => {
  for (const id of ['lullaby-trigger', pages.find(page => page.universe !== ZELDA_UNIVERSE)!.id]) {
    const page = pages.find(candidate => candidate.id === id)!;
    const home = songHomeHub(entries, page)!;
    const graph = (songHead(page, SITE, undefined, home).structuredData as { '@graph': { '@type': string; itemListElement?: { name: string; item: string }[] }[] })['@graph'];
    const crumbs = graph.find(item => item['@type'] === 'BreadcrumbList')!.itemListElement!;
    assert.deepEqual(crumbs.map(crumb => crumb.item), [SITE, SITE + home.path, `${SITE}song/${id}/`]);
    assert.ok(hubs.some(hub => hub.path === home.path && hub.songIds.includes(id)));
  }
  assert.equal(hubPath(ZELDA_UNIVERSE), 'zelda-ocarina-songs/');
});

test('the song article links to its home hub under the deployment base', () => {
  const page = pages.find(candidate => candidate.id === 'lullaby-trigger')!;
  assert.ok(songArticleHtml(page, [], '/sub/', [], songHomeHub(entries, page)).includes('<a href="/sub/zelda-ocarina-songs/">All Zelda ocarina songs</a>'));
});

test('a hub tells search engines its songs in order, in one list, with a breadcrumb back home', () => {
  const hub = hubOf('universe');
  const graph = (hubHead(hub, SITE).structuredData as { '@graph': Record<string, any>[] })['@graph'];
  const collection = graph.find(item => item['@type'] === 'CollectionPage')!;
  assert.deepEqual(collection.mainEntity.itemListElement.map((item: { url: string }) => item.url), hub.songIds.map(id => `${SITE}song/${id}/`));
  assert.deepEqual(graph.find(item => item['@type'] === 'BreadcrumbList')!.itemListElement.map((crumb: { item: string }) => crumb.item), [SITE, SITE + hub.path]);
  assert.equal(hubHead(hub, SITE).url, SITE + hub.path);
});

test('hub titles and headings are distinct, and the Zelda hub targets "Zelda ocarina songs"', () => {
  assert.equal(new Set(hubs.map(hub => hub.title)).size, hubs.length);
  assert.equal(new Set(hubs.map(hub => hub.h1)).size, hubs.length);
  assert.match(hubOf('zelda').title, /^Zelda Ocarina Songs/);
  assert.deepEqual(hubs.flatMap(hub => [hub.title, hub.h1, hub.description]).filter(text => /[—–]/.test(text)), []);
});

test('the sitemap, llms.txt and home directory keep every earlier entry and add the hubs', () => {
  const ids = pages.map(page => page.id);
  const before = locs(sitemapXml(SITE, ids));
  const after = locs(sitemapXml(SITE, ids, new Map(), hubs));
  assert.deepEqual(after.slice(0, before.length), before);
  assert.equal(after.length, before.length + hubs.length);

  const groups = songGroups(entries);
  const old = llmsTxt(SITE, groups);
  const text = llmsTxt(SITE, groups, hubs);
  assert.equal(text.replace(/## Hubs\n\n(?:- .*\n)+\n/, ''), old);
  assert.ok(text.includes(`(${SITE}zelda-ocarina-songs/)`) && !text.includes('zelda-songs/'));
  assert.deepEqual(hubRedirects(pages).filter(({ from }) => text.includes(`](${SITE}${from})`)), [], 'no retired hub address is listed');

  const reached = new Set(guideHubs(hubs).map(hub => hub.path));
  for (const hub of hubs.filter(hub => hub.kind === 'category')) for (const section of hub.sections) if (section.path) reached.add(section.path);
  assert.deepEqual(hubs.filter(hub => !reached.has(hub.path)).map(hub => hub.path), [], 'every hub is linked from the home or a category hub');
});

test('a category hub links each series to its own hub only when that hub is built', () => {
  for (const hub of hubs.filter(hub => hub.kind === 'category')) for (const section of hub.sections) {
    // Pop and Classics list a category, so they hold songs of other series without being those series' hub.
    const groups = ['Pop', 'Classics'].map(hubPath);
    const own = hubs.find(candidate => (candidate.kind === 'universe' || candidate.kind === 'zelda') && !groups.includes(candidate.path) && section.songs.every(song => candidate.songIds.includes(song.id)));
    assert.equal(section.path, own?.path, `${hub.path} ${section.heading}`);
  }
});

test('a song listed under its game heading does not repeat the game beside its name', () => {
  for (const hub of hubs.filter(hub => hub.kind !== 'universe'))
    for (const section of hub.sections)
      assert.deepEqual(section.songs.filter(song => song.detail.includes(section.heading)).map(song => song.id), [], `${hub.path} ${section.heading}`);
});

test('a collection hub lists exactly the songs that declare it, across universes, at songs/<slug>/, and leaves universe hubs alone', () => {
  const hub = hubOf('collection');
  const members = entries.filter(entry => entry.collections?.includes('christmas')).map(entry => entry.id);
  assert.ok(members.length >= MIN_HUB_SONGS && new Set(entries.filter(entry => members.includes(entry.id)).map(entry => entry.universe)).size > 1);
  assert.equal(hub.path, 'songs/christmas/');
  assert.deepEqual([...hub.songIds].sort(), [...members].sort());
  const titles = hub.sections.flatMap(section => section.songs.map(song => song.title));
  assert.deepEqual(titles, [...titles].sort((a, b) => a.localeCompare(b, 'en')));
  assert.ok(hub.sections[0]!.songs.every(song => song.detail.length > 0 && song.tab === undefined));
  // Membership never changes the universe hubs: a member still sits in the hub its universe gives it.
  for (const id of members) assert.ok(hubs.find(other => other.path === songHomeHub(entries, entries.find(entry => entry.id === id)!)?.path)?.songIds.includes(id), id);
  assert.deepEqual(Object.keys(COLLECTIONS), hubs.filter(other => other.kind === 'collection').map(other => other.path.replace(/^songs\/|\/$/g, '')));
});

test('a collection below the threshold gets no hub; an unknown collection or a universe on its address fails the build', () => {
  const page = (id: string, extra: object = {}) => ({ ...pages[0]!, id, universe: `U${id}`, collections: ['christmas'], ...extra });
  assert.equal(buildHubs([page('a'), page('b')]).some(hub => hub.kind === 'collection'), false);
  assert.equal(buildHubs([page('a'), page('b'), page('c')]).filter(hub => hub.kind === 'collection').length, 1);
  assert.equal(buildHubs([page('a', { collections: [] })]).some(hub => hub.kind === 'collection'), false);
  assert.throws(() => buildHubs([page('a', { collections: ['easter'] })]), /unknown collection "easter"/);
  assert.throws(() => buildHubs([page('a', { universe: 'Christmas' })]), /share the address songs\/christmas\//);
});

test('the sitemap and llms.txt list the collection hub, and the home links it among the guides', () => {
  const hub = hubOf('collection');
  assert.ok(locs(sitemapXml(SITE, pages.map(page => page.id), new Map(), hubs)).includes(SITE + hub.path));
  assert.ok(llmsTxt(SITE, songGroups(entries), hubs).includes(`(${SITE}${hub.path})`));
  assert.deepEqual(guideHubs(hubs).map(guide => guide.path), ['zelda-ocarina-songs/', 'songs/christmas/', 'songs/new/', 'songs/video-games/', 'songs/anime/', 'songs/movies-and-tv/', 'songs/pop/', 'songs/classics/']);
});

test('the New songs hub lists whole days of additions, newest first, until it holds enough songs', () => {
  const hub = hubOf('new');
  assert.equal(hub.path, 'songs/new/');
  const days = [...new Set(pages.flatMap(page => page.added ? [page.added] : []))].sort().reverse();
  const perDay = (day: string) => pages.filter(page => page.added === day).map(page => page.id).sort();
  assert.deepEqual(hub.sections.map(section => [...section.songs.map(song => song.id)].sort()), days.slice(0, hub.sections.length).map(perDay));
  const sizes = hub.sections.map(section => section.songs.length);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  assert.ok(total >= NEW_HUB_MIN_SONGS && total - sizes.at(-1)! < NEW_HUB_MIN_SONGS, 'the last day is the one that reaches the minimum');
  assert.ok(hub.sections.every(section => section.songs.every(song => song.detail === pages.find(page => page.id === song.id)!.meta)), 'a mixed list names each song\'s universe');
  assert.ok(!hub.songIds.some(id => !pages.find(page => page.id === id)!.added), 'launch songs never appear');
  // The page says how it is built with the figures of this build, never fixed ones.
  const day = (heading: string) => heading.replace('Added ', '');
  assert.ok(hub.about![0]!.includes(`at least ${NEW_HUB_MIN_SONGS} songs`));
  assert.ok(hub.about![0]!.includes(`right now that is ${total} songs added on ${hub.sections.length} days, from ${day(hub.sections.at(-1)!.heading)} to ${day(hub.sections[0]!.heading)}.`));
  assert.doesNotMatch(hub.about!.join(' '), /[–—]/);
});

test('the New songs page ranks each day by plays, then title, and lists its songs in that order', () => {
  const hub = hubOf('new');
  // A day can hold a single song, so rank the first day that has two.
  const day = hub.sections.findIndex(section => section.songs.length >= 2);
  assert.ok(day >= 0, 'some day of the New songs page lists two songs');
  const [first, second] = hub.sections[day]!.songs;
  const ranked = newHubByPlays(hub, new Map([[second!.id, 9], ['elsewhere', 99]]));
  assert.equal(ranked.sections[day]!.songs[0]!.id, second!.id);
  assert.equal(ranked.sections[day]!.songs[1]!.id, first!.id, 'unplayed songs keep the title order after the played one');
  assert.deepEqual(ranked.songIds, ranked.sections.flatMap(section => section.songs.map(song => song.id)));
  assert.deepEqual(new Set(ranked.songIds), new Set(hub.songIds));
});

test('hub titles and descriptions carry the Ocarina of Time keywords, no brand, and fit a search result', () => {
  for (const hub of hubs) {
    assert.ok(hub.title.length <= TITLE_LIMIT, `${hub.path}: ${hub.title}`);
    assert.match(hub.title, /Ocarina/, hub.path);
    assert.doesNotMatch(hub.title, /Ocarina Hero|\|/, hub.path);
    assert.ok(hub.description.length <= DESCRIPTION_LIMIT, `${hub.path}: ${hub.description.length}`);
    assert.match(hub.description, /Ocarina of Time/, hub.path);
  }
  const naruto = hubs.find(hub => hub.path === 'songs/naruto/')!;
  assert.equal(naruto.title, 'Naruto Ocarina of Time Songs: Tabs & Notes');
  assert.match(hubOf('zelda').description, /remake/);
});

test('every song is listed by at least one hub, and its home hub is the first such hub', () => {
  assert.deepEqual(entries.filter(entry => !hubs.some(hub => hub.songIds.includes(entry.id))).map(entry => entry.id), []);
  for (const entry of entries) {
    const home = songHomeHub(entries, entry);
    const hub = hubs.find(candidate => candidate.path === home?.path);
    assert.ok(hub?.songIds.includes(entry.id), `${entry.id} -> ${home?.path}`);
    assert.equal(home!.name, hub!.name, entry.id);
  }
  const small = entries.find(entry => entries.filter(other => other.universe === entry.universe).length < MIN_HUB_SONGS && entry.categories[0] === 'Anime')!;
  assert.equal(songHomeHub(entries, small)?.path, 'songs/anime/', 'a song of a small universe lives in its category hub');
  assert.equal(songHomeHub(entries, entries.find(entry => entry.universe === ZELDA_UNIVERSE)!)?.path, 'zelda-ocarina-songs/');
});

test('a category hub lists every song of its category grouped by universe, the largest first, each named with its version or artist', () => {
  const anime = hubs.find(hub => hub.path === 'songs/anime/')!;
  assert.equal(anime.kind, 'category');
  assert.equal(anime.title, 'Anime Songs on Ocarina of Time: Tabs & Notes');
  const members = entries.filter(entry => entry.categories.includes('Anime'));
  assert.deepEqual([...anime.songIds].sort(), members.map(entry => entry.id).sort());
  const sizes = anime.sections.map(section => section.songs.length);
  assert.deepEqual(sizes, [...sizes].sort((a, b) => b - a));
  assert.deepEqual(Object.keys(CATEGORY_HUBS).map(category => hubs.find(hub => hub.kind === 'category' && hub.name === CATEGORY_HUBS[category as keyof typeof CATEGORY_HUBS].name)?.path), ['songs/video-games/', 'songs/anime/', 'songs/movies-and-tv/']);
});

test('the Pop and Classics hubs list their category as the songbook filters it, with the songs filed under another universe', () => {
  for (const category of ['Pop', 'Classics'] as const) {
    const members = filterSongbook(entries, { category }).map(entry => entry.id).sort();
    assert.deepEqual([...hubs.find(hub => hub.path === hubPath(category))!.songIds].sort(), members, category);
  }
  assert.ok(entries.some(entry => entry.categories.includes('Pop') && entry.universe !== 'Pop'), 'the songbook holds a Pop song of another universe');
});

test('a franchise hub carries its curated introduction, and every introduction names a hub that exists', () => {
  const universes = new Set(entries.map(entry => entry.universe));
  for (const [universe, intro] of Object.entries(UNIVERSE_INTROS)) {
    const about = [intro].flat();
    assert.ok(universes.has(universe), universe);
    assert.deepEqual(hubs.find(hub => hub.path === hubPath(universe))?.about, about, universe);
    for (const paragraph of about) {
      const sentences = paragraph.split(/(?<=[.!?])\s+(?=[A-Z])/).length;
      assert.ok(sentences >= 2 && sentences <= 6, `${universe}: ${sentences} sentences`);
      assert.doesNotMatch(paragraph, /[–—]/, universe);
    }
  }
});

test('every hub carries a paragraph beyond its generated intro', () => {
  const bare = hubs.filter(hub => !hub.about?.length).map(hub => hub.path);
  assert.deepEqual(bare, []);
  for (const hub of hubs.filter(hub => hub.kind === 'category' || hub.kind === 'collection')) assert.doesNotMatch(hub.about!.join(' '), /[–—']/, hub.path);
});

test('a hub names its easiest and hardest songs from their measured difficulty, or says they all share one level', () => {
  const page = (id: string, difficulty: SongPage['difficulty']) => ({ ...pages[0]!, id, title: id, universe: 'Test Universe', version: undefined, collections: [], difficulty });
  const mixed = buildHubs([page('B', 'hard'), page('A', 'easy'), page('C', 'expert'), page('D', 'easy'), page('E', 'expert')]).find(hub => hub.kind === 'universe')!;
  assert.equal(mixed.start, 'The easiest songs here are A and D, rated Easy; the hardest are C and E, rated Expert.');
  const single = buildHubs([page('A', 'medium'), page('B', 'medium'), page('C', 'medium')]).find(hub => hub.kind === 'universe')!;
  assert.equal(single.start, 'Every song here is rated Medium.');
  const one = buildHubs([page('A', 'easy'), page('B', 'hard'), page('C', 'hard')]).find(hub => hub.kind === 'universe')!;
  assert.equal(one.start, 'The easiest song here is A, rated Easy; the hardest are B and C, rated Hard.');
  const namesake = (universe: string) => ({ ...page('Main Theme', 'expert'), universe });
  const shared = buildHubs([page('A', 'easy'), namesake('Fairy Tail'), namesake('Detective Conan')]).find(hub => hub.kind === 'category');
  assert.match(shared?.start ?? '', /the hardest are Main Theme \(Detective Conan\) and Main Theme \(Fairy Tail\), rated Expert\.$/);
});
