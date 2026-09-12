-- 0019_admin_platform.up.sql
--
-- Phase 4.3: platform administration foundation.
--
-- Adds the platform role (USER / ADMIN / SUPER_ADMIN) and account
-- suspension state to the users table.
--
-- Design notes:
--   * ARTIST is NOT a platform role. Artist profiles remain an optional
--     per-user capability stored in the artists table.
--   * The role lives only in the database, never in the JWT. The
--     authentication middleware re-reads the user row on every
--     authenticated request, so role changes and suspensions take
--     effect immediately without re-issuing tokens.
--   * Every existing user safely defaults to USER.

BEGIN;

ALTER TABLE users
ADD COLUMN IF NOT EXISTS platform_role TEXT NOT NULL
    DEFAULT 'USER'
    CONSTRAINT users_platform_role_valid
    CHECK (
        platform_role IN ('USER', 'ADMIN', 'SUPER_ADMIN')
    ),

ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL
    DEFAULT FALSE,

ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,

ADD COLUMN IF NOT EXISTS suspended_reason TEXT;

-- Fast lookups for the admin user list filtered by role or suspension.
CREATE INDEX IF NOT EXISTS idx_users_platform_role
ON users (platform_role);

CREATE INDEX IF NOT EXISTS idx_users_is_suspended
ON users (is_suspended)
WHERE is_suspended;

COMMIT;
