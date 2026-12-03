package repository

import (
	"context"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Uses an isolated schema, never modifying existing application tables.
func TestDataSaverDatabaseMigrationTriggerAndInvalidation(t *testing.T) {
	url := os.Getenv("DATA_SAVER_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set DATA_SAVER_TEST_DATABASE_URL for PostgreSQL integration test")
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

	_, err = pool.Exec(ctx, `
		CREATE SCHEMA IF NOT EXISTS data_saver_test;
		SET search_path TO data_saver_test;
		DROP TABLE IF EXISTS music_media_cleanup, music, releases CASCADE;
		CREATE TABLE releases (
			id INTEGER PRIMARY KEY,
			is_published BOOLEAN,
			is_moderated BOOLEAN,
			release_date TIMESTAMPTZ
		);
		CREATE TABLE music_media_cleanup (
			id BIGSERIAL PRIMARY KEY,
			object_key TEXT NOT NULL UNIQUE,
			resource_type TEXT NOT NULL DEFAULT 'video',
			next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);
		CREATE TABLE music (
			id INTEGER PRIMARY KEY,
			artist_id INTEGER,
			release_id INTEGER,
			track_number INTEGER,
			artist_name TEXT NOT NULL DEFAULT '',
			song_title TEXT NOT NULL DEFAULT '',
			genre TEXT NOT NULL DEFAULT '',
			image_url TEXT NOT NULL DEFAULT '',
			image_public_id TEXT NOT NULL DEFAULT '',
			audio_url TEXT NOT NULL DEFAULT '',
			audio_public_id TEXT NOT NULL DEFAULT '',
			audio_key TEXT NOT NULL DEFAULT '',
			likes INTEGER NOT NULL DEFAULT 0,
			loves INTEGER NOT NULL DEFAULT 0,
			rating FLOAT NOT NULL DEFAULT 0,
			date_posted TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			is_moderated BOOLEAN NOT NULL DEFAULT FALSE
		);
		INSERT INTO music (id, artist_id, artist_name, song_title, genre, audio_url, audio_public_id)
		VALUES
			(1, 10, 'Artist', 'Track One', 'Afrobeat', 'https://media.salemx.com.ng/SalemX%20Public/music/audio/v1.mp3', 'music/audio/v1.mp3'),
			(2, 10, 'Artist', 'Track Two', 'Afrobeat', 'https://media.salemx.com.ng/SalemX%20Public/music/audio/v2.mp3', 'music/audio/v2.mp3');
	`)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_, _ = pool.Exec(ctx, `SET search_path TO "$user", public`)
		_, _ = pool.Exec(ctx, `DROP SCHEMA IF EXISTS data_saver_test CASCADE`)
	}()

	upSQL, err := os.ReadFile("../../migrations/0068_music_data_saver_audio.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, string(upSQL)); err != nil {
		t.Fatal(err)
	}

	dsRepo := NewDataSaverRepository(pool)
	musicRepo := NewMusicRepository(pool)

	candidates, err := dsRepo.ListCandidateTracks(ctx, 0, 10, false)
	if err != nil {
		t.Fatal(err)
	}
	if len(candidates) != 2 {
		t.Fatalf("expected 2 initial candidates, got %d", len(candidates))
	}

	applied, superseded, err := dsRepo.SaveVariant(ctx, DataSaverVariantUpdate{
		TrackID:                 1,
		SourceAudioURL:          "https://media.salemx.com.ng/SalemX%20Public/music/audio/v1.mp3",
		SourceAudioPublicID:     "music/audio/v1.mp3",
		DataSaverAudioURL:       "https://media.salemx.com.ng/SalemX%20Public/music/data-saver/v1.m4a",
		DataSaverAudioPublicID:  "music/data-saver/v1.m4a",
		Status:                  "ready",
		AudioSizeBytes:          4000000,
		DataSaverAudioSizeBytes: 1500000,
	})
	if err != nil || !applied || superseded != "" {
		t.Fatalf("SaveVariant unexpected: applied=%v superseded=%q err=%v", applied, superseded, err)
	}

	track, err := musicRepo.GetPublicByID(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	if track.DataSaverAudioURL != "https://media.salemx.com.ng/SalemX%20Public/music/data-saver/v1.m4a" {
		t.Fatalf("expected DataSaverAudioURL to be returned, got %q", track.DataSaverAudioURL)
	}

	// Simulate an artist replacing the original audio file: trigger must invalidate Data Saver & queue cleanup.
	if _, err := pool.Exec(ctx, `
		UPDATE music
		SET audio_url = 'https://media.salemx.com.ng/SalemX%20Public/music/audio/v1-new.mp3',
		    audio_public_id = 'music/audio/v1-new.mp3'
		WHERE id = 1
	`); err != nil {
		t.Fatal(err)
	}

	trackAfterReplace, err := musicRepo.GetPublicByID(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	if trackAfterReplace.DataSaverAudioURL != "" {
		t.Fatalf("expected stale DataSaverAudioURL cleared after audio replacement, got %q", trackAfterReplace.DataSaverAudioURL)
	}

	var cleanupKey string
	if err := pool.QueryRow(ctx, `SELECT object_key FROM music_media_cleanup WHERE object_key = 'music/data-saver/v1.m4a'`).Scan(&cleanupKey); err != nil {
		t.Fatalf("expected replaced data saver asset queued in music_media_cleanup: %v", err)
	}

	// Optimistic SaveVariant with stale source snapshot must be rejected cleanly.
	appliedStale, _, err := dsRepo.SaveVariant(ctx, DataSaverVariantUpdate{
		TrackID:             1,
		SourceAudioURL:      "https://media.salemx.com.ng/SalemX%20Public/music/audio/v1.mp3",
		SourceAudioPublicID: "music/audio/v1.mp3",
		DataSaverAudioURL:   "https://media.salemx.com.ng/SalemX%20Public/music/data-saver/v1-stale.m4a",
		Status:              "ready",
	})
	if err != nil || appliedStale {
		t.Fatalf("expected stale SaveVariant to be rejected, applied=%v err=%v", appliedStale, err)
	}
}
