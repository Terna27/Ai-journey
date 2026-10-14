-- Run only after the updated backend is LIVE, to correct any
-- counts inflated by the old backend between migration and deployment.
BEGIN;
INSERT INTO reel_unique_views (reel_id, user_id, first_viewed_at)
SELECT reel_id, user_id, MIN(COALESCE(qualified_at, created_at))
FROM reel_view_sessions
WHERE counted_view = TRUE AND user_id IS NOT NULL
GROUP BY reel_id, user_id
ON CONFLICT (reel_id, user_id) DO NOTHING;
UPDATE reels r SET view_count = (
    SELECT COUNT(*) FROM reel_unique_views uv WHERE uv.reel_id = r.id
);
COMMIT;
