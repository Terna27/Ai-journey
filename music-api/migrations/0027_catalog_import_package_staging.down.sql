ALTER TABLE catalog_imports
DROP CONSTRAINT IF EXISTS catalog_imports_ready_package_check;

ALTER TABLE catalog_imports
DROP CONSTRAINT IF EXISTS catalog_imports_package_metadata_check;

ALTER TABLE catalog_imports
DROP CONSTRAINT IF EXISTS catalog_imports_package_sha256_check;

ALTER TABLE catalog_imports
DROP CONSTRAINT IF EXISTS catalog_imports_package_size_check;

ALTER TABLE catalog_imports
DROP COLUMN IF EXISTS package_staged_at,
DROP COLUMN IF EXISTS package_size_bytes,
DROP COLUMN IF EXISTS package_sha256,
DROP COLUMN IF EXISTS package_object_key;
