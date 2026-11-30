import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createViewTimer, DAY_MS, MAX_VIEW_DEPTH, MAX_VIEW_SECONDS, measuredView, type ViewArm, type ViewReport } from '../src/core/view-time';
import { handlePost, MAX_BATCH_VIEWS, VIEW_RETENTION_DAYS } from '../src/server/view-time';
import type { Database } from '../src/server/popularity';
import { followSuggestion, takeFollowedSuggestion } from '../src/ui/session-history';

const DAY = 20_000;
const START = DAY * DAY_MS + 1_000;

function timer(start = START, arm?: ViewArm) {
  let clock = start;
  let ids = 0;
  const views = createViewTimer({ now: () => clock, device: () => 'mobile', id: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`, arm: () => arm });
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
  views.enter('songbook', 'catalog', true);
  advance(12_000);
  views.enter('songbook', 'catalog', true);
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

test('a song opened from a suggestion is tagged as such, with the visit arm, and only that navigation', () => {
  const { views, advance } = timer(START, 'ranked');
  views.enter('song', 'song:megalovania', true);
  advance(5_000);
  views.suggested('song:take-on-me');
  views.enter('songbook', 'catalog', true);
  advance(5_000);
  views.enter('song', 'song:take-on-me', true);
  advance(5_000);
  views.suggested('song:in-the-end');
  views.enter('song', 'song:in-the-end', true);
  advance(5_000);
  views.enter('song', 'song:megalovania', true);
  advance(5_000);
  const reports = views.take();
  assert.deepEqual(reports.map(report => report.entry), ['load', 'spa', 'spa', 'suggestion', 'spa'],
    'a suggestion counts only for the song it named, and any other navigation drops it');
  assert.ok(reports.every(report => report.arm === 'ranked'));
  const plain = timer();
  plain.views.enter('song', 'song:megalovania', true);
  plain.advance(2_000);
  assert.ok(!('arm' in plain.views.take()[0]!), 'a visit without an arm reports none');
});

test('a suggestion followed on the previous page tags the view this page opens on, only when it is that song', () => {
  const followed = timer();
  followed.views.suggested('song:take-on-me');
  followed.views.enter('song', 'song:take-on-me', true);
  followed.advance(5_000);
  const elsewhere = timer();
  elsewhere.views.suggested('song:take-on-me');
  elsewhere.views.enter('song', 'song:in-the-end', true);
  elsewhere.advance(5_000);
  assert.deepEqual([...followed.views.take(), ...elsewhere.views.take()].map(report => report.entry), ['suggestion', 'load']);
});

test('the suggestion a click followed is handed to the next page of the tab once, and lost when storage is blocked', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  followSuggestion('song:take-on-me', storage);
  assert.equal(takeFollowedSuggestion(storage), 'song:take-on-me');
  assert.equal(takeFollowedSuggestion(storage), null, 'a later page of the tab is not tagged again');
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  followSuggestion('song:take-on-me', blocked);
  assert.equal(takeFollowedSuggestion(blocked), null);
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

/** Storage as production has it; `schema` picks an earlier one, which deploys may still meet. */
function database(schema = [CREATED, DAY_KEYED, WITH_ARM, WITH_DEPTH]) {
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

const rows = (sql: DatabaseSync, columns = 'view, day, kind, device, entry, seconds') => (sql.prepare(`SELECT ${columns} FROM view_time ORDER BY view`).all() as Record<string, unknown>[]).map(row => ({ ...row }));

function post(db: Database | undefined, body: unknown, now = START, origin: string | null = 'https://ocarinahero.app') {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (origin) headers.set('Origin', origin);
  const request = new Request('https://ocarinahero.app/api/view-time', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return handlePost({ request, env: { DB: db }, waitUntil: () => {} }, now);
}

const report = (overrides: Partial<ViewReport> = {}): ViewReport => ({
  view: '11111111-2222-4333-8444-555555555555', day: DAY, kind: 'song', device: 'mobile', entry: 'load', seconds: 40, ...overrides,
});

for (const [label, schema] of [['day-keyed table', undefined], ['table before the day key, while a deploy waits for the migration', [CREATED, WITH_ARM, WITH_DEPTH]]] as const) test(`a view is stored once with its longest reported time, whatever order the reports arrive in (${label})`, async () => {
  const { db, sql } = database(schema);
  assert.equal((await post(db, { views: [report({ seconds: 40 })] })).status, 204);
  assert.equal((await post(db, { views: [report({ seconds: 130 })] })).status, 204);
  assert.equal((await post(db, { views: [report({ seconds: 70, kind: 'other' })] })).status, 204);
  assert.deepEqual(rows(sql), [{ view: report().view, day: DAY, kind: 'song', device: 'mobile', entry: 'load', seconds: 130 }],
    'a late, shorter report neither shrinks the time nor rewrites what the view was');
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
