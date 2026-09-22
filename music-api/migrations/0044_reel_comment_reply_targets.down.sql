DROP INDEX IF EXISTS idx_reel_comments_reply_to_comment;

ALTER TABLE reel_comments
DROP CONSTRAINT IF EXISTS reel_comments_reply_to_not_self;

ALTER TABLE reel_comments
DROP COLUMN IF EXISTS reply_to_comment_id;
