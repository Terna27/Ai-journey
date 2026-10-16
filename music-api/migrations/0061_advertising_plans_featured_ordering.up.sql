BEGIN;

-- ============================================================================
-- SALEMX ADS SYSTEM — PLAN FEATURED & ORDERING EXTENSIONS (MILESTONE 05)
-- ============================================================================

ALTER TABLE advertising_plans
    ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_advertising_plans_sort
    ON advertising_plans (sort_order ASC, price_amount ASC, id ASC);

-- Set initial display order and featured flag for seeded default plans:
-- Starter Spotlight (Order 1, Standard)
-- Growth Momentum (Order 2, Featured / Popular)
-- Dominance Pro (Order 3, Premium)
UPDATE advertising_plans
SET sort_order = 1, is_featured = FALSE
WHERE slug = 'starter-spotlight';

UPDATE advertising_plans
SET sort_order = 2, is_featured = TRUE
WHERE slug = 'growth-momentum';

UPDATE advertising_plans
SET sort_order = 3, is_featured = FALSE
WHERE slug = 'dominance-pro';

COMMIT;
