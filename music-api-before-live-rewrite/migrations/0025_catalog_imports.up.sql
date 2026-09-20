-- Professional bulk catalog ingestion.
--
-- catalog_imports represents one delivery/import job.
-- catalog_import_items represents each release contained in the delivery.
--
-- Imported releases are created through the existing catalog workflow and
-- remain DRAFT until explicitly validated and published.

CREATE TABLE catalog_imports (
    id BIGSERIAL PRIMARY KEY,

    artist_id INTEGER NOT NULL
        REFERENCES artists(id)
        ON DELETE RESTRICT,

    created_by_user_id INTEGER NOT NULL
        REFERENCES users(id)
        ON DELETE RESTRICT,

    status TEXT NOT NULL DEFAULT 'UPLOADED'
        CHECK (
            status IN (
                'UPLOADED',
                'PREFLIGHT',
                'READY',
                'IMPORTING',
                'COMPLETED',
                'FAILED'
            )
        ),

    original_filename TEXT NOT NULL,
    manifest_filename TEXT,

    total_releases INTEGER NOT NULL DEFAULT 0
        CHECK (total_releases >= 0),

    total_tracks INTEGER NOT NULL DEFAULT 0
        CHECK (total_tracks >= 0),

    imported_releases INTEGER NOT NULL DEFAULT 0
        CHECK (imported_releases >= 0),

    imported_tracks INTEGER NOT NULL DEFAULT 0
        CHECK (imported_tracks >= 0),

    failed_items INTEGER NOT NULL DEFAULT 0
        CHECK (failed_items >= 0),

    error_summary TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (imported_releases <= total_releases),
    CHECK (imported_tracks <= total_tracks),
    CHECK (failed_items <= total_releases)
);

CREATE INDEX idx_catalog_imports_artist_created
    ON catalog_imports (artist_id, created_at DESC);

CREATE INDEX idx_catalog_imports_creator_created
    ON catalog_imports (created_by_user_id, created_at DESC);

CREATE INDEX idx_catalog_imports_status
    ON catalog_imports (status);


CREATE TABLE catalog_import_items (
    id BIGSERIAL PRIMARY KEY,

    import_id BIGINT NOT NULL
        REFERENCES catalog_imports(id)
        ON DELETE CASCADE,

    manifest_release_key TEXT NOT NULL,

    release_title TEXT NOT NULL,

    release_type TEXT NOT NULL
        CHECK (release_type IN ('SINGLE', 'EP', 'ALBUM')),

    manifest_row INTEGER,

    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (
            status IN (
                'PENDING',
                'VALID',
                'INVALID',
                'IMPORTING',
                'IMPORTED',
                'FAILED'
            )
        ),

    expected_track_count INTEGER NOT NULL DEFAULT 0
        CHECK (expected_track_count >= 0),

    release_id INTEGER
        REFERENCES releases(id)
        ON DELETE SET NULL,

    validation_issues JSONB NOT NULL DEFAULT '[]'::jsonb,

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (import_id, manifest_release_key),

    CHECK (
        (status <> 'IMPORTED')
        OR release_id IS NOT NULL
    )
);

CREATE INDEX idx_catalog_import_items_import
    ON catalog_import_items (import_id, id);

CREATE INDEX idx_catalog_import_items_status
    ON catalog_import_items (import_id, status);

CREATE INDEX idx_catalog_import_items_release
    ON catalog_import_items (release_id)
    WHERE release_id IS NOT NULL;
