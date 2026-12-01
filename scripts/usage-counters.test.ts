import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import {
  beaconBodies, createUsageLog, MAX_BATCH_FOLLOWS, MAX_BATCH_SHOWN, type FollowedSuggestion, type PageHandoff, type UsageReport,
} from '../src/core/usage-counters';
import { DAY_MS, type ViewReport } from '../src/core/view-time';
import { resetSongIds, type Database, type Statement } from '../src/server/popularity';
import { USAGE_RETENTION_DAYS } from '../src/server/usage-counters';
import { handlePost } from '../src/server/view-time';

const DAY = 20_000;
const START = DAY * DAY_MS + 1_000;

function log(start = START) {
  let clock = start;
  const usage = createUsageLog({ now: () => clock, arm: () => 'ranked' });
  return { usage, advance: (ms: number) => { clock += ms; } };
}

const PICK: FollowedSuggestion = { day: DAY, arm: 'ranked', from: 'megalovania', to: 'take-on-me', surface: 'up-next', slot: 2, reason: 'pair' };
const follow = (overrides: Partial<UsageReport['follows'][number]> = {}) => ({ ...PICK, clicked: 0, played: 0, listened: 0, practiced: 0, completed: 0, ...overrides });
const handoff = (overrides: Partial<PageHandoff> = {}): PageHandoff => ({ to: 'song:take-on-me', from: 'megalovania', via: 'suggestion', at: START, suggestion: PICK, ...overrides });

test('a suggestion surface counts once per page, once seen, with the slots it shows when the page first reports it', () => {
  const { usage } = log();
  usage.showing('up-next', ['franchise', 'pair', 'popular']);
  assert.deepEqual(usage.take().shown, [], 'a strip never on screen is no impression');
  usage.seen('up-next');
  usage.showing('up-next', ['franchise', 'popular', 'pair']);
  assert.deepEqual(usage.take().shown, [{ day: DAY, arm: 'ranked', surface: 'up-next', reasons: ['franchise', 'popular', 'pair'], shown: 1 }],
    'the shared ranking may re-rank the strip before the page reports: the strip as it then stands counts');
  usage.showing('up-next', ['artist', 'popular', 'pair']);
  usage.seen('up-next');
  assert.deepEqual(usage.take().shown, [], 'the page counted its strip already');
  usage.showing('next-tier', ['tier']);
  usage.clicked({ ...PICK, surface: 'next-tier', slot: 1, reason: 'tier' });
  assert.deepEqual(usage.take().shown.map(row => row.surface), ['next-tier'], 'a clicked suggestion was seen');
});

test('a click adds to its suggestion; clicks of one suggestion share one row', () => {
  const { usage } = log();
  usage.showing('up-next', ['franchise', 'pair', 'popular']);
  usage.clicked(PICK);
  usage.clicked(PICK);
  assert.deepEqual(usage.take().follows, [follow({ clicked: 2 })]);
  assert.deepEqual(usage.take().follows, [], 'what was taken is not sent again');
});

test('a page opened by a suggestion adds the outcomes it reaches to that suggestion, each once, at least that far', () => {
  const { usage } = log();
  usage.arrived(handoff(), 'take-on-me');
  usage.reached('take-on-me', 'played');
  assert.deepEqual(usage.take().follows, [follow({ played: 1 })]);
  usage.reached('take-on-me', 'practiced');
  usage.reached('take-on-me', 'listened');
  usage.reached('take-on-me', 'practiced');
  usage.reached('megalovania', 'completed');
  assert.deepEqual(usage.take().follows, [follow({ listened: 1, practiced: 1 })],
    'practicing reaches past listening (opened < played < listened < practiced < completed); a lower outcome and another song add nothing');
  const plain = log();
  plain.usage.arrived(handoff({ via: 'songbook', suggestion: undefined }), 'take-on-me');
  plain.usage.reached('take-on-me', 'completed');
  assert.deepEqual(plain.usage.take().follows, [], 'a page not opened by a suggestion adds to none');
});

test('a page opened from another song page counts one move, by how it was chosen', () => {
  const { usage } = log();
  usage.arrived(handoff({ via: 'songbook', suggestion: undefined }), 'take-on-me');
  assert.deepEqual(usage.take().moves, [{ day: DAY, from: 'megalovania', to: 'take-on-me', via: 'songbook', moves: 1 }]);
  for (const [from, to] of [[null, 'take-on-me'], ['megalovania', null]] as const) {
    const other = log();
    other.usage.arrived(handoff({ from }), to);
    assert.deepEqual(other.usage.take().moves, [], 'only song to song moves count');
  }
});

test('counters older than yesterday are dropped rather than sent, since the server accepts today and yesterday only', () => {
  const { usage, advance } = log();
  usage.arrived(handoff(), 'take-on-me');
  advance(2 * DAY_MS);
  usage.reached('take-on-me', 'played');
  assert.deepEqual(usage.take(), { shown: [], follows: [], moves: [], visits: [] });
});

const view = (index: number): ViewReport => ({ view: `11111111-2222-4333-8444-${String(index).padStart(12, '0')}`, day: DAY, kind: 'song', device: 'mobile', entry: 'load', seconds: 4 });
const empty: UsageReport = { shown: [], follows: [], moves: [], visits: [] };

test('a page sends one request with all its counters, split only past the batch caps', () => {
  assert.deepEqual(beaconBodies([], empty), [], 'nothing to send is no request');
  assert.deepEqual(beaconBodies([view(1)], { ...empty, follows: [follow({ clicked: 1 })] }), [{ views: [view(1)], follows: [follow({ clicked: 1 })] }]);
  const shown = Array.from({ length: MAX_BATCH_SHOWN + 1 }, () => ({ day: DAY, arm: 'ranked' as const, surface: 'up-next' as const, reasons: ['pair' as const], shown: 1 }));
  const bodies = beaconBodies([], { ...empty, shown, follows: [follow({ clicked: 1 })] });
  assert.deepEqual(bodies.map(body => [body.views.length, body.shown?.length, body.follows?.length]), [[0, MAX_BATCH_SHOWN, 1], [0, 1, undefined]]);
  assert.ok(MAX_BATCH_FOLLOWS >= 2);
});

const migration = (file: string) => readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8');
const SCHEMA = ['0004_view_time.sql', '0005_view_time_day_key.sql', '0006_view_arm.sql', '0007_view_depth.sql', '0008_usage_counters.sql'].map(migration);
const COUNTER_TABLES = ['suggestion_shown', 'suggestion_follows', 'song_moves', 'visit_summary'];

/** D1 over node:sqlite with its batch call, so the SQL itself is under test; `batches` counts the D1 calls. */
function database() {
  const sql = new DatabaseSync(':memory:');
  for (const step of SCHEMA) sql.exec(step);
  let batches = 0;
  const db: Database & { batch(statements: Statement[]): Promise<unknown> } = {
    prepare(text) {
      const statement = (values: unknown[]): Statement => ({
        bind: (...next: unknown[]) => statement(next),
        run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values as never[]).changes) } }),
        all: async <T>() => ({ results: sql.prepare(text).all(...values as never[]) as T[] }),
      });
      return statement([]);
    },
    async batch(statements) {
      batches++;
      sql.exec('BEGIN');
      try { for (const statement of statements) await statement.run(); sql.exec('COMMIT'); } catch (error) { sql.exec('ROLLBACK'); throw error; }
      return [];
    },
  };
  return { db, sql, batches: () => batches };
}

const all = (sql: DatabaseSync, table: string) => (sql.prepare(`SELECT * FROM ${table} ORDER BY 1, 2, 3, 4`).all() as Record<string, unknown>[]).map(row => ({ ...row }));
const CATALOGUE = ['megalovania', 'take-on-me', 'in-the-end'];

function post(db: Database, body: unknown, now = START) {
  resetSongIds();
  const request = new Request('https://ocarinahero.app/api/view-time', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://ocarinahero.app' }, body: JSON.stringify(body),
  });
  return handlePost({ request, env: { DB: db, ASSETS: { fetch: async () => Response.json(CATALOGUE) } }, waitUntil: () => {} }, now);
}

const SHOWN = { day: DAY, arm: 'ranked', surface: 'up-next', reasons: ['franchise', 'pair', 'popular'], shown: 1 } as const;
const MOVE = { day: DAY, from: 'megalovania', to: 'take-on-me', via: 'suggestion', moves: 1 } as const;

test('counters add up across requests, in one D1 batch per request, keeping only catalogue songs', async () => {
  const { db, sql, batches } = database();
  assert.equal((await post(db, { views: [view(1)], shown: [SHOWN], follows: [follow({ clicked: 1 })], moves: [MOVE] })).status, 204);
  assert.equal(batches(), 1, 'the views and every counter of a request are one D1 call');
  assert.equal((await post(db, { views: [], shown: [SHOWN], follows: [follow({ played: 1, listened: 1 }), follow({ to: 'removed-song', clicked: 1 })], moves: [MOVE, { ...MOVE, from: 'removed-song' }] })).status, 204,
    'a page with counters and no view time to report still sends them; songs a newer catalogue dropped are skipped, not refused');
  assert.deepEqual(all(sql, 'suggestion_shown'), [{ day: DAY, arm: 'ranked', surface: 'up-next', reasons: '["franchise","pair","popular"]', shown: 2 }]);
  assert.deepEqual(all(sql, 'suggestion_follows'), [{ day: DAY, arm: 'ranked', from_song: 'megalovania', to_song: 'take-on-me', surface: 'up-next', slot: 2, reason: 'pair', clicked: 1, played: 1, listened: 1, practiced: 0, completed: 0 }]);
  assert.deepEqual(all(sql, 'song_moves'), [{ day: DAY, from_song: 'megalovania', to_song: 'take-on-me', via: 'suggestion', moves: 2 }]);
});

test('a batch with any invalid counter writes nothing, its views included', async () => {
  const { db, sql } = database();
  const invalid: [string, unknown][] = [
    ['no views and no counters', { views: [] }],
    ['unknown surface', { views: [view(1)], shown: [{ ...SHOWN, surface: 'sidebar' }] }],
    ['unknown reason', { views: [view(1)], shown: [{ ...SHOWN, reasons: ['vibes'] }] }],
    ['no slots', { views: [view(1)], shown: [{ ...SHOWN, reasons: [] }] }],
    ['a slot past the strip', { views: [view(1)], follows: [follow({ slot: 0, clicked: 1 })] }],
    ['a follow that adds nothing', { views: [view(1)], follows: [follow()] }],
    ['a negative count', { views: [view(1)], follows: [follow({ clicked: -1, played: 2 })] }],
    ['an old day', { views: [view(1)], moves: [{ ...MOVE, day: DAY - 2 }] }],
    ['unknown via', { views: [view(1)], moves: [{ ...MOVE, via: 'teleport' }] }],
    ['no arm', { views: [view(1)], shown: [{ ...SHOWN, arm: undefined }] }],
    ['too many', { views: [view(1)], shown: Array.from({ length: MAX_BATCH_SHOWN + 1 }, () => SHOWN) }],
  ];
  for (const [why, body] of invalid) assert.equal((await post(db, body)).status, 400, why);
  for (const table of ['view_time', ...COUNTER_TABLES]) assert.deepEqual(all(sql, table), [], table);
});

test(`counter rows are kept ${USAGE_RETENTION_DAYS} days and pruned by their key as new ones arrive; the tables keep no secondary index`, async () => {
  const { db, sql } = database();
  await post(db, { views: [], moves: [MOVE] });
  const lastDayKept = START + (USAGE_RETENTION_DAYS - 1) * DAY_MS;
  await post(db, { views: [], moves: [{ ...MOVE, day: DAY + USAGE_RETENTION_DAYS - 1 }] }, lastDayKept);
  assert.deepEqual(all(sql, 'song_moves').map(row => row.day), [DAY, DAY + USAGE_RETENTION_DAYS - 1]);
  await post(db, { views: [], moves: [{ ...MOVE, day: DAY + USAGE_RETENTION_DAYS }] }, lastDayKept + DAY_MS);
  assert.deepEqual(all(sql, 'song_moves').map(row => row.day), [DAY + USAGE_RETENTION_DAYS - 1, DAY + USAGE_RETENTION_DAYS]);
  const placeholders = COUNTER_TABLES.map(() => '?').join(', ');
  assert.deepEqual(sql.prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN (${placeholders})`).all(...COUNTER_TABLES), []);
});
