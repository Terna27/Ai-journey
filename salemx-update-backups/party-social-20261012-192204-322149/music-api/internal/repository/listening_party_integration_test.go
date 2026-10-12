package repository

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5/pgxpool"
	"music-api/internal/models"
	"os"
	"testing"
)

func TestListeningPartyDatabase(t *testing.T) {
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
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	want := func(err, target error) {
		t.Helper()
		if !errors.Is(err, target) {
			t.Fatalf("want %v got %v", target, err)
		}
	}
	_, err = pool.Exec(ctx, `CREATE SCHEMA listening_party_test;SET search_path TO listening_party_test;
 CREATE TABLE users(id BIGINT PRIMARY KEY,name TEXT NOT NULL);
 CREATE TABLE releases(id INTEGER PRIMARY KEY,is_published BOOLEAN,is_moderated BOOLEAN,release_date TIMESTAMPTZ);
 CREATE TABLE music(id INTEGER PRIMARY KEY,artist_id INTEGER,release_id INTEGER,track_number INTEGER,artist_name TEXT,song_title TEXT,genre TEXT,image_url TEXT,image_public_id TEXT,audio_url TEXT,audio_public_id TEXT,audio_key TEXT,likes INTEGER DEFAULT 0,loves INTEGER DEFAULT 0,rating FLOAT DEFAULT 0,date_posted TIMESTAMPTZ DEFAULT NOW(),is_moderated BOOLEAN DEFAULT FALSE);
 INSERT INTO users SELECT generate_series(1,30),'Listener';
 INSERT INTO releases VALUES(1,FALSE,FALSE,NULL),(2,TRUE,FALSE,NOW()+INTERVAL '1 day'),(3,TRUE,TRUE,NULL);
 INSERT INTO music(id,artist_id,artist_name,song_title,genre,audio_url,release_id,is_moderated) VALUES(1,1,'Artist','First','Pop','audio-1',NULL,FALSE),(2,1,'Artist','Second','Pop','audio-2',NULL,FALSE),(3,1,'Artist','Draft','Pop','audio-3',1,FALSE),(4,1,'Artist','Future','Pop','audio-4',2,FALSE),(5,1,'Artist','Hidden release','Pop','audio-5',3,FALSE),(6,1,'Artist','Hidden track','Pop','audio-6',NULL,TRUE),(7,1,'Artist','Empty audio','Pop',' ',NULL,FALSE);`)
	must(err)
	defer pool.Exec(ctx, `DROP SCHEMA listening_party_test CASCADE`)
	_, err = pool.Exec(ctx, `CREATE TABLE listening_parties(code TEXT PRIMARY KEY,state JSONB NOT NULL,expires_at TIMESTAMPTZ);INSERT INTO listening_parties VALUES('legacy-room','{}',NOW());`)
	must(err)
	migration, err := os.ReadFile("../../migrations/0048_listening_parties.up.sql")
	must(err)
	for i := 0; i < 2; i++ {
		_, err = pool.Exec(ctx, string(migration))
		must(err)
	}
	var legacyCode string
	must(pool.QueryRow(ctx, `SELECT code FROM listening_parties_legacy`).Scan(&legacyCode))
	if legacyCode != "legacy-room" { t.Fatal("legacy room was not preserved") }
	r := NewListeningPartyRepository(pool)
	for _, id := range []int32{3, 4, 5, 6, 7} {
		want(r.Create(ctx, 1, "hidden", "Test", "hidden-code", []int32{id}), ErrPartyTrackUnavailable)
	}
	must(r.Create(ctx, 1, "room", "Friends", "first", []int32{1, 2}))
	want(r.Create(ctx, 1, "other", "Another", "other", []int32{1}), ErrPartyConflict)
	_, err = r.Snapshot(ctx, "room", 3)
	want(err, ErrPartyNotFound)
	_, err = r.Join(ctx, 2, "wrong")
	want(err, ErrPartyNotFound)
	id, err := r.Join(ctx, 2, "first")
	must(err)
	if id != "room" {
		t.Fatal("wrong room")
	}
	_, err = r.Join(ctx, 2, "first")
	must(err)
	snapshot := func(user int) models.ListeningParty {
		t.Helper()
		s, err := r.Snapshot(ctx, "room", user)
		must(err)
		return s
	}
	s := snapshot(1)
	if s.IsPlaying || len(s.Members) != 2 || len(s.Queue) != 2 {
		t.Fatal("initial state wrong", s)
	}
	want(r.Control(ctx, "room", 2, models.PartyControl{Kind: "play", Revision: s.Revision}), ErrPartyForbidden)
	must(r.Control(ctx, "room", 1, models.PartyControl{Kind: "play", Revision: s.Revision}))
	want(r.Control(ctx, "room", 1, models.PartyControl{Kind: "pause", Revision: s.Revision}), ErrPartyConflict)
	_, err = pool.Exec(ctx, `UPDATE listening_parties SET sampled_at=NOW()-INTERVAL '2 seconds' WHERE id='room'`)
	must(err)
	s = snapshot(2)
	if !s.IsPlaying || s.PositionMS < 1900 {
		t.Fatal("server did not advance timeline", s)
	}
	must(r.Control(ctx, "room", 1, models.PartyControl{Kind: "pause", Revision: s.Revision}))
	s = snapshot(1)
	if s.IsPlaying {
		t.Fatal("not paused")
	}
	must(r.Control(ctx, "room", 1, models.PartyControl{Kind: "seek", Revision: s.Revision, PositionMS: 10000}))
	s = snapshot(2)
	if s.PositionMS != 10000 {
		t.Fatal("seek did not synchronize", s.PositionMS)
	}
	must(r.Control(ctx, "room", 1, models.PartyControl{Kind: "next", Revision: s.Revision}))
	s = snapshot(1)
	if s.CurrentIndex != 1 || s.PositionMS != 0 {
		t.Fatal("next failed")
	}
	must(r.Control(ctx, "room", 1, models.PartyControl{Kind: "select", Revision: s.Revision, Index: 0}))
	s = snapshot(1)
	_, err = pool.Exec(ctx, `UPDATE listening_parties SET host_seen_at=NOW()-INTERVAL '1 minute',sampled_at=NOW()-INTERVAL '1 minute' WHERE id='room'`)
	must(err)
	s = snapshot(2)
	if s.IsPlaying || s.HostConnected || s.PositionMS < 19000 || s.PositionMS > 21000 {
		t.Fatal("host lease did not freeze timeline", s)
	}
	s = snapshot(1)
	if s.IsPlaying || !s.HostConnected {
		t.Fatal("host reconnect should remain paused")
	}
	r = NewListeningPartyRepository(pool)
	s = snapshot(2)
	if len(s.Queue) != 2 {
		t.Fatal("state lost across repository restart")
	}
	must(r.Event(ctx, "room", 2, "chat", "Hello friends"))
	want(r.Event(ctx, "room", 2, "reaction", "love"), ErrPartyRateLimit)
	_, err = pool.Exec(ctx, `UPDATE listening_party_members SET last_event_at=NOW()-INTERVAL '2 seconds' WHERE party_id='room' AND user_id=2`)
	must(err)
	must(r.Event(ctx, "room", 2, "reaction", "fire"))
	s = snapshot(1)
	if len(s.Events) != 2 || s.Events[0].Body != "Hello friends" || s.Events[1].Kind != "reaction" {
		t.Fatal("event order wrong")
	}
	want(r.Invite(ctx, "room", 2, "guest-code"), ErrPartyForbidden)
	must(r.Invite(ctx, "room", 1, "second"))
	_, err = r.Join(ctx, 3, "first")
	want(err, ErrPartyNotFound)
	_, err = r.Join(ctx, 3, "second")
	must(err)
	must(r.Leave(ctx, "room", 3))
	_, err = r.Snapshot(ctx, "room", 3)
	want(err, ErrPartyNotFound)
	for user := 3; user <= 25; user++ {
		_, err = r.Join(ctx, user, "second")
		must(err)
	}
	_, err = r.Join(ctx, 26, "second")
	want(err, ErrPartyFull)
	_, err = pool.Exec(ctx, `UPDATE listening_party_members SET last_seen_at=NOW()-INTERVAL '3 minutes' WHERE party_id='room' AND user_id=3`)
	must(err)
	_, err = r.Join(ctx, 26, "second")
	must(err)
	_, err = r.Join(ctx, 3, "second")
	want(err, ErrPartyFull)
	_, err = pool.Exec(ctx, `UPDATE music SET is_moderated=TRUE WHERE id=1`)
	must(err)
	_, err = r.Snapshot(ctx, "room", 2)
	want(err, ErrPartyTrackUnavailable)
	_, err = pool.Exec(ctx, `UPDATE music SET is_moderated=FALSE WHERE id=1`)
	must(err)
	must(r.Leave(ctx, "room", 1))
	_, err = r.Snapshot(ctx, "room", 2)
	want(err, ErrPartyNotFound)
	_, err = r.Join(ctx, 2, "second")
	want(err, ErrPartyNotFound)
	must(r.Create(ctx, 1, "new-room", "Again", "new", []int32{1}))
	_, err = pool.Exec(ctx, `UPDATE listening_parties SET expires_at=NOW()-INTERVAL '1 second' WHERE id='new-room'`)
	must(err)
	_, err = r.Join(ctx, 2, "new")
	want(err, ErrPartyNotFound)
}
