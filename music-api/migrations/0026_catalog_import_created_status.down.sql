UPDATE catalog_imports
SET status = 'UPLOADED'
WHERE status = 'CREATED';

ALTER TABLE catalog_imports
DROP CONSTRAINT IF EXISTS catalog_imports_status_check;

ALTER TABLE catalog_imports
ADD CONSTRAINT catalog_imports_status_check
CHECK (
    status IN (
        'UPLOADED',
        'PREFLIGHT',
        'READY',
        'IMPORTING',
        'COMPLETED',
        'FAILED'
    )
);

ALTER TABLE catalog_imports
ALTER COLUMN status SET DEFAULT 'UPLOADED';
