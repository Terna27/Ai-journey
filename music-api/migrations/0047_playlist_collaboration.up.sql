BEGIN;
ALTER TABLE playlists ADD COLUMN IF NOT EXISTS is_collaborative BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS playlist_members (
 playlist_id BIGINT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(playlist_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_playlist_members_user ON playlist_members(user_id,playlist_id);
CREATE TABLE IF NOT EXISTS playlist_invites (
 playlist_id BIGINT PRIMARY KEY REFERENCES playlists(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,
 expires_at TIMESTAMPTZ NOT NULL,
 uses INTEGER NOT NULL DEFAULT 0 CHECK(uses>=0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMIT;
