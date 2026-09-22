BEGIN;

ALTER TABLE reels
ADD COLUMN video_public_id TEXT;

ALTER TABLE reels
ADD COLUMN poster_public_id TEXT;

COMMIT;
