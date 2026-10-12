package repository

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
	"time"
)

func TestListeningRecapDatabase(t *testing.T) {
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
	_, err = pool.Exec(ctx, `CREATE SCHEMA recap_test;SET search_path TO recap_test;
CREATE TABLE music(id INTEGER PRIMARY KEY,artist_id INTEGER,song_title TEXT,artist_name TEXT,image_url TEXT,genre TEXT,is_moderated BOOLEAN,release_id INTEGER);
CREATE TABLE releases(id INTEGER PRIMARY KEY,is_published BOOLEAN,is_moderated BOOLEAN,release_date TIMESTAMPTZ);
CREATE TABLE playback_sessions(user_id INTEGER,music_id INTEGER,listened_ms BIGINT,started_at TIMESTAMPTZ);
INSERT INTO music VALUES(1,10,'First','Artist One','',' Afrobeat ',FALSE,NULL),(2,20,'Second','Artist Two','','afrobeat',FALSE,NULL),(3,30,'Hidden','Secret artist','','Secret',TRUE,NULL),(4,40,'Draft','Draft artist','','Draft',FALSE,1);
INSERT INTO releases VALUES(1,FALSE,FALSE,NULL);
INSERT INTO playback_sessions VALUES(1,1,60000,'2026-09-30 23:30:00+00'),(1,2,120000,'2026-10-15 12:00:00+00'),(1,2,30000,'2026-10-16 12:00:00+00'),(1,3,40000,'2026-10-16 12:00:00+00'),(1,4,10000,'2026-10-16 12:00:00+00'),(2,1,999999,'2026-10-15 12:00:00+00'),(1,1,999999,'2026-10-31 23:00:00+00'),(1,1,999999,'2026-09-30 22:59:59+00'),(1,1,0,'2026-10-15 12:00:00+00');`)
	must(err)
	defer pool.Exec(ctx, `DROP SCHEMA recap_test CASCADE`)
	zone, err := time.LoadLocation("Africa/Lagos")
	must(err)
	start := time.Date(2026, 10, 1, 0, 0, 0, 0, zone)
	repo := &PlaybackRepository{DB: pool}
	result, err := repo.ListeningRecap(ctx, 1, start, start.AddDate(0, 1, 0))
	must(err)
	if result.ListenedMS != 260000 || result.Sessions != 5 || result.Songs != 4 {
		t.Fatal("totals or privacy wrong", result)
	}
	if len(result.TopSongs) != 2 || result.TopSongs[0].ID != 2 || result.TopSongs[0].ListenedMS != 150000 || result.TopSongs[0].Plays != 2 {
		t.Fatal("ranking wrong", result.TopSongs)
	}
	if len(result.TopArtists) != 2 || result.TopArtists[0].Label != "Artist Two" {
		t.Fatal(result.TopArtists)
	}
	if len(result.TopGenres) != 1 || result.TopGenres[0].Label != "afrobeat" || result.TopGenres[0].ListenedMS != 210000 {
		t.Fatal(result.TopGenres)
	}
	result, err = repo.ListeningRecap(ctx, 99, start, start.AddDate(0, 1, 0))
	must(err)
	if result.ListenedMS != 0 || result.TopSongs == nil || len(result.TopSongs) > 0 {
		t.Fatal("empty recap wrong", result)
	}
}
