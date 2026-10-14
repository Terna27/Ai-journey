-- Salemx official artist verification, separate from email verification.
-- Apply only after migration 0057; no artist is automatically verified.
ALTER TABLE artists ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS verified_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
