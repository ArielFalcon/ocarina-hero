-- Keys view_time by (day, view) so the retention prune reads the primary key in order and no secondary index is
-- kept: each stored or deleted view costs one written row instead of two.
CREATE TABLE view_time_by_day_key (
  day INTEGER NOT NULL,
  view TEXT NOT NULL,
  kind TEXT NOT NULL,
  device TEXT NOT NULL,
  entry TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  PRIMARY KEY (day, view)
) WITHOUT ROWID;
INSERT INTO view_time_by_day_key (day, view, kind, device, entry, seconds)
  SELECT day, view, kind, device, entry, seconds FROM view_time;
DROP TABLE view_time;
ALTER TABLE view_time_by_day_key RENAME TO view_time;
