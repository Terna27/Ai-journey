-- Durable private package staging metadata for professional catalog imports.
--
-- The ZIP itself lives in private object storage. PostgreSQL stores only
-- its private object key and integrity metadata.
--
-- package_sha256 is the lowercase hexadecimal SHA-256 digest used to verify
-- that the package executed later is exactly the package that passed
-- preflight.

ALTER TABLE catalog_imports
ADD COLUMN package_object_key TEXT,
ADD COLUMN package_sha256 TEXT,
ADD COLUMN package_size_bytes BIGINT,
ADD COLUMN package_staged_at TIMESTAMPTZ;

ALTER TABLE catalog_imports
ADD CONSTRAINT catalog_imports_package_size_check
CHECK (
    package_size_bytes IS NULL
    OR package_size_bytes > 0
);

ALTER TABLE catalog_imports
ADD CONSTRAINT catalog_imports_package_sha256_check
CHECK (
    package_sha256 IS NULL
    OR package_sha256 ~ '^[0-9a-f]{64}$'
);

-- Package metadata is atomic: an import must never contain only part of the
-- information required to retrieve and verify its staged package.
ALTER TABLE catalog_imports
ADD CONSTRAINT catalog_imports_package_metadata_check
CHECK (
    (
        package_object_key IS NULL
        AND package_sha256 IS NULL
        AND package_size_bytes IS NULL
        AND package_staged_at IS NULL
    )
    OR
    (
        NULLIF(BTRIM(package_object_key), '') IS NOT NULL
        AND package_sha256 IS NOT NULL
        AND package_size_bytes IS NOT NULL
        AND package_staged_at IS NOT NULL
    )
);

-- READY and IMPORTING jobs must always have a durable package available.
--
-- COMPLETED is intentionally not included because a later retention policy
-- may delete the raw package after successful ingestion while preserving the
-- import/audit record.
ALTER TABLE catalog_imports
ADD CONSTRAINT catalog_imports_ready_package_check
CHECK (
    status NOT IN ('READY', 'IMPORTING')
    OR (
        NULLIF(BTRIM(package_object_key), '') IS NOT NULL
        AND package_sha256 IS NOT NULL
        AND package_size_bytes IS NOT NULL
        AND package_staged_at IS NOT NULL
    )
);
