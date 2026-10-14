BEGIN;

-- One counted view per authenticated account and Reel.
CREATE TABLE IF NOT EXISTS reel_unique_views (
    reel_id BIGINT NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    first_viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (reel_id, user_id)
);

-- Preserve distinct users from historically counted sessions.
INSERT INTO reel_unique_views (reel_id, user_id, first_viewed_at)
SELECT reel_id, user_id, MIN(COALESCE(qualified_at, created_at))
FROM reel_view_sessions
WHERE counted_view = TRUE AND user_id IS NOT NULL
GROUP BY reel_id, user_id
ON CONFLICT (reel_id, user_id) DO NOTHING;

-- Reconcile the displayed totals to distinct users.
UPDATE reels r
SET view_count = (
    SELECT COUNT(*) FROM reel_unique_views uv WHERE uv.reel_id = r.id
);

COMMIT;
