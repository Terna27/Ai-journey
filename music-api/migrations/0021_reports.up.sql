BEGIN;

-- =========================================================
-- REPORTS (Phase 4.3E)
--
-- Users report content or accounts that violate platform
-- policy. A report references its target polymorphically:
-- target_id is numeric for most targets but a UUID for live
-- broadcasts, so it is stored as TEXT and validated against
-- the real target by the service layer before insertion.
--
-- Lifecycle:
--
--   OPEN -> UNDER_REVIEW -> RESOLVED
--                       \-> DISMISSED
--
-- RESOLVED and DISMISSED are terminal.
-- =========================================================

CREATE TABLE reports (
    id BIGSERIAL PRIMARY KEY,

    reporter_user_id BIGINT NOT NULL
        REFERENCES users(id)
        ON DELETE CASCADE,

    target_type TEXT NOT NULL,

    -- Numeric ID or UUID depending on target_type; validated
    -- by the service layer, never trusted blindly.
    target_id TEXT NOT NULL,

    category TEXT NOT NULL,

    description TEXT NOT NULL,

    status TEXT NOT NULL
        DEFAULT 'OPEN',

    reviewed_by BIGINT
        REFERENCES users(id)
        ON DELETE SET NULL,

    resolution_note TEXT,

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL
        DEFAULT NOW(),

    CONSTRAINT reports_target_type_valid
        CHECK (
            target_type IN (
                'USER',
                'ARTIST',
                'TRACK',
                'RELEASE',
                'PODCAST',
                'PODCAST_EPISODE',
                'LIVE_BROADCAST'
            )
        ),

    CONSTRAINT reports_category_valid
        CHECK (
            category IN (
                'SPAM',
                'HARASSMENT',
                'INAPPROPRIATE_CONTENT',
                'COPYRIGHT',
                'IMPERSONATION',
                'OTHER'
            )
        ),

    CONSTRAINT reports_status_valid
        CHECK (
            status IN (
                'OPEN',
                'UNDER_REVIEW',
                'RESOLVED',
                'DISMISSED'
            )
        ),

    CONSTRAINT reports_description_not_blank
        CHECK (
            length(trim(description)) > 0
        ),

    CONSTRAINT reports_target_id_not_blank
        CHECK (
            length(trim(target_id)) > 0
        )
);

-- =========================================================
-- REPORT LOOKUP INDEXES
-- =========================================================

-- The moderation queue is queried by status, newest first.
CREATE INDEX idx_reports_status_created
ON reports(
    status,
    created_at DESC
);

-- Rate limiting: recent reports of one reporter.
CREATE INDEX idx_reports_reporter_created
ON reports(
    reporter_user_id,
    created_at DESC
);

-- Jumping from a report to everything filed against one
-- target.
CREATE INDEX idx_reports_target
ON reports(
    target_type,
    target_id
);

COMMIT;
