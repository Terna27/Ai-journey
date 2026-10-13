BEGIN;
CREATE TABLE IF NOT EXISTS podcast_visits (
 podcast_id BIGINT NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
 visitor_hash TEXT NOT NULL,
 visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 visit_bucket BIGINT NOT NULL,
 PRIMARY KEY (podcast_id,visitor_hash,visit_bucket)
);
CREATE INDEX IF NOT EXISTS podcast_visits_month_idx ON podcast_visits(visited_at,podcast_id);
COMMIT;
