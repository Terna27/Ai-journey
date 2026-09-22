ALTER TABLE reel_comments
ADD COLUMN reply_to_comment_id BIGINT
REFERENCES reel_comments(id)
ON DELETE SET NULL;

ALTER TABLE reel_comments
ADD CONSTRAINT reel_comments_reply_to_not_self
CHECK (
    reply_to_comment_id IS NULL
    OR reply_to_comment_id <> id
);

CREATE INDEX idx_reel_comments_reply_to_comment
ON reel_comments (reply_to_comment_id)
WHERE reply_to_comment_id IS NOT NULL;

-- Historical replies did not preserve their direct reply target.
-- The best recoverable target is therefore their root comment.
UPDATE reel_comments
SET reply_to_comment_id = parent_comment_id
WHERE parent_comment_id IS NOT NULL
  AND reply_to_comment_id IS NULL;
