-- =========================================================
-- AUTH REFRESH TOKEN HISTORY
-- =========================================================
--
-- Stores hashes of refresh credentials that have already been
-- consumed by successful rotation.
--
-- Raw refresh credentials are NEVER persisted.
--
-- Purpose:
--   1. Detect replay of a previously consumed refresh credential.
--   2. Associate that replay with the original auth session.
--   3. Allow the entire affected session/token family to be revoked.
--
-- The active/current refresh-token hash remains in auth_sessions.
-- This table contains only historical/consumed generations.
-- =========================================================

CREATE TABLE auth_refresh_token_history (
    id BIGSERIAL PRIMARY KEY,

    session_id UUID NOT NULL
        REFERENCES auth_sessions(id)
        ON DELETE CASCADE,

    refresh_token_hash TEXT NOT NULL,

    consumed_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    CONSTRAINT auth_refresh_history_hash_not_blank
        CHECK (
            length(trim(refresh_token_hash)) > 0
        )
);

-- A refresh credential can belong to exactly one historical
-- generation globally.
CREATE UNIQUE INDEX idx_auth_refresh_history_hash
ON auth_refresh_token_history (
    refresh_token_hash
);

-- Supports session security inspection and cleanup.
CREATE INDEX idx_auth_refresh_history_session
ON auth_refresh_token_history (
    session_id,
    consumed_at DESC
);

-- Supports age-based cleanup while preserving recent replay history.
CREATE INDEX idx_auth_refresh_history_consumed_at
ON auth_refresh_token_history (
    consumed_at
);
