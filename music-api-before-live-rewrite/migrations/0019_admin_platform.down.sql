-- 0019_admin_platform.down.sql
--
-- Reverts the Phase 4.3 platform administration foundation.
--
-- WARNING: dropping platform_role loses admin grants. Promote/demote
-- deliberately before running this.

BEGIN;

DROP INDEX IF EXISTS idx_users_is_suspended;

DROP INDEX IF EXISTS idx_users_platform_role;

ALTER TABLE users
DROP CONSTRAINT IF EXISTS users_platform_role_valid;

ALTER TABLE users
DROP COLUMN IF EXISTS suspended_reason;

ALTER TABLE users
DROP COLUMN IF EXISTS suspended_at;

ALTER TABLE users
DROP COLUMN IF EXISTS is_suspended;

ALTER TABLE users
DROP COLUMN IF EXISTS platform_role;

COMMIT;
