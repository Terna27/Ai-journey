BEGIN;

-- =========================================================
-- PODCAST LIVE LISTENERS (Phase 4.4C)
--
-- Persistent live-audio listener analytics for podcast live
-- broadcasts.
--
-- One row is a LISTENER ENTRY: the fact that the backend
-- successfully issued a listener token for one joinable live
-- session to one listener identity. This is a token-authorized
-- entry, NOT a verified provider (LiveKit) participant join —
-- participant lifecycle events are not available to the
-- backend yet, so nothing here may be interpreted as an exact
-- physical room join, a leave time, or a concurrency measure.
--
-- Identity semantics (matching the listener-token flow):
--   - Authenticated listener: user_id is set, anonymous_identity
--     is NULL. Repeated token requests from the same user append
--     entry events; unique-listener metrics deduplicate user_id.
--   - Anonymous listener: user_id is NULL, anonymous_identity is
--     the server-generated ephemeral identity ("listener-<uuid8>")
--     from the token. Each token issuance generates a fresh
--     identity, so anonymous unique-listener counts are
--     estimates by construction.
--
-- Deliberately NOT stored: JWTs, LiveKit access tokens, email
-- addresses, IP addresses, provider credentials, or any other
-- PII. The ephemeral identity is an unguessable random pseudonym
-- with no account linkage.
-- =========================================================

CREATE TABLE podcast_live_listeners (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    live_session_id UUID NOT NULL
        REFERENCES podcast_live_sessions(id)
        ON DELETE CASCADE,

    -- NULL means the entry belongs to an anonymous listener.
    user_id BIGINT
        REFERENCES users(id)
        ON DELETE CASCADE,

    -- The ephemeral listener identity minted for an anonymous
    -- token. NULL for authenticated entries.
    anonymous_identity TEXT,

    -- When the listener token was issued for this entry.
    recorded_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    -- Exactly one identity kind per row.
    CONSTRAINT podcast_live_listeners_identity_exclusive
        CHECK (
            (user_id IS NOT NULL AND anonymous_identity IS NULL)
            OR
            (user_id IS NULL AND anonymous_identity IS NOT NULL)
        ),

    -- An anonymous identity is never blank.
    CONSTRAINT podcast_live_listeners_anonymous_not_blank
        CHECK (
            user_id IS NOT NULL
            OR length(trim(anonymous_identity)) > 0
        )
);

-- Per-session and time-windowed creator aggregation.
CREATE INDEX idx_podcast_live_listeners_session_recorded
ON podcast_live_listeners (
    live_session_id,
    recorded_at DESC
);

-- Foreign-key lookups and per-user maintenance scans.
CREATE INDEX idx_podcast_live_listeners_user
ON podcast_live_listeners (
    user_id
);

COMMIT;
