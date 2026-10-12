BEGIN;
CREATE TABLE IF NOT EXISTS music_trivia_games(id TEXT PRIMARY KEY,host_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,mode TEXT NOT NULL CHECK(mode IN ('solo','friends')),invite_hash TEXT NOT NULL UNIQUE,questions JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '24 hours');
CREATE INDEX IF NOT EXISTS idx_trivia_host_created ON music_trivia_games(host_user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS music_trivia_members(game_id TEXT NOT NULL REFERENCES music_trivia_games(id) ON DELETE CASCADE,user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,round_index INTEGER NOT NULL DEFAULT 0 CHECK(round_index BETWEEN 0 AND 5),score INTEGER NOT NULL DEFAULT 0 CHECK(score BETWEEN 0 AND 500),round_started_at TIMESTAMPTZ,answers JSONB NOT NULL DEFAULT '[]',PRIMARY KEY(game_id,user_id));
COMMIT;
