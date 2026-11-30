-- The deepest scroll of a view, in pixels of the app's scrolling region (see src/core/view-time.ts). NULL for views
-- reported by tabs older than the measure. Additive; apply before deploying the code that sends it.
ALTER TABLE view_time ADD COLUMN depth INTEGER;
