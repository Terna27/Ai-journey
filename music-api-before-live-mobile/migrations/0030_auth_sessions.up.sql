-- =========================================================
-- AUTH SESSIONS
-- =========================================================
--
-- Production session foundation for web/mobile authentication.
--
-- The raw refresh token is NEVER stored in PostgreSQL.
-- Only a cryptographic hash of the refresh token is persisted.
--
-- Each successful login creates one session.
-- Refresh rotates refresh_token_hash within that same session.
-- Logout revokes one session.
-- Logout-all revokes every active session for the user.
-- =========================================================

CREATE TABLE auth_sessions (
    id UUID PRIMARY KEY
        DEFAULT gen_random_uuid(),

    user_id BIGINT NOT NULL
        REFERENCES users(id)
        ON DELETE CASCADE,

    refresh_token_hash TEXT NOT NULL,

    -- Optional client metadata. These fields are descriptive only
    -- and must never be trusted for authorization decisions.
    device_name TEXT,
    device_platform TEXT,
    user_agent TEXT,
    ip_address INET,

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    last_used_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    expires_at TIMESTAMPTZ NOT NULL,

    revoked_at TIMESTAMPTZ,

    CONSTRAINT auth_sessions_refresh_token_hash_not_blank
        CHECK (
            length(trim(refresh_token_hash)) > 0
        ),

    CONSTRAINT auth_sessions_expiry_after_creation
        CHECK (
            expires_at > created_at
        ),

    CONSTRAINT auth_sessions_last_used_not_before_creation
        CHECK (
            last_used_at >= created_at
        ),

    CONSTRAINT auth_sessions_revoked_not_before_creation
        CHECK (
            revoked_at IS NULL
            OR revoked_at >= created_at
        )
);


-- Refresh-token lookup must be fast and globally unambiguous.
CREATE UNIQUE INDEX idx_auth_sessions_refresh_token_hash
ON auth_sessions (
    refresh_token_hash
);


-- User session management:
-- logout-all, account security screens, administrative revocation.
CREATE INDEX idx_auth_sessions_user_created
ON auth_sessions (
    user_id,
    created_at DESC
);


-- Fast lookup of currently active sessions for one user.
CREATE INDEX idx_auth_sessions_user_active
ON auth_sessions (
    user_id,
    expires_at
)
WHERE revoked_at IS NULL;


-- Supports cleanup of expired session records.
CREATE INDEX idx_auth_sessions_expires_at
ON auth_sessions (
    expires_at
);


-- Supports cleanup/auditing of revoked sessions.
CREATE INDEX idx_auth_sessions_revoked_at
ON auth_sessions (
    revoked_at
)
WHERE revoked_at IS NOT NULL;
