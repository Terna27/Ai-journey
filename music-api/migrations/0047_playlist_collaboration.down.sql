BEGIN;
DROP TABLE IF EXISTS playlist_invites;
DROP TABLE IF EXISTS playlist_members;
ALTER TABLE playlists DROP COLUMN IF EXISTS is_collaborative;
COMMIT;
