package repository

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
	"time"
)

// Uses an isolated schema, never existing application tables.
func TestPlaylistCollaborationDatabase(t *testing.T) {
	url := os.Getenv("PLAYLIST_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set PLAYLIST_TEST_DATABASE_URL for PostgreSQL integration test")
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
	_, err = pool.Exec(ctx, `CREATE SCHEMA playlist_collaboration_test;SET search_path TO playlist_collaboration_test;
 CREATE TABLE users(id BIGINT PRIMARY KEY,name TEXT NOT NULL);
 CREATE TABLE playlists(id BIGSERIAL PRIMARY KEY,user_id BIGINT REFERENCES users(id),name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',is_public BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE releases(id BIGINT PRIMARY KEY,is_published BOOLEAN,is_moderated BOOLEAN,release_date TIMESTAMPTZ);
 CREATE TABLE music(id INTEGER PRIMARY KEY,artist_id INTEGER,release_id INTEGER,track_number INTEGER,artist_name TEXT,song_title TEXT,genre TEXT,image_url TEXT,image_public_id TEXT,audio_url TEXT,audio_public_id TEXT,data_saver_audio_url TEXT,data_saver_audio_public_id TEXT,data_saver_source_audio_url TEXT,data_saver_source_audio_public_id TEXT,audio_key TEXT,likes INTEGER DEFAULT 0,loves INTEGER DEFAULT 0,rating FLOAT DEFAULT 0,date_posted TIMESTAMPTZ DEFAULT NOW(),is_moderated BOOLEAN DEFAULT FALSE);
 CREATE TABLE playlist_tracks(playlist_id BIGINT REFERENCES playlists(id),music_id INTEGER REFERENCES music(id),position INTEGER,added_at TIMESTAMPTZ DEFAULT NOW(),PRIMARY KEY(playlist_id,music_id));
 INSERT INTO users VALUES(1,'Owner'),(2,'Friend'),(3,'Stranger');
 INSERT INTO music(id,artist_id,artist_name,song_title,genre,audio_url) VALUES(1,1,'Artist','Song','Pop','audio');`)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, `DROP SCHEMA playlist_collaboration_test CASCADE`)
	migration, err := os.ReadFile("../../migrations/0047_playlist_collaboration.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if _, err = pool.Exec(ctx, string(migration)); err != nil {
			t.Fatal(err)
		}
	}
	r := NewPlaylistRepository(pool)
	p, err := r.Create(ctx, 1, "Friends", "", false)
	if err != nil {
		t.Fatal(err)
	}
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	denied := func(err error) {
		t.Helper()
		if !errors.Is(err, ErrPlaylistNotFound) {
			t.Fatalf("expected access denial, got %v", err)
		}
	}
	denied(r.SetCollaboration(ctx, p.ID, 2, true))
	must(r.SetCollaboration(ctx, p.ID, 1, true))
	_, err = r.GetAccessibleDetails(ctx, p.ID, 3)
	denied(err)
	denied(r.AddTrack(ctx, p.ID, 3, 1))
	must(r.CreatePlaylistInvite(ctx, p.ID, 1, "first", time.Now().Add(time.Hour)))
	id, err := r.JoinPlaylist(ctx, 2, "first")
	must(err)
	if id != p.ID {
		t.Fatal("wrong playlist")
	}
	_, err = r.JoinPlaylist(ctx, 2, "first")
	must(err)
	list, err := r.GetByUserID(ctx, 2)
	must(err)
	if len(list) != 1 {
		t.Fatal("joined playlist missing from library")
	}
	details, err := r.GetAccessibleDetails(ctx, p.ID, 2)
	must(err)
	if !details.CanAddTracks {
		t.Fatal("member cannot add")
	}
	must(r.AddTrack(ctx, p.ID, 2, 1))
	if err = r.AddTrack(ctx, p.ID, 2, 1); !errors.Is(err, ErrPlaylistTrackExists) {
		t.Fatal("duplicate accepted", err)
	}
	denied(r.RemoveTrack(ctx, p.ID, 2, 1))
	_, err = r.Update(ctx, p.ID, 2, "Changed", "", true)
	denied(err)
	denied(r.Delete(ctx, p.ID, 2))
	must(r.CreatePlaylistInvite(ctx, p.ID, 1, "second", time.Now().Add(time.Hour)))
	_, err = r.JoinPlaylist(ctx, 3, "first")
	if !errors.Is(err, ErrPlaylistInviteInvalid) {
		t.Fatal("old invite accepted", err)
	}
	must(r.CreatePlaylistInvite(ctx, p.ID, 1, "expired", time.Now().Add(-time.Hour)))
	_, err = r.JoinPlaylist(ctx, 3, "expired")
	if !errors.Is(err, ErrPlaylistInviteInvalid) {
		t.Fatal("expired invite accepted", err)
	}
	must(r.CreatePlaylistInvite(ctx, p.ID, 1, "third", time.Now().Add(time.Hour)))
	must(r.RemovePlaylistMember(ctx, p.ID, 1, 2))
	denied(r.AddTrack(ctx, p.ID, 2, 1))
	_, err = r.JoinPlaylist(ctx, 2, "third")
	if !errors.Is(err, ErrPlaylistInviteInvalid) {
		t.Fatal("removed member reused invite", err)
	}
	must(r.CreatePlaylistInvite(ctx, p.ID, 1, "fourth", time.Now().Add(time.Hour)))
	_, err = r.JoinPlaylist(ctx, 2, "fourth")
	must(err)
	must(r.LeavePlaylist(ctx, p.ID, 2))
	list, err = r.GetByUserID(ctx, 2)
	must(err)
	if len(list) != 0 {
		t.Fatal("left playlist remains in library")
	}
	_, err = r.JoinPlaylist(ctx, 2, "fourth")
	must(err)
	_, err = pool.Exec(ctx, `INSERT INTO users SELECT generate_series(4,54),'Capacity'`)
	must(err)
	_, err = pool.Exec(ctx, `INSERT INTO playlist_members(playlist_id,user_id) SELECT $1,generate_series(4,52)`, p.ID)
	must(err)
	_, err = r.JoinPlaylist(ctx, 54, "fourth")
	if !errors.Is(err, ErrPlaylistMemberLimit) {
		t.Fatal("member cap not enforced", err)
	}
	must(r.SetCollaboration(ctx, p.ID, 1, false))
	_, err = r.GetAccessibleDetails(ctx, p.ID, 2)
	denied(err)
	details, err = r.GetAccessibleDetails(ctx, p.ID, 1)
	must(err)
	if len(details.Tracks) != 1 {
		t.Fatal("stopping collaboration removed music")
	}
	list, err = r.GetByUserID(ctx, 2)
	must(err)
	if len(list) != 0 {
		t.Fatal("disabled collaboration remains in member library")
	}
	_, err = r.Update(ctx, p.ID, 1, "Public", "", true)
	must(err)
	details, err = r.GetAccessibleDetails(ctx, p.ID, 3)
	must(err)
	if details.CanAddTracks {
		t.Fatal("public viewer has editing access")
	}
	_, err = r.CollaborationState(ctx, p.ID, 3)
	denied(err)
}
