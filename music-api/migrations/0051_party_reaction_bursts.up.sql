BEGIN;
ALTER TABLE listening_party_events ADD COLUMN IF NOT EXISTS burst_count INTEGER NOT NULL DEFAULT 1 CHECK(burst_count BETWEEN 1 AND 8);
ALTER TABLE listening_party_members ADD COLUMN IF NOT EXISTS last_reaction_at TIMESTAMPTZ NOT NULL DEFAULT '-infinity';
COMMIT;
