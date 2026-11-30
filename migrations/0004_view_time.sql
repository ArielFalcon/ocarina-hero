-- Visible time per view (a song, the Songbook, Popular or another app view), to size in-view ad refresh.
-- One row per view. `view` is a random id made for that view alone: it names no visitor, session or device.
-- Rows older than the retention window (src/server/view-time.ts) are deleted as new views arrive.
CREATE TABLE IF NOT EXISTS view_time (
  view TEXT PRIMARY KEY,
  day INTEGER NOT NULL,
  kind TEXT NOT NULL,
  device TEXT NOT NULL,
  entry TEXT NOT NULL,
  seconds INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS view_time_by_day ON view_time (day);
