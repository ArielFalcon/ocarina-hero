-- Usage counters to tune the next-song suggestions (src/core/usage-counters.ts, src/server/usage-counters.ts).
-- Additive only. Production D1 has no d1_migrations table (0001 to 0007 were run as SQL): apply this file alone, never
-- `wrangler d1 migrations apply --remote`, which would replay 0001 onwards. Apply before deploying the code that
-- sends them: the view-time endpoint writes these tables and the new view_time column in one batch. Every table is keyed by its natural key, starting with the day, so each upsert
-- writes one row, no secondary index is kept and the retention prune reads the primary key in order.
-- Nothing here names a visitor, a session or a device: rows are totals per day, experiment arm and catalogue song ids.

-- The catalogue song a song view shows; NULL for other views, for tabs older than the measure and for songs the
-- catalogue no longer has.
ALTER TABLE view_time ADD COLUMN song TEXT;

-- Suggestion strips seen, one row per page and surface: `reasons` is the JSON array of the reason of each slot, in
-- slot order (the first item is slot 1), so impressions by slot and reason come from json_each(reasons).
CREATE TABLE IF NOT EXISTS suggestion_shown (
  day INTEGER NOT NULL,
  arm TEXT NOT NULL,
  surface TEXT NOT NULL,
  reasons TEXT NOT NULL,
  shown INTEGER NOT NULL,
  PRIMARY KEY (day, arm, surface, reasons)
) WITHOUT ROWID;

-- Suggestions clicked, and how far the page they opened went: each outcome column counts followed pages that reached
-- at least that outcome (opened < played < listened < practiced < completed); `opened` counts the clicks whose page
-- loaded. `day` is the day of the click.
CREATE TABLE IF NOT EXISTS suggestion_follows (
  day INTEGER NOT NULL,
  arm TEXT NOT NULL,
  from_song TEXT NOT NULL,
  to_song TEXT NOT NULL,
  surface TEXT NOT NULL,
  slot INTEGER NOT NULL,
  reason TEXT NOT NULL,
  clicked INTEGER NOT NULL,
  opened INTEGER NOT NULL,
  played INTEGER NOT NULL,
  listened INTEGER NOT NULL,
  practiced INTEGER NOT NULL,
  completed INTEGER NOT NULL,
  PRIMARY KEY (day, arm, from_song, to_song, surface, slot, reason)
) WITHOUT ROWID;

-- Song pages opened from another song page of the site, by how: a suggestion, the Songbook or Popular lists, or another link.
CREATE TABLE IF NOT EXISTS song_moves (
  day INTEGER NOT NULL,
  from_song TEXT NOT NULL,
  to_song TEXT NOT NULL,
  via TEXT NOT NULL,
  moves INTEGER NOT NULL,
  PRIMARY KEY (day, from_song, to_song, via)
) WITHOUT ROWID;

-- Visit totals per arm. A visit is one browser tab's session; it counts once in `visits`. Songs count once per visit
-- in `played`, `practiced` and `completed` (reached at least that outcome); `multi_song` counts visits that opened a
-- second song; `song_views` and `followed` count every song view and every suggestion clicked.
CREATE TABLE IF NOT EXISTS visit_summary (
  day INTEGER NOT NULL,
  arm TEXT NOT NULL,
  visits INTEGER NOT NULL,
  song_views INTEGER NOT NULL,
  played INTEGER NOT NULL,
  practiced INTEGER NOT NULL,
  completed INTEGER NOT NULL,
  followed INTEGER NOT NULL,
  multi_song INTEGER NOT NULL,
  PRIMARY KEY (day, arm)
) WITHOUT ROWID;
