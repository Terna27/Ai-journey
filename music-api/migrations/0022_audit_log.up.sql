BEGIN;

-- =========================================================
-- AUDIT LOG (Phase 4.3F)
--
-- Immutable record of every sensitive admin action: who did
-- what, to which target, when, with what structured metadata.
--
-- The table is APPEND-ONLY: a trigger rejects every UPDATE and
-- DELETE, so audit history cannot be rewritten even by a
-- database-level actor using ordinary SQL.
-- =========================================================

CREATE TABLE audit_log (
    id BIGSERIAL PRIMARY KEY,

    actor_user_id BIGINT NOT NULL
        REFERENCES users(id),

    action TEXT NOT NULL,

    target_type TEXT NOT NULL,

    -- Numeric ID or UUID depending on the target.
    target_id TEXT NOT NULL,

    metadata JSONB NOT NULL
        DEFAULT '{}',

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    CONSTRAINT audit_log_action_not_blank
        CHECK (
            length(trim(action)) > 0
        ),

    CONSTRAINT audit_log_target_type_not_blank
        CHECK (
            length(trim(target_type)) > 0
        ),

    CONSTRAINT audit_log_target_id_not_blank
        CHECK (
            length(trim(target_id)) > 0
        )
);

-- =========================================================
-- AUDIT LOOKUP INDEXES
-- =========================================================

CREATE INDEX idx_audit_log_created
ON audit_log(
    created_at DESC
);

CREATE INDEX idx_audit_log_action
ON audit_log(
    action,
    created_at DESC
);

CREATE INDEX idx_audit_log_target
ON audit_log(
    target_type,
    target_id
);

-- =========================================================
-- IMMUTABILITY
-- =========================================================

CREATE OR REPLACE FUNCTION audit_log_immutable()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION
        'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_immutable_trigger
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW
EXECUTE FUNCTION audit_log_immutable();

COMMIT;
