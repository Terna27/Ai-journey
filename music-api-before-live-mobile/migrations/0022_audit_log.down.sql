BEGIN;

DROP TRIGGER IF EXISTS audit_log_immutable_trigger
ON audit_log;

DROP FUNCTION IF EXISTS audit_log_immutable();

DROP TABLE IF EXISTS audit_log;

COMMIT;
