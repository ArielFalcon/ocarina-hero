-- The song suggestion experiment arm of the visit a view belongs to (`control` or `ranked`, see src/core/view-time.ts).
-- NULL for views reported by tabs opened before the experiment. Apply after 0005 and before deploying the code that sends it.
ALTER TABLE view_time ADD COLUMN arm TEXT;
