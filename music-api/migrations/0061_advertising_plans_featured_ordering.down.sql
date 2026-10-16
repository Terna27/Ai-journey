BEGIN;

DROP INDEX IF EXISTS idx_advertising_plans_sort;

ALTER TABLE advertising_plans
    DROP COLUMN IF EXISTS is_featured,
    DROP COLUMN IF EXISTS sort_order;

COMMIT;
