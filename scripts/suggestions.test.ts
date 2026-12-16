import assert from 'node:assert/strict';
import test from 'node:test';
import { suggestSongs, type SuggestionContext, type SuggestionSong } from '../src/core/suggestions';
import { CURATED_PAIRS, suggestionLink } from '../src/ui/song-affinity';
import { GAME_SONG_IDS } from '../src/ui/featured';
import { createVisit, VISIT_STORAGE } from '../src/ui/session-history';
import { createSongbookEntries } from '../src/ui/songbook';
import { CATALOGUE_INDEX } from '../src/core/songs/catalogue-index';
import { INLINE_DEMOS } from '../src/core/demo';

type Song = SuggestionSong & { readonly title: string };

const song = (id: string, universe: string, extra: Partial<Song> = {}): Song => ({
  id, title: id, universe, categories: ['Games'], difficulty: { score: 4 }, ...extra,
});
const pop = (id: string, artist: string, score = 4): Song => song(id, 'Pop', { categories: ['Pop'], artist, difficulty: { score } });
const ids = (songs: readonly { song: Song }[]) => songs.map(pick => pick.song.id);
const rank = (songs: readonly Song[], context: SuggestionContext, count?: number) => suggestSongs(songs, context, count);

const LIBRARY: readonly Song[] = [
  song('zelda-a', 'Zelda', { version: 'Ocarina of Time' }), song('zelda-b', 'Zelda', { version: 'Ocarina of Time' }),
  song('zelda-c', 'Zelda', { version: 'Ocarina of Time' }), song('zelda-d', 'Zelda'),
  song('mario-a', 'Mario'), song('mario-b', 'Mario'), song('sonic-a', 'Sonic'), song('sonic-b', 'Sonic'),
  song('naruto-a', 'Naruto', { categories: ['Anime'] }), song('naruto-b', 'Naruto', { categories: ['Anime'] }),
  song('ghibli-a', 'Studio Ghibli', { categories: ['Anime', 'Film'] }),
  pop('linkin-a', 'Linkin Park'), pop('linkin-b', 'Linkin Park'), pop('aha', 'a-ha'), pop('rick', 'Rick Astley'), pop('queen', 'Queen'),
];

test('the current song and every song opened earlier in the visit are never suggested', () => {
  const visit = [{ id: 'zelda-a', outcome: 'completed' as const }, { id: 'zelda-b', outcome: 'opened' as const }, { id: 'mario-a', outcome: 'listened' as const }];
  for (const count of [3, 12]) {
    const picked = ids(rank(LIBRARY, { currentId: 'zelda-a', visit }, count));
    assert.ok(picked.length > 0);
    assert.ok(!picked.some(id => ['zelda-a', 'zelda-b', 'mario-a'].includes(id)), picked.join());
  }
});

test('slot A of an Ocarina of Time song is the next not yet completed song of the game, wrapping around', () => {
  const [first, second, third] = GAME_SONG_IDS as readonly [string, string, string, ...string[]];
  const game = GAME_SONG_IDS.map(id => song(id, 'The Legend of Zelda', { version: 'Ocarina of Time' }));
  const songs = [...game.slice().reverse(), song('other-zelda', 'The Legend of Zelda', { version: 'Ocarina of Time', difficulty: { score: 4 } })];
  const context = { sequences: [GAME_SONG_IDS] };
  assert.equal(rank(songs, { ...context, currentId: first, history: { [second]: { completed: true, openedAt: 1 } } })[0]?.song.id, third);
  assert.equal(rank(songs, { ...context, currentId: GAME_SONG_IDS.at(-1)! })[0]?.song.id, first);
  assert.deepEqual(rank(songs, { ...context, currentId: first })[0]?.reason, { kind: 'franchise', universe: 'The Legend of Zelda' });
});

test('a Pop song leads with the same artist, then a franchise song leads with its franchise; a curated pair counts as a relation', () => {
  // The other Linkin Park song is far harder and the a-ha song saved and popular, so only slot A keeps the artist first.
  const library = LIBRARY.map(item => item.id === 'linkin-b' ? { ...item, difficulty: { score: 9 } } : item);
  const [lead, ...rest] = rank(library, { currentId: 'linkin-a', popular: [{ id: 'aha', plays: 50 }], saved: new Set(['aha']) });
  assert.equal(lead?.song.id, 'linkin-b');
  assert.equal(rest[0]?.song.id, 'aha');
  assert.deepEqual(lead?.reason, { kind: 'artist', artist: 'Linkin Park' });
  assert.ok(!rest.some(pick => pick.song.artist === 'Linkin Park'));
  const zelda = rank(LIBRARY, { currentId: 'zelda-d' })[0];
  assert.equal(zelda?.song.universe, 'Zelda');
  assert.deepEqual(zelda?.reason, { kind: 'franchise', universe: 'Zelda' });
  const versionless = LIBRARY.find(item => item.id === 'zelda-d')!;
  assert.equal(rank([versionless, ...LIBRARY.filter(item => item !== versionless)], { currentId: 'zelda-a' })[0]?.song.version, 'Ocarina of Time', 'the same game comes before the rest of its franchise');
  const rickroll = [...LIBRARY.filter(item => item.id !== 'rick'), song('rick', 'Rickroll', { difficulty: { score: 9 } })];
  const paired = rank(rickroll, { currentId: 'aha', pairs: [['aha', 'rick']], popular: [{ id: 'queen', plays: 50 }], saved: new Set(['queen']) })[0];
  assert.equal(paired?.song.id, 'rick');
  assert.deepEqual(paired?.reason, { kind: 'pair', anchorId: 'aha' });
  const fans = rank(LIBRARY, { currentId: 'queen', visit: [{ id: 'queen', outcome: 'opened' }, { id: 'aha', outcome: 'completed' }], pairs: [['aha', 'rick']] }, 1)[0];
  assert.deepEqual([fans?.song.id, fans?.reason], ['rick', { kind: 'pair', anchorId: 'aha' }], 'a pair of an earlier song of the visit counts too');
});

test('the same artist outranks a curated pair, and the pair still follows', () => {
  const picks = rank(LIBRARY, { currentId: 'linkin-a', pairs: [['linkin-a', 'queen']] });
  assert.deepEqual(picks[0] && [picks[0].song.id, picks[0].reason], ['linkin-b', { kind: 'artist', artist: 'Linkin Park' }]);
  assert.ok(picks.some(pick => pick.song.id === 'queen'), picks.map(pick => pick.song.id).join());
});

test('after slot A, no two picks share a universe (or a Pop artist) while others are eligible, and the last pick leaves the category', () => {
  const picks = rank(LIBRARY, { currentId: 'zelda-a' });
  assert.equal(picks.length, 3);
  assert.deepEqual(picks.map(pick => pick.song.universe).filter(universe => universe === 'Zelda'), ['Zelda'], 'only slot A stays in the franchise');
  assert.notEqual(picks[2]!.song.categories[0], 'Games', 'slot A came from the franchise, so slot C changes category');
  const pops = rank(LIBRARY, { currentId: 'queen' });
  assert.equal(new Set(pops.map(pick => pick.song.artist ?? pick.song.universe)).size, pops.length);
});

test('in season one Christmas song joins the picks, not three, unless the current song is a Christmas song', () => {
  const carol = (id: string, artist: string): Song => ({ ...pop(id, artist), collections: ['christmas'] });
  const songs = [pop('current', 'Darude'), carol('carol-a', 'A'), carol('carol-b', 'B'), carol('carol-c', 'C'), pop('plain-a', 'D'), pop('plain-b', 'E')];
  const today = new Date(2026, 11, 1);
  const christmas = (currentId: string) => rank(songs, { currentId, today }).filter(pick => pick.song.collections?.includes('christmas')).length;
  assert.equal(christmas('current'), 1);
  assert.equal(christmas('carol-a'), 2, 'more of a Christmas song is more Christmas');
});

test('the difficulty target follows practice: completed songs push it up, struggles pull it down', () => {
  const ladder = [pop('easy', 'E', 2), pop('mid', 'M', 4), pop('hard', 'H', 6), pop('anchor', 'A', 4), pop('struggled', 'S', 4), pop('done', 'D', 4)];
  const top = (visit: SuggestionContext['visit']) => rank(ladder, { currentId: 'anchor', visit }, 1)[0]?.song.id;
  assert.equal(rank(ladder, { currentId: 'anchor', visit: [{ id: 'anchor', outcome: 'opened' }] }, 1)[0]?.song.difficulty.score, 4, 'without practice the current difficulty is the target');
  assert.equal(top([{ id: 'anchor', outcome: 'completed' }, { id: 'done', outcome: 'completed' }, { id: 'struggled', outcome: 'completed' }, { id: 'x', outcome: 'completed' }]), 'hard');
  assert.equal(top([{ id: 'anchor', outcome: 'practiced' }, { id: 'struggled', outcome: 'practiced' }]), 'easy');
  const step = rank(ladder, { currentId: 'anchor', visit: [{ id: 'anchor', outcome: 'completed' }, { id: 'done', outcome: 'completed' }, { id: 'struggled', outcome: 'completed' }, { id: 'x', outcome: 'completed' }] }, 1)[0];
  assert.deepEqual(step?.reason, { kind: 'harder' });
});

test('a universe the player only opened and left earlier in the visit is pushed down, unless it is the current one', () => {
  const songs = [song('current', 'Mario'), song('left', 'Sonic'), song('sonic-x', 'Sonic'), song('naruto-x', 'Naruto')];
  const seen = (visit: SuggestionContext['visit']) => ids(rank(songs, { currentId: 'current', visit }, 2));
  assert.deepEqual(seen([{ id: 'current', outcome: 'opened' }, { id: 'left', outcome: 'completed' }]), ['sonic-x', 'naruto-x']);
  assert.deepEqual(seen([{ id: 'current', outcome: 'opened' }, { id: 'left', outcome: 'opened' }]), ['naruto-x', 'sonic-x']);
  const mario = [song('current', 'Mario'), song('paired', 'Sonic'), song('mario-x', 'Mario'), song('earlier', 'Mario')];
  const pairs = [['current', 'paired']] as const;
  assert.equal(rank(mario, { currentId: 'current', pairs, visit: [{ id: 'current', outcome: 'opened' }, { id: 'earlier', outcome: 'opened' }] }, 1)[0]?.song.id, 'mario-x',
    'leaving an earlier song of the current universe does not hold that universe back');
});

test('Christmas songs are boosted from November 15 to January 6 inclusive and held back otherwise', () => {
  const songs = [pop('current', 'Someone'), pop('carol', 'Traditional'), pop('plain', 'Other')].map(item => item.id === 'carol' ? { ...item, collections: ['christmas'] } : item);
  const top = (today: Date) => rank(songs, { currentId: 'current', today }, 1)[0];
  for (const day of [new Date(2026, 10, 15), new Date(2027, 0, 6)]) {
    assert.equal(top(day)?.song.id, 'carol', day.toDateString());
    assert.deepEqual(top(day)?.reason, { kind: 'christmas' });
  }
  for (const day of [new Date(2026, 10, 14), new Date(2027, 0, 7)]) assert.equal(top(day)?.song.id, 'plain', day.toDateString());
});

test('unseen songs and saved unfinished ones rise; songs completed in an earlier visit sink', () => {
  const songs = [pop('current', 'C'), pop('done', 'D'), pop('opened', 'O'), pop('kept', 'K'), pop('fresh', 'F')];
  const history = { done: { completed: true, openedAt: 1 }, opened: { completed: false, openedAt: 1 }, kept: { completed: false, openedAt: 1 } };
  const ranked = ids(rank(songs, { currentId: 'current', history, saved: new Set(['kept']) }, 4));
  assert.deepEqual([ranked.slice(0, 2).sort(), ranked.slice(2)], [['fresh', 'kept'], ['opened', 'done']]);
});

test('the same category links songs, but a shared "Traditional" credit is no artist relation', () => {
  const classic = (id: string, artist: string): Song => song(id, 'Classics', { categories: ['Classics'], artist });
  const songs = [classic('current', 'Traditional'), song('anime', 'Naruto', { categories: ['Anime'] }), classic('mozart', 'Mozart'), classic('trad-folk', 'Traditional')];
  const [first] = rank(songs, { currentId: 'current' });
  assert.deepEqual([first?.song.id, first?.reason], ['mozart', { kind: 'category', category: 'Classics' }]);
});

test('without a popularity ranking there are still three picks, and a ranking lifts its songs on a cold start', () => {
  assert.equal(rank(LIBRARY, { currentId: 'naruto-a' }).length, 3);
  const flat = [pop('current', 'C'), pop('a', 'A'), pop('b', 'B')];
  assert.equal(rank(flat, { currentId: 'current', popular: [{ id: 'b', plays: 90 }] }, 1)[0]?.song.id, 'b');
  assert.deepEqual(rank(flat, { currentId: 'current', popular: [{ id: 'b', plays: 90 }] }, 1)[0]?.reason, { kind: 'popular' });
});

test('the same visit seed gives the same list; another seed may break ties differently', () => {
  const twins = [pop('current', 'C'), ...Array.from({ length: 12 }, (_, index) => pop(`twin-${index}`, `Artist ${index}`))];
  const list = (seed?: number) => ids(rank(twins, { currentId: 'current', seed }));
  assert.deepEqual(list(7), list(7));
  assert.ok([1, 2, 3, 4, 5, 6].some(seed => list(seed).join() !== list(7).join()), 'the seed is used');
  assert.deepEqual(list(), list(), 'without a seed the list is deterministic');
});

test('every curated pair names two different songs of the catalogue', () => {
  const known = new Set(createSongbookEntries([...CATALOGUE_INDEX, ...INLINE_DEMOS]).map(entry => entry.id));
  assert.ok(CURATED_PAIRS.length >= 30);
  for (const [a, b] of CURATED_PAIRS) {
    assert.ok(known.has(a) && known.has(b) && a !== b, `${a} with ${b}`);
  }
});

test('the visit keeps its arm, seed and outcomes in session storage, and lives on in memory when storage is blocked', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  const first = createVisit(storage, () => 1_000, () => 0.19);
  assert.equal(first.arm, 'control', 'one visit in five is a control visit');
  assert.equal(createVisit({ getItem: () => null, setItem: () => {} }, () => 1_000, () => 0.2).arm, 'ranked');
  first.record('a', 'listened');
  first.record('a', 'played');
  const again = createVisit(storage, () => 9_000, () => 0.9);
  assert.equal(again.arm, 'control', 'a reload keeps the visit');
  assert.equal(again.seed, first.seed);
  const progress = { a: { completed: false, bestCombo: 0, openedAt: 2_000 }, b: { completed: false, bestCombo: 0, openedAt: 3_000 }, old: { completed: true, bestCombo: 0, openedAt: 500 } };
  assert.deepEqual(again.songs(progress), [{ id: 'b', outcome: 'opened' }, { id: 'a', outcome: 'listened' }], 'outcomes only rise; songs opened before the visit are not part of it');
  assert.ok(values.has(VISIT_STORAGE));

  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  const memory = createVisit(blocked, () => 1_000, () => 0.5);
  memory.record('a', 'completed');
  assert.equal(memory.arm, 'ranked');
  assert.deepEqual(memory.songs(progress), [{ id: 'b', outcome: 'opened' }, { id: 'a', outcome: 'completed' }]);
  assert.equal(createVisit(undefined, () => 1_000, () => 0.1).arm, 'control');
});

test('a suggestion card names the universe of a title several songs share, unless its reason already does', () => {
  const entries = createSongbookEntries([...CATALOGUE_INDEX, ...INLINE_DEMOS]);
  const mainTheme = entries.find(entry => entry.id === 'catalogue-chrono-trigger-main-theme')!;
  const unique = entries.find(entry => entry.id === 'catalogue-megalovania')!;
  assert.deepEqual(suggestionLink({ song: mainTheme, reason: { kind: 'popular' } }, entries), { id: mainTheme.id, title: 'Main Theme', meta: 'Popular now · Chrono Trigger' });
  assert.equal(suggestionLink({ song: mainTheme, reason: { kind: 'franchise', universe: 'Chrono Trigger' } }, entries).meta, 'More Chrono Trigger');
  assert.equal(suggestionLink({ song: unique, reason: { kind: 'popular' } }, entries).meta, 'Popular now');
});
