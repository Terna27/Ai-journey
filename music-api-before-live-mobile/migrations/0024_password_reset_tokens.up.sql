BEGIN;

-- =========================================================
-- PASSWORD RESET TOKENS
--
-- One-time, expiring tokens for the password recovery flow.
--
-- Mirrors the proven email_verification_tokens design:
--   - only the SHA-256 hash of the raw token is stored
--   - used_at marks a token consumed (one-time use)
--   - expires_at bounds the token lifetime
--   - deleting the user deletes their reset tokens
--
-- No raw tokens, passwords, emails, or IPs are stored here.
-- =========================================================

CREATE TABLE password_reset_tokens (
    id BIGSERIAL PRIMARY KEY,

    user_id BIGINT NOT NULL
        REFERENCES users(id)
        ON DELETE CASCADE,

    token_hash TEXT NOT NULL UNIQUE,

    expires_at TIMESTAMPTZ NOT NULL,

    used_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_password_reset_tokens_user_id
ON password_reset_tokens (user_id);

CREATE INDEX idx_password_reset_tokens_expires_at
ON password_reset_tokens (expires_at);

COMMIT;
