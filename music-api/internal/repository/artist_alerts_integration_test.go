package repository

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
)

func TestArtistAlertsDatabase(t *testing.T) {
	url := os.Getenv("PARTY_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set PARTY_TEST_DATABASE_URL for PostgreSQL integration test")
	}
	ctx := context.Background()
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	config.MaxConns = 1
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	_, err = pool.Exec(ctx, `CREATE SCHEMA artist_alert_test;SET search_path TO artist_alert_test;
CREATE TABLE users(id BIGINT PRIMARY KEY);INSERT INTO users VALUES(1),(2),(20);
CREATE TABLE artists(id BIGINT PRIMARY KEY,user_id BIGINT,name TEXT);INSERT INTO artists VALUES(10,20,'Artist One');
CREATE TABLE artist_follows(user_id BIGINT,artist_id BIGINT,created_at TIMESTAMPTZ);INSERT INTO artist_follows VALUES(1,10,NOW()-INTERVAL '1 hour');
CREATE TABLE releases(id BIGINT PRIMARY KEY,artist_id BIGINT,title TEXT,cover_image_url TEXT,release_date DATE,is_published BOOLEAN,is_moderated BOOLEAN,created_at TIMESTAMPTZ);
INSERT INTO releases VALUES(1,10,'Scheduled','',CURRENT_DATE+1,TRUE,FALSE,NOW()),(2,10,'New release','',NULL,FALSE,FALSE,NOW()-INTERVAL '1 day'),(3,10,'Hidden','',NULL,TRUE,TRUE,NOW()),(4,10,'Old release','',NULL,TRUE,FALSE,NOW()-INTERVAL '1 year');
CREATE TABLE podcasts(id BIGINT PRIMARY KEY,title TEXT,artwork_url TEXT,status TEXT,is_moderated BOOLEAN);INSERT INTO podcasts VALUES(1,'Podcast','','PUBLISHED',FALSE);
CREATE TABLE podcast_episodes(id BIGINT PRIMARY KEY,podcast_id BIGINT,title TEXT,status TEXT,is_moderated BOOLEAN);INSERT INTO podcast_episodes VALUES(1,1,'Live show','LIVE',FALSE);
CREATE TABLE podcast_live_sessions(id TEXT PRIMARY KEY,host_user_id BIGINT,episode_id BIGINT,status TEXT,started_at TIMESTAMPTZ);INSERT INTO podcast_live_sessions VALUES('room',20,1,'LIVE',NOW());`)
	must(err)
	defer pool.Exec(ctx, `DROP SCHEMA artist_alert_test CASCADE`)
	migration, err := os.ReadFile("../../migrations/0052_artist_alerts.up.sql")
	must(err)
	for i := 0; i < 2; i++ {
		_, err = pool.Exec(ctx, string(migration))
		must(err)
	}
	_, err = pool.Exec(ctx, `UPDATE artist_alert_preferences SET activated_at=NOW()-INTERVAL '2 hours';UPDATE releases SET is_published=TRUE WHERE id=2`)
	must(err)
	repo := &ArtistFollowRepository{DB: pool}
	feed, err := repo.AlertFeed(ctx, 1)
	must(err)
	if len(feed.Items) != 2 || feed.Unread != 2 {
		t.Fatal("new release/live not found or hidden content leaked", feed)
	}
	feed2, err := repo.AlertFeed(ctx, 2)
	must(err)
	if len(feed2.Items) != 0 {
		t.Fatal("other user saw artist alerts")
	}
	must(repo.ReadAlert(ctx, 2, "release:2"))
	feed, err = repo.AlertFeed(ctx, 1)
	must(err)
	if feed.Unread != 2 {
		t.Fatal("other user changed read state")
	}
	must(repo.ReadAlert(ctx, 1, "release:2"))
	feed, err = repo.AlertFeed(ctx, 1)
	must(err)
	if feed.Unread != 1 {
		t.Fatal("read not persisted")
	}
	_, err = pool.Exec(ctx, `UPDATE podcast_live_sessions SET status='ENDED';UPDATE podcast_episodes SET status='ENDED'`)
	must(err)
	feed, err = repo.AlertFeed(ctx, 1)
	must(err)
	for _, item := range feed.Items {
		if item.Kind == "live" && item.Live {
			t.Fatal("ended room join enabled")
		}
	}
	_, err = pool.Exec(ctx, `UPDATE releases SET release_date=CURRENT_DATE WHERE id=1`)
	must(err)
	feed, err = repo.AlertFeed(ctx, 1)
	must(err)
	if len(feed.Items) != 3 {
		t.Fatal("scheduled release did not become available")
	}
	must(repo.ReadAlert(ctx, 1, "all"))
	feed, err = repo.AlertFeed(ctx, 1)
	must(err)
	if feed.Unread != 0 {
		t.Fatal("mark all failed")
	}
	must(repo.AlertPreferences(ctx, 1, false, false))
	feed, err = repo.AlertFeed(ctx, 1)
	must(err)
	if len(feed.Items) != 0 {
		t.Fatal("disabled preferences ignored")
	}
	must(repo.AlertPreferences(ctx, 1, true, true))
	_, err = pool.Exec(ctx, `DELETE FROM artist_follows WHERE user_id=1`)
	must(err)
	feed, err = repo.AlertFeed(ctx, 1)
	must(err)
	if len(feed.Items) != 0 {
		t.Fatal("unfollow did not remove alerts")
	}
}
