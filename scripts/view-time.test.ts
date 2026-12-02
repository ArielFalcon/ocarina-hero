import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { arrivalEntry, createViewTimer, handoffFor, songOfView, DAY_MS, HANDOFF_MAX_AGE_MS, MAX_VIEW_DEPTH, MAX_VIEW_SECONDS, measuredView, widthBand, type ViewArm, type ViewEntry, type ViewReport } from '../src/core/view-time';
import { handlePost, MAX_BATCH_VIEWS, VIEW_RETENTION_DAYS } from '../src/server/view-time';
import { resetSongIds, type Database, type PopularityEnv } from '../src/server/popularity';
import { handOff, PAGE_HANDOFF_STORAGE, takeHandoff } from '../src/ui/session-history';

const DAY = 20_000;
const START = DAY * DAY_MS + 1_000;

function timer(start = START, arm?: ViewArm, arrival?: (key: string) => ViewEntry) {
  let clock = start;
  let ids = 0;
  const views = createViewTimer({ now: () => clock, device: () => 'mobile', id: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`, arm: () => arm, arrival });
  return { views, advance: (ms: number) => { clock += ms; } };
}

const seconds = (reports: ViewReport[]) => reports.map(report => [report.kind, report.entry, report.seconds]);

test('only visible time counts, and a view is reported again only once it has grown', () => {
  const { views, advance } = timer();
  views.enter('song', 'song:megalovania', true);
  advance(45_000);
  views.setVisible(false);
  assert.deepEqual(seconds(views.take()), [['song', 'load', 45]]);
  advance(600_000);
  assert.deepEqual(views.take(), [], 'hidden time adds nothing, so there is nothing new to report');
  views.setVisible(true);
  advance(30_500);
  const [report] = views.take();
  assert.equal(report.seconds, 75, 'the report carries the whole visible time so far, not the increment');
  assert.equal(report.day, DAY);
});

test('entering another view closes the previous one; later views count as in-app navigations', () => {
  const { views, advance } = timer();
  assert.equal(views.enter('songbook', 'catalog', true), true, 'a view began');
  advance(12_000);
  assert.equal(views.enter('songbook', 'catalog', true), false, 'the same view continues');
  advance(3_000);
  views.enter('song', 'song:sarias-song', true);
  advance(90_000);
  views.enter('song', 'song:song-of-storms', true);
  advance(5_000);
  const reports = views.take();
  assert.deepEqual(seconds(reports), [['songbook', 'load', 15], ['song', 'spa', 90], ['song', 'spa', 5]],
    'a repeated entry of the same view continues it; each song is its own view');
  assert.equal(new Set(reports.map(report => report.view)).size, 3, 'each view has its own id');
  assert.equal(views.closedCount(), 0, 'taken views are released, so the batch threshold counts only new ones');
  advance(10_000);
  assert.deepEqual(seconds(views.take()), [['song', 'spa', 15]], 'closed views leave once; the open one keeps reporting');
});

test('the page\'s first view takes the entry its arrival names; every later view is an in-page navigation', () => {
  const arrivals: string[] = [];
  const { views, advance } = timer(START, 'ranked', key => { arrivals.push(key); return key === 'song:take-on-me' ? 'suggestion' : 'internal'; });
  views.enter('song', 'song:take-on-me', true, 'take-on-me');
  advance(5_000);
  views.enter('songbook', 'catalog', true);
  advance(5_000);
  views.enter('song', 'song:take-on-me', true, 'take-on-me');
  advance(5_000);
  const reports = views.take();
  assert.deepEqual(reports.map(report => report.entry), ['suggestion', 'spa', 'spa']);
  assert.deepEqual(arrivals, ['song:take-on-me'], 'the arrival is asked once, for the first view');
  assert.ok(reports.every(report => report.arm === 'ranked'));
  const other = timer(START, undefined, () => 'internal');
  other.views.enter('songbook', 'catalog', true);
  other.advance(2_000);
  const [first] = other.views.take();
  assert.equal(first!.entry, 'internal');
  assert.ok(!('arm' in first!), 'a visit without an arm reports none');
});

test('a song view names its song; other views name none', () => {
  const { views, advance } = timer();
  views.enter('song', 'song:megalovania', true, 'megalovania');
  advance(2_000);
  views.enter('songbook', 'catalog', true);
  advance(2_000);
  assert.deepEqual(views.take().map(report => [report.kind, report.song]), [['song', 'megalovania'], ['songbook', undefined]]);
});

const HANDOFF = { to: 'song:take-on-me', from: 'megalovania', via: 'suggestion', at: START } as const;

test('a page reached from inside the site is internal, or a suggestion when the click that left the previous page says so', () => {
  const at = (overrides: Partial<Parameters<typeof arrivalEntry>[1]> = {}) => arrivalEntry('song:take-on-me', { arrival: 'navigate', handoff: null, referrerInternal: true, now: START + 2_000, ...overrides });
  assert.equal(at({ referrerInternal: false }), 'load', 'an external landing');
  assert.equal(at({ handoff: HANDOFF }), 'suggestion');
  assert.equal(at({ handoff: { ...HANDOFF, via: 'songbook' } }), 'internal');
  assert.equal(at({ handoff: { ...HANDOFF, to: 'song:in-the-end' } }), 'internal', 'a handoff names one destination only: another page is a plain internal move');
  assert.equal(at({ handoff: { ...HANDOFF, at: START - HANDOFF_MAX_AGE_MS } }), 'internal', 'a stale handoff names nothing; the referrer still makes it internal');
  assert.equal(at(), 'internal', 'a same-origin referrer counts without a handoff (pages without the app, blocked storage)');
  for (const arrival of ['reload', 'back_forward'] as const) assert.equal(at({ arrival, referrerInternal: true }), 'load', `${arrival} keeps its referrer but is no move`);
});

test('a handoff left by a click whose navigation never happened does not tag a later direct visit of the same page', () => {
  const facts = { arrival: 'navigate', handoff: HANDOFF, now: START + 2_000 } as const;
  assert.equal(arrivalEntry('song:take-on-me', { ...facts, referrerInternal: false }), 'load', 'typed or bookmarked: no referrer, so the stale handoff is no arrival');
  assert.equal(handoffFor('song:take-on-me', { ...facts, referrerInternal: false }), null, 'and no outcome or move is credited to it');
  assert.equal(handoffFor('song:take-on-me', { ...facts, referrerInternal: true }), HANDOFF);
  assert.equal(handoffFor('song:take-on-me', { ...facts, arrival: 'reload', referrerInternal: true }), null, 'a reload is no arrival from the click');
});

test('the click that leaves a page is handed to the next page of the tab once, and lost when storage is blocked', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  handOff(HANDOFF, storage);
  assert.deepEqual(takeHandoff(storage), HANDOFF);
  assert.equal(takeHandoff(storage), null, 'a later page of the tab is not tagged again');
  values.set(PAGE_HANDOFF_STORAGE, JSON.stringify({ ...HANDOFF, via: 'teleport' }));
  assert.equal(takeHandoff(storage), null, 'an unknown handoff is dropped');
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  handOff(HANDOFF, blocked);
  assert.equal(takeHandoff(blocked), null);
});

test('a view reports the deepest scroll it reached, rounded and capped; scrolling deeper alone is news to report', () => {
  const { views, advance } = timer();
  views.scrolled(500);
  views.enter('songbook', 'catalog', true);
  views.scrolled(1834.6);
  views.scrolled(300);
  advance(4_000);
  assert.deepEqual(views.take().map(report => report.depth), [1835], 'the deepest point counts, not the last one; scroll before the view is not its own');
  views.scrolled(2400);
  assert.deepEqual(views.take().map(report => [report.seconds, report.depth]), [[4, 2400]], 'a deeper scroll is reported even within the same second');
  views.scrolled(2000);
  assert.deepEqual(views.take(), [], 'scrolling back up adds nothing');
  views.enter('song', 'song:megalovania', true);
  views.scrolled(100);
  advance(2_000);
  assert.deepEqual(views.take().map(report => [report.kind, report.depth]), [['song', 100]], 'a new view starts from the top; the closed one had nothing new to report');
  views.scrolled(MAX_VIEW_DEPTH * 3);
  assert.deepEqual(views.take().map(report => report.depth), [MAX_VIEW_DEPTH], 'and stops at the cap');
});

test('a view entered while the page is hidden starts counting when it becomes visible, and stops at the cap', () => {
  const { views, advance } = timer();
  views.enter('popular', 'popular', false);
  advance(20_000);
  assert.deepEqual(views.take(), [], 'under one visible second there is nothing to report');
  views.setVisible(true);
  advance((MAX_VIEW_SECONDS + 60) * 1000);
  assert.equal(views.take()[0].seconds, MAX_VIEW_SECONDS);
});

test('a lesson is measured as its song, and free play, the workshop and settings as other views', () => {
  assert.deepEqual(measuredView('lesson', 'megalovania'), { kind: 'song', key: 'song:megalovania' });
  assert.equal(songOfView(measuredView('lesson', 'megalovania').key), 'megalovania');
  assert.equal(songOfView(measuredView('lesson', null).key), null);
  assert.deepEqual(measuredView('lesson', null), { kind: 'other', key: 'free' });
  assert.deepEqual(measuredView('catalog', 'megalovania'), { kind: 'songbook', key: 'catalog' }, 'a song kept selected behind the Songbook does not count');
  assert.deepEqual(measuredView('popular', null), { kind: 'popular', key: 'popular' });
  assert.notDeepEqual(measuredView('workshop', null).key, measuredView('settings', null).key);
  assert.equal(measuredView('workshop', null).kind, 'other');
});

const migration = (file: string) => readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8');
const CREATED = migration('0004_view_time.sql');
const DAY_KEYED = migration('0005_view_time_day_key.sql');
const WITH_ARM = migration('0006_view_arm.sql');
const WITH_DEPTH = migration('0007_view_depth.sql');
const USAGE = migration('0008_usage_counters.sql');
const WIDTH = migration('0010_view_width_band.sql');

/** Storage as production has it; `schema` picks an earlier one, which deploys may still meet. */
function database(schema = [CREATED, DAY_KEYED, WITH_ARM, WITH_DEPTH, USAGE, WIDTH]) {
  const sql = new DatabaseSync(':memory:');
  for (const step of schema) sql.exec(step);
  const db: Database = {
    prepare(text) {
      const statement = (values: unknown[]) => ({
        bind: (...next: unknown[]) => statement(next),
        run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values as never[]).changes) } }),
        all: async <T>() => ({ results: sql.prepare(text).all(...values as never[]) as T[] }),
      });
      return statement([]);
    },
  };
  return { db, sql };
}

test('a campaign conversion arriving first survives a delayed landing, duplicate delivery and invalid data', async () => {
  const { db, sql } = database([migration('0009_campaign_landings.sql')]);
  const campaign = { day: DAY, id: '11111111-2222-4333-8444-555555555555', source: 'youtube', campaign: 'ten-songs', landing: '/songs/anime/', played: true };
  for (const played of [true, false, true]) assert.equal((await post(db, { campaign: { ...campaign, played } })).status, 204);
  for (const bad of [{ source: 'other' }, { day: DAY - 2 }, { landing: '/?email=private' }, { played: 1 }]) {
    assert.equal((await post(db, { campaign: { ...campaign, ...bad } })).status, 400);
  }
  assert.deepEqual({ ...sql.prepare('SELECT COUNT(*) AS visits, SUM(played) AS conversions FROM campaign_landings').get() }, { visits: 1, conversions: 1 });
  sql.close();
});

const rows = (sql: DatabaseSync, columns = 'view, day, kind, device, entry, seconds') => (sql.prepare(`SELECT ${columns} FROM view_time ORDER BY view`).all() as Record<string, unknown>[]).map(row => ({ ...row }));

/** The catalogue the build publishes, as `/song-ids.json`. */
const CATALOGUE = ['megalovania', 'take-on-me', 'in-the-end'];
const assets = { fetch: async () => Response.json(CATALOGUE) };

function post(db: Database | undefined, body: unknown, now = START, origin: string | null = 'https://ocarinahero.app', env: Omit<PopularityEnv, 'DB'> = { ASSETS: assets }) {
  resetSongIds();
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (origin) headers.set('Origin', origin);
  const request = new Request('https://ocarinahero.app/api/view-time', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return handlePost({ request, env: { DB: db, ...env }, waitUntil: () => {} }, now);
}

const report = (overrides: Partial<ViewReport> = {}): ViewReport => ({
  view: '11111111-2222-4333-8444-555555555555', day: DAY, kind: 'song', device: 'mobile', entry: 'load', seconds: 40, ...overrides,
});

for (const [label, schema] of [['day-keyed table', undefined], ['table before the day key, while a deploy waits for the migration', [CREATED, WITH_ARM, WITH_DEPTH, USAGE, WIDTH]]] as const) test(`a view is stored once with its longest reported time, whatever order the reports arrive in (${label})`, async () => {
  const { db, sql } = database(schema);
  assert.equal((await post(db, { views: [report({ seconds: 40 })] })).status, 204);
  assert.equal((await post(db, { views: [report({ seconds: 130 })] })).status, 204);
  assert.equal((await post(db, { views: [report({ seconds: 70, kind: 'other' })] })).status, 204);
  assert.deepEqual(rows(sql), [{ view: report().view, day: DAY, kind: 'song', device: 'mobile', entry: 'load', seconds: 130 }],
    'a late, shorter report neither shrinks the time nor rewrites what the view was');
});

test('a report from a tab older than the song measure is stored exactly as before, without the catalogue', async () => {
  const { db, sql } = database();
  assert.equal((await post(db, { views: [report({ arm: 'ranked', depth: 300 })] }, START, 'https://ocarinahero.app', {})).status, 204);
  assert.deepEqual(rows(sql, 'view, day, kind, device, entry, seconds, arm, depth, song'), [
    { view: report().view, day: DAY, kind: 'song', device: 'mobile', entry: 'load', seconds: 40, arm: 'ranked', depth: 300, song: null },
  ]);
});

test('a song view stores its catalogue song and an internal entry; a song the catalogue lost is stored as none', async () => {
  const { db, sql } = database();
  const lost = report({ view: 'aaaaaaaa-2222-4333-8444-555555555555', song: 'removed-song' });
  assert.equal((await post(db, { views: [report({ song: 'take-on-me', entry: 'internal' }), lost] })).status, 204);
  assert.equal((await post(db, { views: [report({ song: 'megalovania', seconds: 90 })] })).status, 204);
  assert.deepEqual(rows(sql, 'view, entry, song, seconds'), [
    { view: report().view, entry: 'internal', song: 'take-on-me', seconds: 90 },
    { view: lost.view, entry: 'load', song: null, seconds: 40 },
  ], 'a known view keeps the song it was first stored with');
  for (const invalid of [report({ kind: 'songbook', song: 'take-on-me' }), report({ song: 42 as never })]) assert.equal((await post(db, { views: [invalid] })).status, 400);
  assert.equal((await post(db, { views: [report({ song: 'take-on-me' })] }, START, 'https://ocarinahero.app', {})).status, 503, 'a named song needs the catalogue');
});

test('the arm and the suggestion entry are stored; a report without an arm, from an older tab, still is', async () => {
  const { db, sql } = database();
  const older = report({ view: 'aaaaaaaa-2222-4333-8444-555555555555' });
  assert.equal((await post(db, { views: [older, report({ entry: 'suggestion', arm: 'ranked' })] })).status, 204);
  assert.equal((await post(db, { views: [report({ entry: 'suggestion', arm: 'control', seconds: 90 })] })).status, 204);
  assert.deepEqual(rows(sql, 'view, entry, arm, seconds'), [
    { view: report().view, entry: 'suggestion', arm: 'ranked', seconds: 90 },
    { view: older.view, entry: 'load', arm: null, seconds: 40 },
  ], 'the arm a view was first stored with is kept, like the rest of what it was');
  assert.equal((await post(db, { views: [report({ arm: 'treatment' as never })] })).status, 400);
});

test('the scroll depth is stored as the deepest one reported; a report without one, from an older tab, still is', async () => {
  const { db, sql } = database();
  const older = report({ view: 'aaaaaaaa-2222-4333-8444-555555555555' });
  assert.equal((await post(db, { views: [older, report({ depth: 1200 })] })).status, 204);
  assert.equal((await post(db, { views: [report({ seconds: 90, depth: 800 })] })).status, 204);
  assert.equal((await post(db, { views: [older] })).status, 204);
  assert.deepEqual(rows(sql, 'view, seconds, depth'), [
    { view: report().view, seconds: 90, depth: 1200 },
    { view: older.view, seconds: 40, depth: null },
  ], 'a later, shallower report keeps the deepest point');
  for (const depth of [-1, 2.5, MAX_VIEW_DEPTH + 1, '300']) assert.equal((await post(db, { views: [report({ depth: depth as never })] })).status, 400, String(depth));
});

test('a batch with any invalid view, a foreign origin or too many views writes nothing', async () => {
  const { db, sql } = database();
  const valid = report();
  const invalid: [string, unknown][] = [
    ['unknown kind', { views: [valid, report({ view: '11111111-2222-4333-8444-000000000000', kind: 'lesson' as never })] }],
    ['not a random view id', { views: [report({ view: 'visitor-42' })] }],
    ['a day other than today or yesterday', { views: [report({ day: DAY - 2 })] }],
    ['no visible time', { views: [report({ seconds: 0 })] }],
    ['more than the cap', { views: [report({ seconds: MAX_VIEW_SECONDS + 1 })] }],
    ['fractional seconds', { views: [report({ seconds: 1.5 })] }],
    ['an empty batch', { views: [] }],
    ['too many views', { views: Array.from({ length: MAX_BATCH_VIEWS + 1 }, (_, i) => report({ view: `11111111-2222-4333-8444-${String(i).padStart(12, '0')}` })) }],
  ];
  for (const [why, body] of invalid) assert.equal((await post(db, body)).status, 400, why);
  assert.equal((await post(db, { views: [valid] }, START, 'https://elsewhere.example')).status, 403);
  assert.equal((await post(undefined, { views: [valid] })).status, 503);
  assert.deepEqual(rows(sql), []);
  assert.equal((await post(db, { views: [report({ day: DAY - 1 })] })).status, 204, 'a view begun before midnight UTC is still accepted');
});

test('views older than the retention window are dropped when new ones arrive', async () => {
  const { db, sql } = database();
  await post(db, { views: [report({ view: 'aaaaaaaa-2222-4333-8444-555555555555' })] });
  const lastDayKept = START + (VIEW_RETENTION_DAYS - 1) * DAY_MS;
  await post(db, { views: [report({ view: 'bbbbbbbb-2222-4333-8444-555555555555', day: DAY + VIEW_RETENTION_DAYS - 1 })] }, lastDayKept);
  assert.deepEqual(rows(sql).map(row => row.view), ['aaaaaaaa-2222-4333-8444-555555555555', 'bbbbbbbb-2222-4333-8444-555555555555'],
    `a view stays for ${VIEW_RETENTION_DAYS} days, today included`);
  await post(db, { views: [report({ view: 'cccccccc-2222-4333-8444-555555555555', day: DAY + VIEW_RETENTION_DAYS })] }, lastDayKept + DAY_MS);
  assert.deepEqual(rows(sql).map(row => row.view), ['bbbbbbbb-2222-4333-8444-555555555555', 'cccccccc-2222-4333-8444-555555555555']);
});

test('keying by day keeps every stored view and leaves no secondary index to write', () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(CREATED);
  sql.prepare('INSERT INTO view_time VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)').run(
    'bbbbbbbb-2222-4333-8444-555555555555', DAY, 'song', 'mobile', 'load', 40,
    'aaaaaaaa-2222-4333-8444-555555555555', DAY + 1, 'popular', 'desktop', 'spa', 7);
  const before = rows(sql);
  sql.exec(DAY_KEYED);
  assert.deepEqual(rows(sql), before);
  assert.deepEqual(sql.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'view_time' AND sql IS NOT NULL").all(), []);
});

test('width band is captured at view entry and remains fixed through resends; older clients remain unknown', async () => {
  let band: 'under-800' | '800-1099' | '1100-plus' = '800-1099';
  let clock = START;
  const views = createViewTimer({ now: () => clock, device: () => 'desktop', widthBand: () => band, id: () => report().view });
  views.enter('song', 'song:take-on-me', true);
  band = '1100-plus';
  clock += 1000;
  const first = views.take()[0];
  clock += 1000;
  const second = views.take()[0];
  assert.equal(first.widthBand, '800-1099');
  assert.equal(second.widthBand, '800-1099');
  const { db, sql } = database();
  assert.equal((await post(db, { views: [first, second] })).status, 204);
  const older = report({ view: 'aaaaaaaa-2222-4333-8444-555555555555' });
  assert.equal((await post(db, { views: [older] })).status, 204);
  assert.equal((await post(db, { views: [report({ widthBand: '800px' as never })] })).status, 400);
  assert.deepEqual(rows(sql, 'view, width_band'), [
    { view: report().view, width_band: '800-1099' },
    { view: older.view, width_band: null },
  ]);
  sql.close();
});

test('width bands follow the 800px and 1100px media queries', () => {
  assert.deepEqual([[false, false], [true, false], [true, true]].map(([wide, extra]) => widthBand(wide, extra)), ['under-800', '800-1099', '1100-plus']);
});

test('banner assignment and engagement belong only to the initial mobile song view and survive reordered reports', async () => {
  let clock = START;
  let assigned: 'fixed' | 'anchor' = 'fixed';
  const views = createViewTimer({ now: () => clock, device: () => 'mobile', id: () => report().view, bannerArm: () => assigned });
  views.enter('song', 'song:take-on-me', true, 'take-on-me');
  assigned = 'anchor';
  clock += 1000;
  const first = views.take()[0];
  views.engaged('another-song');
  assert.deepEqual(views.take(), []);
  views.engaged('take-on-me');
  const played = views.take()[0];
  assert.deepEqual([first.bannerArm, first.engaged, played.bannerArm, played.engaged], ['fixed', false, 'fixed', true]);
  views.enter('song', 'song:megalovania', true, 'megalovania');
  clock += 1000;
  assert.equal(views.take()[0].bannerArm, undefined);
  const { db, sql } = database();
  for (const item of [played, first, played]) assert.equal((await post(db, { views: [item] })).status, 204);
  assert.deepEqual(rows(sql, 'banner_arm, engaged'), [{ banner_arm: 'fixed', engaged: 1 }]);
  for (const item of [report({ bannerArm: 'anchor', device: 'desktop' }), report({ bannerArm: 'fixed', entry: 'spa' }), report({ engaged: true })]) {
    assert.equal((await post(db, { views: [item] })).status, 400);
  }
  sql.close();
});
