import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMOS } from './catalogue-loader';
import { readFileSync } from 'node:fs';
import { articleMeasures, RELATED_SHOWN, songArticleHtml, songCardsHtml, songFacts, songIntroHtml, type SongArticle } from '../src/site/song-article';
import { songGuide } from '../src/site/song-guide';
import { SONG_INTROS } from '../src/site/song-intros';
import { escapeHtml, relatedSongs, songGroups, songPageOf } from '../src/site/song-pages';
import { createPassages } from '../src/ui/lesson';
import { createSongbookEntries, openingNotes } from '../src/ui/songbook';

const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

const article: SongArticle = { id: 'song-of-storms', title: 'Song of "Storms" & Rain', universe: 'The Legend of <Zelda>', version: 'Ocarina of Time', noteCount: 23, passageCount: 1, difficulty: 'medium', tab: 'L + D-pad up, R <b>' };
const related = [{ id: 'zeldas-lullaby', title: 'Zelda’s <Lullaby>', meta: 'Zelda · Ocarina of Time' }];

const links = (count: number, prefix: string) => Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}`, title: `Song ${index}`, meta: 'Zelda' }));
const linked = (html: string) => [...html.matchAll(/data-song-link="([^"]+)"/g)].map(match => match[1]);

test('the facts open with what the song is, leave out a version it lacks, then add what its notes measure', () => {
  assert.deepEqual(songFacts(article), [['Universe', 'The Legend of <Zelda>'], ['Version', 'Ocarina of Time'], ['Difficulty', 'Medium'], ['Notes', '23'], ['Passages', '1']]);
  const guide = songGuide({ notes: [{ pitch: 'A4', startBeat: 0, durationBeats: 1 }, { pitch: 'B4', bend: 1, startBeat: 1, durationBeats: 1 }], tempoBpm: 60, passages: [[0, 1]] });
  const facts = songFacts({ ...article, version: undefined, guide });
  assert.deepEqual(facts.slice(0, 5), [['Universe', 'The Legend of <Zelda>'], ['Difficulty', 'Medium'], ['Notes', '23'], ['Passages', '1'], ['Tempo', '60 BPM']]);
  assert.deepEqual(facts.find(([label]) => label === 'Bends'), ['Bends', 'D-pad up (1, on Y)']);
});

test('the article shows the facts as a table and the tab as text, escaped', () => {
  const html = songArticleHtml(article, related, '/');
  assert.ok(html.includes('<dl class="song-guide-facts"><div><dt>Universe</dt><dd>The Legend of &lt;Zelda&gt;</dd></div><div><dt>Version</dt><dd>Ocarina of Time</dd></div>'));
  assert.ok(html.includes('<p id="tab-text" class="tab-text">L + D-pad up, R &lt;b&gt;</p>'));
  assert.doesNotMatch(html, /<b>|<Zelda>/);
});

test('the article links the related songs and the songbook under the deployment base', () => {
  const html = songArticleHtml(article, related, '/sub/');
  assert.ok(html.includes('<a class="song-card" href="/sub/song/zeldas-lullaby/" data-song-link="zeldas-lullaby" data-astro-prefetch><span class="song-card-title">Zelda’s &lt;Lullaby&gt;</span>'));
  assert.ok(html.includes('More The Legend of &lt;Zelda&gt; songs'));
  assert.ok(html.includes('<a href="/sub/" data-view-link="catalog">'));
  assert.doesNotMatch(songArticleHtml(article, [], '/'), /<ul|More The Legend/);
});

test('a bundled song page feeds the article with its opening arrangement and never lists itself', () => {
  const entries = createSongbookEntries(DEMOS);
  const pages = entries.map(songPageOf);
  const page = pages.find(candidate => candidate.id === 'lullaby-trigger')!;
  const others = relatedSongs(songGroups(entries), page);
  const html = songArticleHtml(page, others, '/');
  assert.ok(html.includes(`<dt>Notes</dt><dd>${page.noteCount}</dd>`) && html.includes(`<dt>Passages</dt><dd>${page.passageCount}</dd>`));
  assert.ok(html.includes(page.tab.replace(/&/g, '&amp;')));
  assert.ok(others.length > RELATED_SHOWN && !others.some(link => link.id === page.id));
  assert.deepEqual(linked(html), others.slice(0, RELATED_SHOWN).map(link => link.id));
});

test('everything is open, in order: the facts under one heading, the tab, then the related songs', () => {
  const html = songArticleHtml(article, related, '/');
  assert.ok(html.startsWith('<section class="song-guide"><h2 class="stitched-label">How to play Song of &quot;Storms&quot; &amp; Rain</h2><dl class="song-guide-facts">'));
  const tab = html.indexOf('<section class="song-tab"><h2 class="stitched-label">Song of &quot;Storms&quot; &amp; Rain ocarina tab</h2><p id="tab-text"');
  assert.ok(tab > 0 && tab < html.indexOf('<section class="song-related">') && html.indexOf('<section class="song-related">') < html.indexOf('data-song-link'));
  assert.doesNotMatch(html, /<details|hidden/);
});

test('the article links at most RELATED_SHOWN songs: the first of each list, and a single list fills them all', () => {
  const liked = links(6, 'liked');
  const universe = links(RELATED_SHOWN + 2, 'universe');
  assert.deepEqual(linked(songArticleHtml(article, universe, '/', liked)), [...liked.slice(0, 4), ...universe.slice(0, 4)].map(link => link.id));
  assert.deepEqual(linked(songArticleHtml(article, universe, '/', liked.slice(0, 1))), [liked[0]!, ...universe.slice(0, RELATED_SHOWN - 1)].map(link => link.id));
  assert.deepEqual(linked(songArticleHtml(article, universe, '/')), universe.slice(0, RELATED_SHOWN).map(link => link.id));
  assert.deepEqual(linked(songArticleHtml(article, [], '/', links(RELATED_SHOWN + 1, 'liked'))).length, RELATED_SHOWN);
});

test('songs players may also like come first as cards', () => {
  const alsoLike = [{ id: 'tapion', title: 'Tapion’s Theme', meta: 'Dragon Ball Z' }];
  const html = songArticleHtml(article, related, '/', alsoLike);
  const [before, after] = html.split('<h2 class="stitched-label">You may also like</h2>');
  assert.ok(after !== undefined && !before!.includes('data-song-link'));
  assert.ok(after.indexOf('data-song-link="tapion"') < after.indexOf('More The Legend of &lt;Zelda&gt; songs'));
  assert.doesNotMatch(songArticleHtml(article, related, '/'), /You may also like/);
  assert.equal(songCardsHtml(alsoLike, '/sub/'), '<ul class="song-cards"><li><a class="song-card" href="/sub/song/tapion/" data-song-link="tapion" data-astro-prefetch><span class="song-card-title">Tapion’s Theme</span><span class="song-card-meta">Dragon Ball Z</span></a></li></ul>');
});

test('the curated intro is an open section of its own: an About heading, then every paragraph, with nothing to unfold', () => {
  const intro = SONG_INTROS['catalogue-megalovania']!;
  const paragraphs = intro.split('\n\n');
  assert.ok(paragraphs.length > 1, 'fixture needs a multi-paragraph intro');
  assert.equal(songIntroHtml({ id: 'catalogue-megalovania', title: 'Megalo "vania"' }),
    `<h2 id="song-intro-title" class="stitched-label">About Megalo &quot;vania&quot;</h2>${paragraphs.map(text => `<p>${escapeHtml(text)}</p>`).join('')}`);
  assert.equal(songIntroHtml({ id: 'no-intro', title: 'None' }), '');
  assert.ok(!songArticleHtml({ ...article, id: 'catalogue-megalovania' }, related, '/').includes(escapeHtml(intro).slice(0, 40)));
});

test('the intro follows the player and precedes the facts, outside the title block and the article the app rewrites', () => {
  const view = source('components/views/LessonView.astro');
  const heading = view.slice(view.indexOf('<div class="lesson-heading">'), view.indexOf('<div id="song-modes"'));
  assert.ok(!heading.includes('intro'), 'nothing between the title and the player');
  const intro = view.indexOf('<section id="song-intro"');
  assert.ok(intro > view.indexOf('</dialog>') && intro < view.indexOf('<section id="song-article"'));
});

test('the app never draws the intros, so its script does not carry their text', () => {
  const app = source('ui/features/staff.ts') + source('ui/features/suggestions.ts');
  assert.doesNotMatch(app, /songIntroHtml|song-intros/);
});

test('the article measures a song over its own passages, whatever screen shows the lesson', () => {
  const song = createSongbookEntries(DEMOS).find(entry => entry.id === 'catalogue-megalovania')!;
  const page = songPageOf(song);
  const notes = openingNotes(song.track);
  const measures = articleMeasures(notes, song.track.tempoBpm, song.track.phraseStarts);
  // A wide lesson staff packs the same notes into fewer passages; the article does not follow it.
  const wide = createPassages(notes, song.track.tempoBpm, song.track.phraseStarts, 16, true);
  assert.ok(wide.length < measures.passageCount, 'fixture needs a song whose passages depend on the staff width');
  assert.equal(measures.passageCount, createPassages(notes, song.track.tempoBpm, song.track.phraseStarts).length);
  assert.deepEqual(songFacts({ ...page, ...measures }), songFacts(page), 'the app states the facts of the built page');
  // The app measures with the same function and never with the passages of its own staff.
  const render = source('ui/features/staff.ts');
  const body = render.slice(render.indexOf('function renderSongArticle'), render.indexOf('export function updateLessonHeading'));
  assert.match(body, /articleMeasures\(/);
  assert.doesNotMatch(body, /state\.passages/);
});

test('the article links the song\'s home hub by name, and none when it has no indexable hub', () => {
  const html = songArticleHtml(article, related, '/sub/', [], { name: 'Anime songs', path: 'songs/anime/' });
  assert.ok(html.includes('<a href="/sub/songs/anime/">All Anime songs</a>'));
  assert.doesNotMatch(songArticleHtml(article, related, '/sub/'), /All /);
});
