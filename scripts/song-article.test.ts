import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMOS } from './catalogue-loader';
import { RELATED_SHOWN, songArticleHtml, songCardsHtml, songSummary, type SongArticle } from '../src/site/song-article';
import { songGuide } from '../src/site/song-guide';
import { SONG_INTROS } from '../src/site/song-intros';
import { relatedSongs, songGroups, songPageOf } from '../src/site/song-pages';
import { createSongbookEntries } from '../src/ui/songbook';

const article: SongArticle = { id: 'song-of-storms', title: 'Song of "Storms" & Rain', universe: 'The Legend of <Zelda>', version: 'Ocarina of Time', noteCount: 23, passageCount: 1, difficulty: 'medium', tab: 'L + D-pad up, R <b>' };
const related = [{ id: 'zeldas-lullaby', title: 'Zelda’s <Lullaby>', meta: 'Zelda · Ocarina of Time' }];

test('the summary states the song, its version, size and difficulty from its own data', () => {
  assert.equal(songSummary(article), 'Song of "Storms" & Rain (Ocarina of Time) from The Legend of <Zelda>: 23 notes in 1 passage, Medium difficulty.');
  assert.equal(songSummary({ ...article, version: undefined, noteCount: 1, passageCount: 3 }), 'Song of "Storms" & Rain from The Legend of <Zelda>: 1 note in 3 passages, Medium difficulty.');
});

test('the article shows the tab and the summary as text, escaped', () => {
  const html = songArticleHtml(article, related, '/');
  assert.ok(html.includes('<p id="tab-text" class="tab-text">L + D-pad up, R &lt;b&gt;</p>'));
  assert.ok(html.includes('Song of &quot;Storms&quot; &amp; Rain (Ocarina of Time) from The Legend of &lt;Zelda&gt;'));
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
  assert.ok(html.includes(`${page.noteCount} notes in ${page.passageCount} passages`));
  assert.ok(html.includes(page.tab.replace(/&/g, '&amp;')));
  assert.ok(!others.some(link => link.id === page.id) && others.every(link => html.includes(`href="/song/${link.id}/"`)));
});

test('the tab stays open under a keyword heading; related songs fold under one closed disclosure, past the first cards under "Show N more"', () => {
  const links = Array.from({ length: RELATED_SHOWN + 2 }, (_, index) => ({ id: `song-${index}`, title: `Song ${index}`, meta: 'Zelda' }));
  const html = songArticleHtml(article, links, '/');
  const [opened, disclosed] = html.split('<details class="song-about">');
  assert.ok(opened!.startsWith('<section class="song-tab"><h2 class="stitched-label">Song of &quot;Storms&quot; &amp; Rain ocarina tab</h2>'));
  assert.ok(opened!.includes('id="tab-text"') && !disclosed!.includes('id="tab-text"'));
  assert.ok(!opened!.includes('data-song-link'), 'related songs are folded, not open');
  assert.doesNotMatch(html, /<details[^>]* open/);
  const [shown, folded] = html.split('<details class="song-cards-more"><summary>Show 2 more</summary>');
  assert.ok(folded !== undefined);
  assert.ok(links.slice(0, RELATED_SHOWN).every(link => shown!.includes(`data-song-link="${link.id}"`)));
  assert.ok(links.slice(RELATED_SHOWN).every(link => !shown!.includes(`data-song-link="${link.id}"`) && folded.includes(`data-song-link="${link.id}"`)));
  assert.doesNotMatch(songArticleHtml(article, links.slice(0, RELATED_SHOWN), '/'), /song-cards-more/);
});

test('songs players may also like come first as cards, and the hint counts every linked song', () => {
  const alsoLike = [{ id: 'tapion', title: 'Tapion’s Theme', meta: 'Dragon Ball Z' }];
  const html = songArticleHtml(article, related, '/', alsoLike);
  const [before, after] = html.split('<h2 class="stitched-label">You may also like</h2>');
  assert.ok(after !== undefined && !before!.includes('data-song-link'));
  assert.ok(after.indexOf('data-song-link="tapion"') < after.indexOf('More The Legend of &lt;Zelda&gt; songs'));
  assert.ok(html.includes('<span class="song-about-title">More songs</span><span class="song-about-hint">2 related songs</span>'));
  assert.doesNotMatch(songArticleHtml(article, related, '/'), /You may also like/);
  assert.equal(songCardsHtml(alsoLike, '/sub/'), '<ul class="song-cards"><li><a class="song-card" href="/sub/song/tapion/" data-song-link="tapion" data-astro-prefetch><span class="song-card-title">Tapion’s Theme</span><span class="song-card-meta">Dragon Ball Z</span></a></li></ul>');
});

test('the guide and the curated intro stay open first, escaped', () => {
  const guide = songGuide({ notes: [{ pitch: 'A4', startBeat: 0, durationBeats: 1 }, { pitch: 'B4', bend: 1, startBeat: 1, durationBeats: 1 }], tempoBpm: 60, passages: [[0, 1]] });
  const html = songArticleHtml({ ...article, id: 'catalogue-megalovania', guide }, related, '/');
  const [open, folded] = html.split('<details class="song-about">');
  assert.ok(folded !== undefined);
  assert.ok(open!.startsWith(`<section class="song-guide"><h2 class="stitched-label">How to play Song of &quot;Storms&quot; &amp; Rain</h2><p class="song-intro">${SONG_INTROS['catalogue-megalovania']}</p>`));
  assert.ok(open!.includes('<dt>Bends</dt><dd>D-pad up (1, on Y)</dd>') && open!.includes('<strong>Practice tip:</strong>'));
  assert.ok(!folded.includes('song-guide'));
  assert.match(songArticleHtml({ ...article, id: 'catalogue-megalovania' }, [], '/'), /^<section class="song-guide"><h2 class="stitched-label">About Song of &quot;Storms&quot; &amp; Rain<\/h2><p class="song-intro">/);
  assert.doesNotMatch(songArticleHtml({ ...article, id: 'no-intro' }, [], '/'), /song-guide/);
  assert.ok(open!.indexOf('song-guide') < open!.indexOf('song-tab'), 'the guide comes before the tab');
});

test('the article links the song\'s home hub by name, and none when it has no indexable hub', () => {
  const html = songArticleHtml(article, related, '/sub/', [], { name: 'Anime songs', path: 'songs/anime/' });
  assert.ok(html.includes('<a href="/sub/songs/anime/">All Anime songs</a>'));
  assert.doesNotMatch(songArticleHtml(article, related, '/sub/'), /All /);
});
