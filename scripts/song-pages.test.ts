import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEMOS } from './catalogue-loader';
import { DESCRIPTION_LIMIT, qualifiedSongName, songDocumentTitle, TITLE_LIMIT } from '../src/ui/route';
import { createSongbookEntries, letterAnchors, openingNotes, sortSongbook, songTitleQualifier } from '../src/ui/songbook';
import { songbookListHtml } from '../src/site/song-row';
import { staffHasModifiers } from '../src/ui/lesson';
import { homeHead, jsonLd, PUBLISHER_PROFILES } from '../src/site/site';
import { buildHubs, hubHead } from '../src/site/hubs';
import { popularHead } from '../src/site/popular';
import { ABOUT_PAGE, infoHead } from '../src/site/info-pages';
import { llmsTxt, relatedSongs, robotsTxt, sitemapXml, songGroups, songHead, songPageLinks, songPageOf } from '../src/site/song-pages';
import { GAME_SONG_IDS } from '../src/ui/featured';

const SITE = 'https://ocarinahero.app/';
const song = { id: 'song-of-storms', title: 'Song of "Storms" & Rain', meta: 'Zelda · Ocarina of Time', qualifier: 'Ocarina of Time', universe: 'The Legend of <Zelda>', details: 'Ocarina of Time · 23 notes', tab: 'L R X | L + D-pad up' };
const graphItem = (data: unknown, type: string) => (data as { '@graph': { '@type': string }[] })['@graph'].find(item => item['@type'] === type) as Record<string, any>;

test('a song page carries its own title, description, canonical address and share preview', () => {
  const head = songHead(song, SITE);
  assert.equal(head.title, 'Song of "Storms" & Rain: Ocarina of Time Tabs & Notes');
  assert.equal(head.shareTitle, head.title);
  assert.equal(head.url, 'https://ocarinahero.app/song/song-of-storms/');
  assert.equal(head.description, 'How to play Song of "Storms" & Rain on the ocarina in Ocarina of Time and the remake: L R X | L + D-pad up. Listen and practice free.');
});

test('the page of a bundled song carries the tab the lesson opens with', () => {
  const lullaby = songPageOf(createSongbookEntries(DEMOS).find(entry => entry.id === 'lullaby-trigger')!);
  assert.equal(lullaby.tab, 'L + Stick up, R + Stick up, L, L + Stick down, L, L + Stick up, R + Stick up, L, L + Stick up, R + Stick up, X, Y + D-pad up, R + Stick up, R, R + D-pad down, L');
  assert.equal(lullaby.details, 'Ocarina of Time · 16 notes · 4 passages');
});

test('a song page opens with the lesson its first script render settles on: the staff height of its arrangement and its universe icon', () => {
  const entries = createSongbookEntries(DEMOS);
  const pages = entries.map(songPageOf);
  for (const [index, page] of pages.entries()) {
    assert.equal(page.staffModifiers, staffHasModifiers(openingNotes(entries[index]!.track)), page.id);
    assert.equal(page.icon, entries[index]!.icon, page.id);
  }
  assert.ok(pages.some(page => page.staffModifiers) && pages.some(page => !page.staffModifiers), 'the catalogue has both kinds');
});

test('the sitemap lists the home, the Popular page and every song', () => {
  const xml = sitemapXml(SITE, ['ode', 'song-of-storms']);
  assert.deepEqual([...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => match[1]),
    ['https://ocarinahero.app/', 'https://ocarinahero.app/popular/', 'https://ocarinahero.app/song/ode/', 'https://ocarinahero.app/song/song-of-storms/']);
});

test('the sitemap dates a song only when its day is known, and the home carries the newest day', () => {
  const xml = sitemapXml(SITE, ['ode', 'song-of-storms'], new Map([['ode', '2026-01-02'], ['other', '2026-03-04']]));
  assert.deepEqual([...xml.matchAll(/<loc>([^<]*)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?/g)].map(match => [match[1], match[2]]), [
    ['https://ocarinahero.app/', '2026-03-04'],
    ['https://ocarinahero.app/popular/', undefined],
    ['https://ocarinahero.app/song/ode/', '2026-01-02'],
    ['https://ocarinahero.app/song/song-of-storms/', undefined],
  ]);
});

test('robots.txt points crawlers to the sitemap', () => {
  assert.match(robotsTxt(SITE), /^User-agent: \*\nAllow: \/\n\nSitemap: https:\/\/ocarinahero\.app\/sitemap\.xml\n$/);
});

test('the pages.dev address is kept out of search results, the custom domain is not', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  assert.match(headers, /^https:\/\/:project\.pages\.dev\/\*\n\s+X-Robots-Tag: noindex$/m);
  assert.doesNotMatch(headers, /^\/\*\n(?:\s+.*\n)*?\s+X-Robots-Tag/m);
});

test('no two bundled songs share a page title', () => {
  const titles = createSongbookEntries(DEMOS).map(song => songDocumentTitle(song.title, songTitleQualifier(song)));
  assert.deepEqual(titles.filter((title, index) => titles.indexOf(title) !== index), []);
});

test('a page title tells a song apart by its version, else its artist, else its universe', () => {
  const entry = (fields: object) => ({ title: 'Main Theme', universe: 'The Legend of Zelda', ...fields }) as Parameters<typeof songTitleQualifier>[0];
  assert.equal(songTitleQualifier(entry({ version: "Majora's Mask", artist: 'Koji Kondo' })), "Majora's Mask");
  assert.equal(songTitleQualifier(entry({ artist: 'Koji Kondo' })), 'Koji Kondo');
  assert.equal(songTitleQualifier(entry({})), 'Zelda');
});

test('a dated version never nests brackets: a bare medium gives way to the universe, a named work keeps its name', () => {
  const entry = (universe: string, version: string) => ({ universe, version }) as Parameters<typeof songTitleQualifier>[0];
  assert.equal(songTitleQualifier(entry('Aladdin', 'Film (1992)')), 'Aladdin, 1992');
  assert.equal(songTitleQualifier(entry('Stranger Things', 'TV series (2016)')), 'Stranger Things, 2016');
  assert.equal(songTitleQualifier(entry('Fullmetal Alchemist', 'Fullmetal Alchemist (2003)')), 'Fullmetal Alchemist, 2003');
  const qualifiers = createSongbookEntries(DEMOS).map(songTitleQualifier);
  assert.deepEqual(qualifiers.filter(qualifier => /[()]/.test(qualifier)), []);
});

test('an undated version stays the page title qualifier as written', () => {
  const songOfTime = createSongbookEntries(DEMOS).find(song => song.id === 'catalogue-oot-song-of-time')!;
  assert.equal(songDocumentTitle(songOfTime.title, songTitleQualifier(songOfTime)), 'Song of Time: Ocarina of Time Tabs & Notes');
});

test('every bundled song id is safe as a directory and URL segment', () => {
  assert.deepEqual(DEMOS.map(track => track.id).filter(id => !/^[a-z0-9-]+$/.test(id)), []);
});

test('a song page describes its song to search engines', () => {
  const head = songHead(song, SITE, undefined, { name: 'The Legend of <Zelda> songs', path: 'songs/the-legend-of-zelda/' });
  const page = graphItem(head.structuredData, 'WebPage');
  assert.equal(page.url, 'https://ocarinahero.app/song/song-of-storms/');
  assert.equal(page.about['@type'], 'MusicComposition');
  assert.equal(page.about.name, 'Song of "Storms" & Rain');
  assert.equal(page.mainEntity.text, song.tab);
  const crumbs = graphItem(head.structuredData, 'BreadcrumbList').itemListElement;
  assert.deepEqual(crumbs.map((crumb: { name: string; item: string }) => [crumb.name, crumb.item]),
    [['Ocarina Hero', 'https://ocarinahero.app/'], ['The Legend of <Zelda> songs', 'https://ocarinahero.app/songs/the-legend-of-zelda/'], ['Song of "Storms" & Rain', 'https://ocarinahero.app/song/song-of-storms/']]);
});

test('a song page dates its change only when the day is known', () => {
  assert.equal(graphItem(songHead(song, SITE, '2026-03-04').structuredData, 'WebPage').dateModified, '2026-03-04');
  assert.ok(!('dateModified' in graphItem(songHead(song, SITE).structuredData, 'WebPage')));
});

test('a closing tag inside structured data cannot end its script element early', () => {
  assert.doesNotMatch(jsonLd(songHead(song, SITE).structuredData), /<\//);
  assert.deepEqual(JSON.parse(jsonLd({ title: '</script><b>' })), { title: '</script><b>' });
});

test('the other songs of a universe exclude the song itself', () => {
  const groups = songGroups(createSongbookEntries(DEMOS));
  const zelda = songPageOf(createSongbookEntries(DEMOS).find(entry => entry.id === 'lullaby-trigger')!);
  const others = relatedSongs(groups, zelda);
  assert.ok(others.length > 0 && !others.some(link => link.id === zelda.id));
});

test('a song page links ranked, deterministic suggestions: its franchise first, or six songs players may also like', () => {
  const entries = createSongbookEntries(DEMOS);
  const ids = (links: readonly { id: string }[]) => links.map(link => link.id);
  const universeOf = (id: string) => entries.find(entry => entry.id === id)!.universe;

  const single = songPageLinks(entries, 'catalogue-tapion');
  assert.deepEqual(single, songPageLinks(entries, 'catalogue-tapion'), 'the same build gives the same links');
  assert.equal(single.alsoLike.length, 6);
  assert.deepEqual(single.related, []);
  assert.equal(single.alsoLike[0]!.id, 'catalogue-naruto', 'a curated pair leads');
  assert.ok(!ids(single.alsoLike).includes('catalogue-tapion'));

  const [first, second] = GAME_SONG_IDS as readonly [string, string];
  const zelda = songPageLinks(entries, first);
  assert.deepEqual(zelda.alsoLike, [], 'a franchise keeps its own list');
  assert.equal(zelda.related[0]!.id, second, 'the game\'s next song leads its franchise');
  assert.deepEqual([...ids(zelda.related)].sort(), ids(relatedSongs(songGroups(entries), { id: first, universe: universeOf(first) })).sort(), 'every other song of the franchise stays linked');

  const pop = songPageLinks(entries, 'v1');
  assert.deepEqual(ids(pop.alsoLike).slice(0, 3).sort(), ['catalogue-mr-brightside', 'catalogue-numb', 'catalogue-smells-like-teen-spirit'], 'its curated pairs and the same artist lead a Pop song');
  const linkedPop = [...ids(pop.alsoLike), ...ids(pop.related)].filter(id => universeOf(id) === 'Pop');
  assert.equal(new Set(linkedPop).size, linkedPop.length, 'no Pop song is linked twice');
  assert.deepEqual(linkedPop.sort(), entries.filter(entry => entry.universe === 'Pop' && entry.id !== 'v1').map(entry => entry.id).sort(), 'every other Pop song stays linked');

  assert.equal(zelda.upNext.length, 3);
  assert.deepEqual(zelda.upNext[0], { id: second, title: entries.find(entry => entry.id === second)!.title, meta: 'More Zelda' }, 'Up next words why each song is there');
  assert.ok(entries.every(entry => songPageLinks(entries, entry.id).upNext.every(link => !/[\u2013\u2014]/.test(link.meta))), 'no dashes in the reasons');
});

test('a song page links the same songs whatever order the songbook arrives in: the build reads it in catalogue order, the app by title', () => {
  const built = createSongbookEntries(DEMOS);
  const inApp = sortSongbook(built);
  assert.notDeepEqual(inApp.map(entry => entry.id), built.map(entry => entry.id), 'the two orders differ');
  for (const entry of built) assert.deepEqual(songPageLinks(inApp, entry.id), songPageLinks(built, entry.id), entry.id);
});

test('the home page renders the songbook list as song links before any script runs, as the app draws it on a first visit', () => {
  const songs = createSongbookEntries(DEMOS);
  const groups = songGroups(songs);
  assert.equal(groups[0]!.universe, 'The Legend of Zelda');
  assert.equal(groups.reduce((sum, group) => sum + group.songs.length, 0), songs.length);
  const html = songbookListHtml(songs, '/', () => '');
  const [shelf, all] = html.split('<h2 class="shelf-title eyebrow stitched-label">All songs</h2>');
  assert.ok(shelf!.startsWith('<h2 class="shelf-title eyebrow stitched-label">Songs from the game</h2>'));
  assert.deepEqual([...shelf!.matchAll(/data-song="([^"]+)"/g)].map(match => match[1]), GAME_SONG_IDS.filter(id => songs.some(entry => entry.id === id)));
  const listed = [...all!.matchAll(/<a class="song-open" href="\/song\/([^/]+)\/"/g)].map(match => match[1]!);
  assert.deepEqual(listed, sortSongbook(songs).map(entry => entry.id), 'every song once, in the app\'s order');
  assert.equal((all!.match(/data-letter="/g) ?? []).length, letterAnchors(sortSongbook(songs)).length);
  assert.equal(graphItem(homeHead('https://ocarinahero.app/', songs.length).structuredData, 'WebApplication').offers.price, '0');
});

test('llms.txt summarises the app and links every song page', () => {
  const songs = createSongbookEntries(DEMOS);
  const text = llmsTxt(SITE, songGroups(songs));
  assert.match(text, /^# Ocarina Hero\n\n> /);
  for (const entry of songs) assert.ok(text.includes(`(https://ocarinahero.app/song/${entry.id}/)`), entry.id);
});

test('every page type defines in its own graph the WebSite it is part of, with the publisher and its profiles', () => {
  const pages = createSongbookEntries(DEMOS).map(songPageOf);
  const heads = { home: homeHead(SITE, pages.length), song: songHead(pages[0]!, SITE), hub: hubHead(buildHubs(pages)[0]!, SITE), popular: popularHead(SITE, []), info: infoHead(ABOUT_PAGE, SITE) };
  for (const [kind, head] of Object.entries(heads)) {
    const website = graphItem(head.structuredData, 'WebSite');
    assert.equal(website?.['@id'], `${SITE}#website`, kind);
    assert.deepEqual(website.publisher.sameAs, [...PUBLISHER_PROFILES], kind);
    const referenced = JSON.stringify(head.structuredData).match(/"isPartOf":\{"@id":"([^"]+)"/g) ?? [];
    assert.ok(referenced.every(reference => reference.includes(`${SITE}#website`)), kind);
  }
});

test('a song page states the day its song joined the catalogue; launch songs claim none', () => {
  const pages = createSongbookEntries(DEMOS).map(songPageOf);
  const dated = pages.find(page => page.added)!;
  assert.equal(graphItem(songHead(dated, SITE).structuredData, 'WebPage').datePublished, dated.added);
  assert.equal(graphItem(songHead(pages.find(page => !page.added)!, SITE).structuredData, 'WebPage').datePublished, undefined);
});

test('the home counts its songs in whole hundreds, so the copy never overstates or goes stale', () => {
  assert.match(homeHead(SITE, 344).description, /^Play over 300 songs /);
  assert.match(homeHead(SITE, 400).description, /^Play over 300 songs /, 'exactly 400 is not over 400');
  assert.match(homeHead(SITE, 401).description, /^Play over 400 songs /);
  assert.ok(graphItem(homeHead(SITE, 344).structuredData, 'WebApplication').featureList.includes('Over 300 game, anime, film, pop and classic melodies'));
});

test('a song title reads as people search: the song, its qualifier, then the Ocarina of Time keywords, shortened to fit', () => {
  assert.equal(songDocumentTitle('Megalovania', 'Undertale'), 'Megalovania (Undertale): Ocarina of Time Tabs & Notes');
  assert.equal(songDocumentTitle('Song of Time', 'Ocarina of Time'), 'Song of Time: Ocarina of Time Tabs & Notes', 'a qualifier the keywords already say is left out');
  assert.equal(songDocumentTitle('Never Gonna Give You Up', 'Rick Astley'), 'Never Gonna Give You Up (Rick Astley): Ocarina of Time Tabs');
  assert.equal(songDocumentTitle('Rudolph the Red-Nosed Reindeer', 'Gene Autry'), 'Rudolph the Red-Nosed Reindeer (Gene Autry) Ocarina Tabs');
  const long = songDocumentTitle('A Very Long Song Title That Cannot Fit At All', 'Some Long Qualifier');
  assert.equal(long, 'A Very Long Song Title That Cannot Fit At All (Some Long Qualifier): Ocarina of Time Tabs', 'too long for every form keeps the full keywords');
  const pages = createSongbookEntries(DEMOS).map(songPageOf);
  const titles = pages.map(page => songHead(page, SITE).title);
  assert.deepEqual(titles.filter(title => / \| |Ocarina Hero/.test(title)), [], 'no brand suffix');
  const over = titles.filter(title => title.length > TITLE_LIMIT);
  assert.ok(over.every(title => title.endsWith(': Ocarina of Time Tabs')), over.join('\n'));
});

test('a song description answers with the first buttons of its tab and fits a search result', () => {
  const pages = createSongbookEntries(DEMOS).map(songPageOf);
  for (const page of pages) {
    const { description } = songHead(page, SITE);
    assert.ok(description.length <= DESCRIPTION_LIMIT, `${page.id}: ${description.length}`);
    const name = qualifiedSongName(page.title, page.qualifier);
    assert.ok(description.startsWith(`How to play ${name} on the ocarina`) || description.startsWith(`${name} on the ocarina`), page.id);
  }
  const megalovania = pages.find(page => page.id === 'catalogue-megalovania')!;
  const { description } = songHead(megalovania, SITE);
  const shown = description.slice(description.indexOf(': ') + 2, description.indexOf('…'));
  assert.ok(megalovania.tab.startsWith(shown), 'the buttons shown are the start of the tab, cut between notes');
  assert.ok(description.endsWith('… Listen and practice free.'));
});

test('the home title names the brand people search for and the catalogue in Ocarina of Time terms', () => {
  const head = homeHead(SITE, 344);
  assert.equal(head.title, 'Ocarina Hero: Ocarina of Time Tabs for Over 300 Songs');
  assert.ok(head.description.length <= DESCRIPTION_LIMIT, String(head.description.length));
});

test('a song breadcrumb and its article link lead to the song\'s home hub, never to a hub kept out of the index', () => {
  const entries = createSongbookEntries(DEMOS);
  const small = entries.find(entry => entries.filter(other => other.universe === entry.universe).length === 1 && entry.categories[0] === 'Film')!;
  const links = songPageLinks(entries, small.id);
  assert.equal(links.home?.path, 'songs/movies-and-tv/');
  const crumbs = graphItem(songHead(songPageOf(small), SITE, undefined, links.home).structuredData, 'BreadcrumbList').itemListElement;
  assert.equal(crumbs[1].item, `${SITE}songs/movies-and-tv/`);
  assert.equal(graphItem(songHead(songPageOf(small), SITE).structuredData, 'BreadcrumbList').itemListElement.length, 2, 'without a home hub the trail skips the middle step');
});
