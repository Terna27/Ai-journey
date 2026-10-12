BEGIN;
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='listening_parties' AND column_name='state')
 AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='listening_parties' AND column_name='id') THEN
  ALTER TABLE listening_parties RENAME TO listening_parties_legacy;
  ALTER TABLE listening_parties_legacy RENAME CONSTRAINT listening_parties_pkey TO listening_parties_legacy_pkey;
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS listening_parties (
 id TEXT PRIMARY KEY,
 host_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(char_length(title) BETWEEN 1 AND 80),
 invite_hash TEXT NOT NULL UNIQUE,
 queue_ids INTEGER[] NOT NULL CHECK(cardinality(queue_ids) BETWEEN 1 AND 50),
 current_index INTEGER NOT NULL DEFAULT 0 CHECK(current_index>=0),
 position_ms BIGINT NOT NULL DEFAULT 0 CHECK(position_ms>=0),
 is_playing BOOLEAN NOT NULL DEFAULT FALSE,
 revision BIGINT NOT NULL DEFAULT 1,
 sampled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 host_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '6 hours',
 ended_at TIMESTAMPTZ,
 CHECK(current_index<cardinality(queue_ids))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_host_party ON listening_parties(host_user_id) WHERE ended_at IS NULL;
CREATE TABLE IF NOT EXISTS listening_party_members (
 party_id TEXT NOT NULL REFERENCES listening_parties(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 last_event_at TIMESTAMPTZ NOT NULL DEFAULT '-infinity',
 PRIMARY KEY(party_id,user_id)
);
CREATE TABLE IF NOT EXISTS listening_party_events (
 id BIGSERIAL PRIMARY KEY,
 party_id TEXT NOT NULL REFERENCES listening_parties(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('chat','reaction')),
 body TEXT NOT NULL CHECK(char_length(body) BETWEEN 1 AND 500),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_party_events ON listening_party_events(party_id,id DESC);
COMMIT;
