-- Apply before deploying the endpoint that writes width_band. Older clients leave it NULL.
ALTER TABLE view_time ADD COLUMN width_band TEXT;
ALTER TABLE view_time ADD COLUMN banner_arm TEXT;
ALTER TABLE view_time ADD COLUMN engaged INTEGER;

-- Page-load opportunities observed for at least one visible second, by surface over a UTC day window.
-- Bind :start_day inclusive and :end_day exclusive (whole UTC days since epoch).
-- NULL is shown separately: older clients and rows collected before this migration have unknown width.
-- Short bounces and requests that never reach the endpoint are not observed and cannot be estimated here.
-- SELECT kind, COALESCE(width_band, 'unknown') AS band, COUNT(*) AS loads,
--        ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY kind), 2) AS share_pct
-- FROM view_time
-- WHERE day >= :start_day AND day < :end_day
--   AND kind IN ('song', 'songbook', 'popular') AND entry <> 'spa'
-- GROUP BY kind, width_band ORDER BY kind, band;

-- Assigned mobile song page loads, including unfilled ads, with at least one visible second.
-- Engagement means lesson playback started or practice hit at least one correct note.
-- Revenue is obtained separately from the corresponding AdSense unit for the same UTC window.
-- Divide each unit's revenue by its loads below and multiply by 1000 for revenue per 1,000 loads.
-- SELECT banner_arm, COUNT(*) AS loads, SUM(engaged) AS engaged_loads,
--        ROUND(100.0 * SUM(engaged) / COUNT(*), 2) AS play_rate_pct
-- FROM view_time
-- WHERE day >= :start_day AND day < :end_day AND banner_arm IS NOT NULL
-- GROUP BY banner_arm ORDER BY banner_arm;
