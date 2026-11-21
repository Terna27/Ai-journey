BEGIN;

-- Backfill missing alert preferences for all existing users created after migration 0052.
-- Uses the user's registration timestamp (created_at) as activated_at so historical
-- broadcasts prior to registration are never leaked.
INSERT INTO artist_alert_preferences (user_id, releases, live, activated_at)
SELECT u.id, TRUE, TRUE, u.created_at
FROM users u
LEFT JOIN artist_alert_preferences pref ON pref.user_id = u.id
WHERE pref.user_id IS NULL
ON CONFLICT (user_id) DO NOTHING;

COMMIT;
