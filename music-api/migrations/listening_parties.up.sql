BEGIN;
CREATE TABLE IF NOT EXISTS listening_parties (
 code TEXT PRIMARY KEY CHECK (length(code)=24),
 state JSONB NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS listening_parties_expiry_idx ON listening_parties(expires_at);
COMMIT;
