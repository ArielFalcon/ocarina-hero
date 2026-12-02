import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import {
  beaconBodies, createUsageLog, MAX_BATCH_FOLLOWS, MAX_BATCH_MOVES, MAX_BATCH_SHOWN, MAX_BATCH_VISITS, SUGGESTION_SURFACES, type FollowedSuggestion, type PageHandoff, type UsageReport,
} from '../src/core/usage-counters';
import { DAY_MS, type ViewReport } from '../src/core/view-time';
import { resetSongIds, type Database, type Statement } from '../src/server/popularity';
import { USAGE_RETENTION_DAYS } from '../src/server/usage-counters';
import { handlePost, MAX_BATCH_VIEWS } from '../src/server/view-time';
import { MAX_PRUNED_ROWS } from '../src/server/d1';
import { createVisit, VISIT_STORAGE } from '../src/ui/session-history';

const DAY = 20_000;
const START = DAY * DAY_MS + 1_000;

function log(start = START) {
  let clock = start;
  const usage = createUsageLog({ now: () => clock, arm: () => 'ranked' });
  return { usage, advance: (ms: number) => { clock += ms; } };
}

const PICK: FollowedSuggestion = { day: DAY, arm: 'ranked', from: 'megalovania', to: 'take-on-me', surface: 'up-next', slot: 2, reason: 'pair' };
const follow = (overrides: Partial<UsageReport['follows'][number]> = {}) => ({ ...PICK, clicked: 0, opened: 0, played: 0, listened: 0, practiced: 0, completed: 0, ...overrides });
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
  assert.deepEqual(usage.take().follows, [follow({ opened: 1 })], 'the followed page opened, even if nothing is played on it');
  usage.reached('take-on-me', 'opened');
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
  assert.deepEqual(beaconBodies([], empty, MAX_BATCH_VIEWS), [], 'nothing to send is no request');
  assert.deepEqual(beaconBodies([view(1)], { ...empty, follows: [follow({ clicked: 1 })] }, MAX_BATCH_VIEWS), [{ views: [view(1)], follows: [follow({ clicked: 1 })] }]);
  const shown = Array.from({ length: MAX_BATCH_SHOWN + 1 }, () => ({ day: DAY, arm: 'ranked' as const, surface: 'up-next' as const, reasons: ['pair' as const], shown: 1 }));
  const bodies = beaconBodies([], { ...empty, shown, follows: [follow({ clicked: 1 })] }, MAX_BATCH_VIEWS);
  assert.deepEqual(bodies.map(body => [body.views.length, body.shown?.length, body.follows?.length]), [[0, MAX_BATCH_SHOWN, 1], [0, 1, undefined]]);
  assert.ok(MAX_BATCH_FOLLOWS >= 2);
});

const migration = (file: string) => readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8');
const SCHEMA = ['0004_view_time.sql', '0005_view_time_day_key.sql', '0006_view_arm.sql', '0007_view_depth.sql', '0008_usage_counters.sql', '0010_view_width_band.sql'].map(migration);
const COUNTER_TABLES = ['suggestion_shown', 'suggestion_follows', 'song_moves', 'visit_summary'];

/** D1 binds at most this many values per statement (https://developers.cloudflare.com/d1/platform/limits/). */
const D1_BOUND_PARAMETERS = 100;

/**
 * D1 over node:sqlite with its batch call and its bound-parameter limit, so the SQL itself is under test;
 * `batches` counts the D1 calls and `widest` the most values one statement bound.
 */
function database() {
  const sql = new DatabaseSync(':memory:');
  for (const step of SCHEMA) sql.exec(step);
  let batches = 0;
  let widest = 0;
  const db: Database & { batch(statements: Statement[]): Promise<unknown> } = {
    prepare(text) {
      const statement = (values: unknown[]): Statement => ({
        bind: (...next: unknown[]) => statement(next),
        run: async () => {
          widest = Math.max(widest, values.length);
          if (values.length > D1_BOUND_PARAMETERS) throw new Error('too many SQL variables');
          return { meta: { changes: Number(sql.prepare(text).run(...values as never[]).changes) } };
        },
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
  return { db, sql, batches: () => batches, widest: () => widest };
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
const VISIT = { day: DAY, arm: 'control', visits: 1, songViews: 2, played: 1, practiced: 1, completed: 0, followed: 1, multiSong: 1 } as const;

test('counters add up across requests, in one D1 batch per request, keeping only catalogue songs', async () => {
  const { db, sql, batches } = database();
  assert.equal((await post(db, { views: [view(1)], shown: [SHOWN], follows: [follow({ clicked: 1 })], moves: [MOVE] })).status, 204);
  assert.equal(batches(), 1, 'the views and every counter of a request are one D1 call');
  assert.equal((await post(db, { views: [], shown: [SHOWN], follows: [follow({ opened: 1, played: 1, listened: 1 }), follow({ to: 'removed-song', clicked: 1 })], moves: [MOVE, { ...MOVE, from: 'removed-song' }] })).status, 204,
    'a page with counters and no view time to report still sends them; songs a newer catalogue dropped are skipped, not refused');
  assert.deepEqual(all(sql, 'suggestion_shown'), [{ day: DAY, arm: 'ranked', surface: 'up-next', reasons: '["franchise","pair","popular"]', shown: 2 }]);
  assert.deepEqual(all(sql, 'suggestion_follows'), [{ day: DAY, arm: 'ranked', from_song: 'megalovania', to_song: 'take-on-me', surface: 'up-next', slot: 2, reason: 'pair', clicked: 1, opened: 1, played: 1, listened: 1, practiced: 0, completed: 0 }]);
  assert.deepEqual(all(sql, 'song_moves'), [{ day: DAY, from_song: 'megalovania', to_song: 'take-on-me', via: 'suggestion', moves: 2 }]);
});

test('the largest request the client sends is stored whole, every statement within D1\'s bound-parameter limit', async () => {
  const { db, sql, batches, widest } = database();
  const views = Array.from({ length: MAX_BATCH_VIEWS }, (_, index) => ({ ...view(index), song: 'take-on-me', arm: 'ranked', depth: 10 }));
  const pairs = [['megalovania', 'take-on-me'], ['take-on-me', 'in-the-end'], ['in-the-end', 'megalovania'], ['megalovania', 'in-the-end']] as const;
  const body = {
    views,
    shown: SUGGESTION_SURFACES.map(surface => ({ ...SHOWN, surface })).concat([{ ...SHOWN, arm: 'control' }]).slice(0, MAX_BATCH_SHOWN),
    follows: pairs.slice(0, MAX_BATCH_FOLLOWS).map(([from, to]) => follow({ from, to, clicked: 1 })),
    moves: pairs.slice(0, MAX_BATCH_MOVES).map(([from, to]) => ({ ...MOVE, from, to })),
    visits: (['control', 'ranked'] as const).slice(0, MAX_BATCH_VISITS).map(arm => ({ ...VISIT, arm })),
  };
  assert.equal((await post(db, body)).status, 204);
  assert.equal(batches(), 1);
  assert.ok(widest() <= D1_BOUND_PARAMETERS, `a statement bound ${widest()} values`);
  assert.deepEqual(['view_time', ...COUNTER_TABLES].map(table => all(sql, table).length), [MAX_BATCH_VIEWS, MAX_BATCH_SHOWN, MAX_BATCH_FOLLOWS, MAX_BATCH_MOVES, MAX_BATCH_VISITS]);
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

function sessionStorageDouble() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

test('a visit counts once, each of its songs once per outcome reached, and once more when it opens a second song, across its pages', () => {
  const storage = sessionStorageDouble();
  const first = createVisit(storage, () => 1_000, () => 0.5);
  first.record('megalovania', 'opened');
  first.record('megalovania', 'listened');
  assert.deepEqual(first.summary(), { visits: 1, played: 1, practiced: 0, completed: 0, multiSong: 0 });
  first.record('megalovania', 'played');
  assert.deepEqual(first.summary(), { visits: 0, played: 0, practiced: 0, completed: 0, multiSong: 0 }, 'nothing new: a lower outcome, a song counted already');
  const next = createVisit(storage, () => 9_000, () => 0.9);
  next.record('take-on-me', 'opened');
  next.record('take-on-me', 'completed');
  next.record('megalovania', 'practiced');
  assert.deepEqual(next.summary(), { visits: 0, played: 1, practiced: 2, completed: 1, multiSong: 1 }, 'the next page of the tab continues the visit');
});

test('a page brought back by the history buttons continues the visit as stored, not as it last saw it', () => {
  const storage = sessionStorageDouble();
  const earlier = createVisit(storage, () => 1_000, () => 0.5);
  earlier.record('megalovania', 'opened');
  earlier.summary();
  const later = createVisit(storage, () => 2_000, () => 0.5);
  later.record('take-on-me', 'practiced');
  later.summary();
  earlier.record('megalovania', 'played');
  assert.deepEqual(earlier.summary(), { visits: 0, played: 1, practiced: 0, completed: 0, multiSong: 0 }, 'the other page counted its own songs already');
  const progress = { 'take-on-me': { completed: false, bestCombo: 0, openedAt: 2_000 } };
  assert.deepEqual(createVisit(storage, () => 3_000, () => 0.5).songs(progress), [{ id: 'take-on-me', outcome: 'practiced' }], 'and keeps what the other page recorded');
});

test(`each request deletes at most ${MAX_PRUNED_ROWS} expired rows per table it writes, oldest first, through the key`, async () => {
  const { db, sql } = database();
  const expired = (day: number) => day - USAGE_RETENTION_DAYS;
  const insertMove = sql.prepare('INSERT INTO song_moves VALUES (?, ?, ?, ?, 1)');
  const insertView = sql.prepare("INSERT INTO view_time (view, day, kind, device, entry, seconds) VALUES (?, ?, 'song', 'mobile', 'load', 5)");
  for (let index = 0; index < MAX_PRUNED_ROWS + 5; index++) {
    insertMove.run(expired(DAY) - (index % 3), `song-${index}`, 'take-on-me', 'other');
    insertView.run(`00000000-0000-4000-8000-${String(index).padStart(12, '0')}`, expired(DAY) - (index % 3));
  }
  const count = (table: string) => (sql.prepare(`SELECT COUNT(*) AS n, MIN(day) AS oldest FROM ${table} WHERE day < ?`).get(DAY - 40) as { n: number; oldest: number });
  assert.equal((await post(db, { views: [view(1)], moves: [MOVE] })).status, 204);
  assert.deepEqual([count('song_moves'), count('view_time')].map(left => left.n), [5, 5], 'one request prunes a bounded number of rows');
  assert.deepEqual([count('song_moves'), count('view_time')].map(left => left.oldest), [expired(DAY), expired(DAY)], 'the oldest days go first');
  await post(db, { views: [view(2)], moves: [MOVE] });
  assert.deepEqual([count('song_moves').n, count('view_time').n], [0, 0], 'later requests catch up');
});

test('a page reports its song views and suggestions followed with the visit totals, in one row per day and arm', () => {
  const { usage } = log();
  assert.deepEqual(usage.take({ visits: 0, played: 0, practiced: 0, completed: 0, multiSong: 0 }).visits, [], 'nothing grew, nothing is sent');
  usage.songViewed();
  usage.clicked(PICK);
  assert.deepEqual(usage.take({ visits: 1, played: 1, practiced: 0, completed: 0, multiSong: 0 }).visits,
    [{ day: DAY, arm: 'ranked', visits: 1, songViews: 1, played: 1, practiced: 0, completed: 0, followed: 1, multiSong: 0 }]);
  assert.deepEqual(usage.take().visits, [], 'what was taken is not sent again');
});


test('visit totals add up per day and arm; an invalid one writes nothing', async () => {
  const { db, sql } = database();
  assert.equal((await post(db, { views: [], visits: [VISIT] })).status, 204);
  assert.equal((await post(db, { views: [], visits: [{ ...VISIT, visits: 0, songViews: 1, multiSong: 0 }] })).status, 204);
  assert.deepEqual(all(sql, 'visit_summary'), [{ day: DAY, arm: 'control', visits: 1, song_views: 3, played: 2, practiced: 2, completed: 0, followed: 2, multi_song: 1 }]);
  for (const invalid of [{ ...VISIT, arm: 'treatment' }, { ...VISIT, songViews: 1.5 }, { ...VISIT, visits: 0, songViews: 0, played: 0, practiced: 0, followed: 0, multiSong: 0 }]) {
    assert.equal((await post(db, { views: [view(1)], visits: [invalid] })).status, 400);
  }
  assert.deepEqual(all(sql, 'view_time'), []);
});

test('a visit begun before its totals were measured counts only what happens from then on', () => {
  const storage = sessionStorageDouble();
  storage.setItem(VISIT_STORAGE, JSON.stringify({ start: 1_000, seed: 7, arm: 'ranked', outcomes: { megalovania: 'completed', 'take-on-me': 'opened' } }));
  const visit = createVisit(storage, () => 2_000, () => 0.5);
  assert.deepEqual(visit.summary(), { visits: 0, played: 0, practiced: 0, completed: 0, multiSong: 0 });
  visit.record('take-on-me', 'played');
  assert.deepEqual(visit.summary(), { visits: 0, played: 1, practiced: 0, completed: 0, multiSong: 0 });
});
