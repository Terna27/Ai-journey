package repository

import (
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
	"time"
)

func TestPodcastMonthlyDiscoveryAndDeletion(t *testing.T) {
	url := os.Getenv("PARTY_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("database fixture not configured")
	}
	ctx := context.Background()
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	schema := fmt.Sprintf("podcast_discovery_%d", time.Now().UnixNano())
	if _, err = db.Exec(ctx, `CREATE SCHEMA `+schema+`;SET search_path TO `+schema); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(ctx, `DROP SCHEMA `+schema+` CASCADE`)
	_, err = db.Exec(ctx, `CREATE TABLE podcasts(id BIGINT PRIMARY KEY,owner_user_id INT NOT NULL,title TEXT NOT NULL,slug TEXT NOT NULL,description TEXT DEFAULT '',category TEXT DEFAULT '',artwork_url TEXT DEFAULT '',artwork_public_id TEXT DEFAULT '',status TEXT DEFAULT 'PUBLISHED',is_explicit BOOLEAN DEFAULT false,published_at TIMESTAMPTZ DEFAULT now(),created_at TIMESTAMPTZ DEFAULT now(),updated_at TIMESTAMPTZ DEFAULT now(),is_moderated BOOLEAN DEFAULT false);
 CREATE TABLE podcast_episodes(id BIGINT PRIMARY KEY,podcast_id BIGINT REFERENCES podcasts(id) ON DELETE CASCADE);
 CREATE TABLE podcast_live_sessions(id TEXT PRIMARY KEY,episode_id BIGINT REFERENCES podcast_episodes(id) ON DELETE CASCADE,status TEXT,recording_status TEXT);
 INSERT INTO podcasts(id,owner_user_id,title,slug,status,is_moderated) VALUES (1,10,'Leader','leader','PUBLISHED',false),(2,10,'Second','second','PUBLISHED',false),(3,10,'Draft','draft','DRAFT',false),(4,10,'Hidden','hidden','PUBLISHED',true);
 INSERT INTO podcast_episodes VALUES(11,1),(12,2);`)
	if err != nil {
		t.Fatal(err)
	}
	sql, err := os.ReadFile("../../migrations/0056_podcast_monthly_visits.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(sql)); err != nil {
		t.Fatal(err)
	}
	repo := NewPodcastRepository(db)
	for _, visit := range []struct {
		id int64
		v  string
	}{{1, "a"}, {1, "a"}, {1, "b"}, {2, "a"}, {3, "a"}, {4, "a"}} {
		if err = repo.RecordPodcastVisit(ctx, visit.id, visit.v); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = db.Exec(ctx, `INSERT INTO podcast_visits VALUES (2,'old',date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'-interval '1 day',0)`); err != nil {
		t.Fatal(err)
	}
	items, err := repo.MonthlyPodcasts(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 2 || items[0].Podcast.ID != 1 || items[0].MonthlyVisits != 2 || items[1].MonthlyVisits != 1 {
		t.Fatalf("ranking/dedup/month/moderation: %#v", items)
	}
	if err = repo.DeletePodcast(ctx, 1, 99); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("other owner deletion: %v", err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO podcast_live_sessions VALUES('live',11,'LIVE','NONE')`); err != nil {
		t.Fatal(err)
	}
	if err = repo.DeletePodcast(ctx, 1, 10); !errors.Is(err, ErrPodcastBusy) {
		t.Fatalf("live deletion: %v", err)
	}
	if err = repo.DeleteEpisode(ctx, 11, 10); !errors.Is(err, ErrPodcastBusy) {
		t.Fatalf("live episode deletion: %v", err)
	}
	if _, err = db.Exec(ctx, `UPDATE podcast_live_sessions SET status='ENDED',recording_status='PROCESSING'`); err != nil {
		t.Fatal(err)
	}
	if err = repo.DeletePodcast(ctx, 1, 10); !errors.Is(err, ErrPodcastBusy) {
		t.Fatalf("processing deletion: %v", err)
	}
	if _, err = db.Exec(ctx, `UPDATE podcast_live_sessions SET recording_status='READY'`); err != nil {
		t.Fatal(err)
	}
	if err = repo.DeletePodcast(ctx, 1, 10); err != nil {
		t.Fatal(err)
	}
	var count int
	if err = db.QueryRow(ctx, `SELECT (SELECT count(*) FROM podcast_visits WHERE podcast_id=1)+(SELECT count(*) FROM podcast_episodes WHERE podcast_id=1)+(SELECT count(*) FROM podcast_live_sessions)`).Scan(&count); err != nil || count != 0 {
		t.Fatalf("cascade cleanup count=%d err=%v", count, err)
	}
	if err = repo.DeletePodcast(ctx, 3, 10); err != nil {
		t.Fatalf("draft deletion: %v", err)
	}
}
