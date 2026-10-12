package repository

import (
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
)

func TestMusicTriviaDatabase(t *testing.T) {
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
	config.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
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
	_, err = pool.Exec(ctx, `CREATE SCHEMA trivia_test;SET search_path TO trivia_test;CREATE TABLE users(id BIGINT PRIMARY KEY,name TEXT);INSERT INTO users SELECT generate_series(1,30),'Player';CREATE TABLE releases(id INTEGER PRIMARY KEY,is_published BOOLEAN,is_moderated BOOLEAN,release_date TIMESTAMPTZ);CREATE TABLE music(id INTEGER PRIMARY KEY,song_title TEXT,audio_url TEXT,is_moderated BOOLEAN,release_id INTEGER);INSERT INTO music SELECT generate_series(1,6),'Song '||generate_series(1,6),'audio-'||generate_series(1,6),FALSE,NULL;INSERT INTO music VALUES(7,'Hidden','hidden',TRUE,NULL);`)
	must(err)
	defer pool.Exec(ctx, `DROP SCHEMA trivia_test CASCADE`)
	migration, err := os.ReadFile("../../migrations/0053_music_trivia.up.sql")
	must(err)
	for i := 0; i < 2; i++ {
		_, err = pool.Exec(ctx, string(migration))
		must(err)
	}
	repo := &TriviaRepository{DB: pool}
	id, code, err := repo.Create(ctx, 1, "friends")
	must(err)
	_, err = repo.Join(ctx, 2, code)
	must(err)
	_, err = repo.Join(ctx, 2, code)
	must(err)
	_, err = repo.State(ctx, id, 3, false)
	if err != ErrPartyNotFound {
		t.Fatal("nonmember saw quiz", err)
	}
	state, err := repo.State(ctx, id, 1, false)
	must(err)
	if state.AudioURL != "" || state.Deadline != nil || len(state.Choices) != 4 {
		t.Fatal("preview leaked before start")
	}
	encoded, err := json.Marshal(state)
	must(err)
	var masked map[string]any
	must(json.Unmarshal(encoded, &masked))
	if _, ok := masked["Correct"]; ok {
		t.Fatal("correct answer leaked")
	}
	var raw []byte
	must(pool.QueryRow(ctx, `SELECT questions FROM music_trivia_games WHERE id=$1`, id).Scan(&raw))
	var questions []triviaQuestion
	must(json.Unmarshal(raw, &questions))
	for _, q := range questions {
		if q.Correct == 7 {
			t.Fatal("hidden track selected")
		}
		for _, choice := range q.Choices {
			if choice.ID == 7 {
				t.Fatal("hidden choice selected")
			}
		}
	}
	_, err = repo.Answer(ctx, id, 1, 1, questions[0].Correct)
	if err != ErrTriviaInvalid {
		t.Fatal("answer before start allowed")
	}
	state, err = repo.State(ctx, id, 1, true)
	must(err)
	deadline := *state.Deadline
	again, err := repo.State(ctx, id, 1, true)
	must(err)
	if !deadline.Equal(*again.Deadline) {
		t.Fatal("replay reset deadline")
	}
	answer, err := repo.Answer(ctx, id, 1, 1, questions[0].Correct)
	must(err)
	if !answer.Correct || answer.Score != 100 {
		t.Fatal("score wrong", answer)
	}
	duplicate, err := repo.Answer(ctx, id, 1, 1, 0)
	must(err)
	if duplicate.Score != 100 {
		t.Fatal("duplicate changed score")
	}
	state, err = repo.State(ctx, id, 2, true)
	must(err)
	if state.Round != 1 {
		t.Fatal("friend progress was shared")
	}
	_, err = pool.Exec(ctx, `UPDATE music_trivia_members SET round_started_at=NOW()-INTERVAL '2 minutes' WHERE game_id=$1 AND user_id=2`, id)
	must(err)
	answer, err = repo.Answer(ctx, id, 2, 1, questions[0].Correct)
	must(err)
	if answer.Correct || answer.Score != 0 {
		t.Fatal("late answer awarded points")
	}
	for round := 2; round <= 5; round++ {
		_, err = repo.State(ctx, id, 1, true)
		must(err)
		answer, err = repo.Answer(ctx, id, 1, round, questions[round-1].Correct)
		must(err)
	}
	if !answer.Finished || answer.Score != 500 {
		t.Fatal("completion wrong")
	}
	state, err = repo.State(ctx, id, 1, false)
	must(err)
	if !state.Finished || state.AudioURL != "" || state.Players[0].Score != 500 {
		t.Fatal("leaderboard wrong")
	}
	soloID, soloCode, err := repo.Create(ctx, 3, "solo")
	must(err)
	_, err = repo.Join(ctx, 4, soloCode)
	if err != ErrPartyNotFound {
		t.Fatal("solo could be joined")
	}
	_, err = pool.Exec(ctx, `UPDATE music_trivia_games SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1`, soloID)
	must(err)
	_, err = repo.State(ctx, soloID, 3, false)
	if err != ErrPartyNotFound {
		t.Fatal("expired quiz accessible")
	}
}
