-- =========================================================
-- REEL COMMENT CONVERSATIONS
-- Replies + reactions
-- =========================================================

-- Efficient lookup of replies for a parent comment.
CREATE INDEX IF NOT EXISTS idx_reel_comments_parent
    ON reel_comments (
        parent_comment_id,
        created_at ASC,
        id ASC
    )
    WHERE deleted_at IS NULL;


-- =========================================================
-- COMMENT REACTIONS
-- =========================================================
--
-- A user may have exactly one active reaction per comment.
-- Changing reaction updates the existing relationship instead
-- of creating another row.
--
-- Semantic reaction names are stored instead of literal emoji,
-- allowing clients to choose presentation independently.
-- =========================================================

CREATE TABLE reel_comment_reactions (
    comment_id BIGINT NOT NULL
        REFERENCES reel_comments(id)
        ON DELETE CASCADE,

    user_id BIGINT NOT NULL
        REFERENCES users(id)
        ON DELETE CASCADE,

    reaction_type VARCHAR(20) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (
        comment_id,
        user_id
    ),

    CONSTRAINT reel_comment_reactions_type_check
        CHECK (
            reaction_type IN (
                'LOVE',
                'LIKE',
                'LAUGH',
                'FIRE',
                'WOW',
                'SAD'
            )
        )
);

CREATE INDEX idx_reel_comment_reactions_comment
    ON reel_comment_reactions (
        comment_id,
        reaction_type
    );

CREATE INDEX idx_reel_comment_reactions_user
    ON reel_comment_reactions (
        user_id,
        updated_at DESC
    );
