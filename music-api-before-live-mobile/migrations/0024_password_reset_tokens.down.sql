BEGIN;

-- =========================================================
-- PASSWORD RESET TOKENS — tear-down
-- =========================================================

DROP TABLE IF EXISTS password_reset_tokens;

COMMIT;
