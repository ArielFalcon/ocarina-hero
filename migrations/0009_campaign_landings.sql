-- One short-lived anonymous id per social arrival, shared only by its landing and first-play report.
-- Apply this file alone before deploying. Production migrations 0001–0008 were applied individually.
CREATE TABLE IF NOT EXISTS campaign_landings (
  day INTEGER NOT NULL,
  landing_id TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  landing TEXT NOT NULL,
  played INTEGER NOT NULL,
  PRIMARY KEY (day, landing_id)
) WITHOUT ROWID;

-- SELECT source, campaign, landing, COUNT(*) AS landings, SUM(played) AS first_plays,
--        ROUND(100.0 * AVG(played), 1) AS play_pct
-- FROM campaign_landings WHERE day >= unixepoch('now') / 86400 - 6
-- GROUP BY source, campaign, landing ORDER BY landings DESC;
