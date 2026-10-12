BEGIN;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS notification_published_at TIMESTAMPTZ;
UPDATE releases SET notification_published_at=created_at WHERE is_published AND NOT is_moderated AND notification_published_at IS NULL;
CREATE OR REPLACE FUNCTION stamp_artist_release_notification() RETURNS TRIGGER AS $$
BEGIN
 IF NEW.is_published AND NOT NEW.is_moderated THEN
 IF TG_OP='INSERT' THEN NEW.notification_published_at=COALESCE(NEW.notification_published_at,clock_timestamp());
 ELSIF NOT OLD.is_published OR OLD.is_moderated OR NEW.notification_published_at IS NULL THEN NEW.notification_published_at=clock_timestamp();END IF;
 END IF;
 RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS stamp_artist_release_notification ON releases;
CREATE TRIGGER stamp_artist_release_notification BEFORE INSERT OR UPDATE ON releases FOR EACH ROW EXECUTE FUNCTION stamp_artist_release_notification();
CREATE TABLE IF NOT EXISTS artist_alert_preferences(user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,releases BOOLEAN NOT NULL DEFAULT TRUE,live BOOLEAN NOT NULL DEFAULT TRUE,activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
INSERT INTO artist_alert_preferences(user_id) SELECT id FROM users ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS artist_alert_reads(user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,event_id TEXT NOT NULL,read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(user_id,event_id));
COMMIT;
