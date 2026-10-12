package repository

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"time"
)

var ErrTriviaInvalid = errors.New("invalid trivia request")
var ErrTriviaLimit = errors.New("you can create up to 20 challenges per day; join a friend or try again later")
var ErrTriviaUnavailable = errors.New("five public songs with distinct titles are needed for trivia")

type TriviaRepository struct{ DB *pgxpool.Pool }
type TriviaChoice struct {
	ID    int    `json:"id"`
	Title string `json:"title"`
}
type triviaQuestion struct {
	Correct int
	Choices []TriviaChoice
}
type TriviaResult struct {
	Round    int    `json:"round"`
	Correct  bool   `json:"correct"`
	Title    string `json:"correct_title"`
	Score    int    `json:"score"`
	Finished bool   `json:"finished"`
}
type TriviaPlayer struct {
	ID     int    `json:"id"`
	Name   string `json:"name"`
	Score  int    `json:"score"`
	Rounds int    `json:"rounds"`
}
type TriviaState struct {
	ID       string         `json:"id"`
	Mode     string         `json:"mode"`
	Round    int            `json:"round"`
	Score    int            `json:"score"`
	Finished bool           `json:"finished"`
	Choices  []TriviaChoice `json:"choices"`
	AudioURL string         `json:"audio_url,omitempty"`
	Deadline *time.Time     `json:"deadline"`
	Now      time.Time      `json:"server_time"`
	Expires  time.Time      `json:"expires_at"`
	Players  []TriviaPlayer `json:"players"`
}

func triviaToken() (string, error) {
	b := make([]byte, 16)
	_, err := rand.Read(b)
	return hex.EncodeToString(b), err
}
func triviaHash(code string) string {
	sum := sha256.Sum256([]byte(code))
	return hex.EncodeToString(sum[:])
}
func (r *TriviaRepository) Create(ctx context.Context, user int, mode string) (string, string, error) {
	if mode != "solo" && mode != "friends" {
		return "", "", ErrTriviaInvalid
	}
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, user); err != nil {
		return "", "", err
	}
	var count int
	if err = tx.QueryRow(ctx, `SELECT COUNT(*) FROM music_trivia_games WHERE host_user_id=$1 AND created_at>NOW()-INTERVAL '24 hours'`, user).Scan(&count); err != nil {
		return "", "", err
	}
	if count >= 20 {
		return "", "", ErrTriviaLimit
	}
	rows, err := tx.Query(ctx, `SELECT id,song_title FROM (SELECT DISTINCT ON (LOWER(BTRIM(m.song_title))) m.id,m.song_title FROM music m WHERE NOT m.is_moderated AND NULLIF(BTRIM(m.audio_url),'') IS NOT NULL AND NULLIF(BTRIM(m.song_title),'') IS NOT NULL AND (m.release_id IS NULL OR EXISTS(SELECT 1 FROM releases rel WHERE rel.id=m.release_id AND rel.is_published AND NOT rel.is_moderated AND (rel.release_date IS NULL OR rel.release_date<=NOW()))) ORDER BY LOWER(BTRIM(m.song_title)),m.id) songs ORDER BY random() LIMIT 24`)
	if err != nil {
		return "", "", err
	}
	choices := []TriviaChoice{}
	for rows.Next() {
		var c TriviaChoice
		if err = rows.Scan(&c.ID, &c.Title); err != nil {
			rows.Close()
			return "", "", err
		}
		choices = append(choices, c)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return "", "", err
	}
	if len(choices) < 5 {
		return "", "", ErrTriviaUnavailable
	}
	questions := []triviaQuestion{}
	for i := 0; i < 5; i++ {
		options := []TriviaChoice{}
		for j := 0; j < 4; j++ {
			options = append(options, choices[(i+j)%len(choices)])
		}
		var randomByte [1]byte
		if _, err = rand.Read(randomByte[:]); err != nil {
			return "", "", err
		}
		rotation := int(randomByte[0]) % 4
		options = append(options[rotation:], options[:rotation]...)
		questions = append(questions, triviaQuestion{Correct: choices[i].ID, Choices: options})
	}
	data, err := json.Marshal(questions)
	if err != nil {
		return "", "", err
	}
	id, err := triviaToken()
	if err != nil {
		return "", "", err
	}
	code, err := triviaToken()
	if err != nil {
		return "", "", err
	}
	_, err = tx.Exec(ctx, `DELETE FROM music_trivia_games WHERE expires_at<NOW()-INTERVAL '7 days'`)
	if err != nil {
		return "", "", err
	}
	_, err = tx.Exec(ctx, `INSERT INTO music_trivia_games(id,host_user_id,mode,invite_hash,questions) VALUES($1,$2,$3,$4,$5)`, id, user, mode, triviaHash(code), string(data))
	if err != nil {
		return "", "", err
	}
	_, err = tx.Exec(ctx, `INSERT INTO music_trivia_members(game_id,user_id) VALUES($1,$2)`, id, user)
	if err != nil {
		return "", "", err
	}
	return id, code, tx.Commit(ctx)
}
func (r *TriviaRepository) Join(ctx context.Context, user int, code string) (string, error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var id string
	err = tx.QueryRow(ctx, `SELECT id FROM music_trivia_games WHERE invite_hash=$1 AND mode='friends' AND expires_at>NOW() FOR UPDATE`, triviaHash(code)).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrPartyNotFound
	}
	if err != nil {
		return "", err
	}
	var count int
	var exists bool
	err = tx.QueryRow(ctx, `SELECT COUNT(*),COALESCE(BOOL_OR(user_id=$2),FALSE) FROM music_trivia_members WHERE game_id=$1`, id, user).Scan(&count, &exists)
	if err != nil {
		return "", err
	}
	if count >= 20 && !exists {
		return "", ErrPartyFull
	}
	_, err = tx.Exec(ctx, `INSERT INTO music_trivia_members(game_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, id, user)
	if err != nil {
		return "", err
	}
	return id, tx.Commit(ctx)
}

type triviaRow struct {
	mode         string
	questions    []triviaQuestion
	index, score int
	started      *time.Time
	now, expires time.Time
	answers      []TriviaResult
}

func triviaLock(ctx context.Context, tx pgx.Tx, id string, user int) (triviaRow, error) {
	var row triviaRow
	var q, a []byte
	err := tx.QueryRow(ctx, `SELECT g.mode,g.questions,g.expires_at,m.round_index,m.score,m.round_started_at,m.answers,clock_timestamp() FROM music_trivia_games g JOIN music_trivia_members m ON m.game_id=g.id WHERE g.id=$1 AND m.user_id=$2 AND g.expires_at>NOW() FOR UPDATE OF m`, id, user).Scan(&row.mode, &q, &row.expires, &row.index, &row.score, &row.started, &a, &row.now)
	if errors.Is(err, pgx.ErrNoRows) {
		return row, ErrPartyNotFound
	}
	if err != nil {
		return row, err
	}
	if err = json.Unmarshal(q, &row.questions); err != nil {
		return row, err
	}
	err = json.Unmarshal(a, &row.answers)
	return row, err
}
func triviaAudio(ctx context.Context, tx pgx.Tx, track int) (string, error) {
	var uri string
	err := tx.QueryRow(ctx, `SELECT m.audio_url FROM music m WHERE m.id=$1 AND NOT m.is_moderated AND NULLIF(BTRIM(m.audio_url),'') IS NOT NULL AND (m.release_id IS NULL OR EXISTS(SELECT 1 FROM releases r WHERE r.id=m.release_id AND r.is_published AND NOT r.is_moderated AND (r.release_date IS NULL OR r.release_date<=NOW())))`, track).Scan(&uri)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrPartyTrackUnavailable
	}
	return uri, err
}
func (r *TriviaRepository) State(ctx context.Context, id string, user int, start bool) (TriviaState, error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return TriviaState{}, err
	}
	defer tx.Rollback(ctx)
	row, err := triviaLock(ctx, tx, id, user)
	if err != nil {
		return TriviaState{}, err
	}
	result := TriviaState{ID: id, Mode: row.mode, Round: row.index + 1, Score: row.score, Finished: row.index >= 5, Now: row.now, Expires: row.expires, Choices: []TriviaChoice{}, Players: []TriviaPlayer{}}
	if !result.Finished {
		q := row.questions[row.index]
		for _, option := range q.Choices {
			if _, e := triviaAudio(ctx, tx, option.ID); e != nil {
				return result, e
			}
		}
		uri, e := triviaAudio(ctx, tx, q.Correct)
		if e != nil {
			return result, e
		}
		result.Choices = q.Choices
		if start && row.started == nil {
			row.started = &row.now
			_, err = tx.Exec(ctx, `UPDATE music_trivia_members SET round_started_at=$3 WHERE game_id=$1 AND user_id=$2`, id, user, row.now)
			if err != nil {
				return result, err
			}
		}
		if row.started != nil {
			deadline := row.started.Add(time.Minute)
			result.Deadline = &deadline
			result.AudioURL = uri
		}
	}
	rows, err := tx.Query(ctx, `SELECT u.id,u.name,m.score,m.round_index FROM music_trivia_members m JOIN users u ON u.id=m.user_id WHERE m.game_id=$1 ORDER BY m.score DESC,m.round_index DESC,LOWER(u.name),u.id`, id)
	if err != nil {
		return result, err
	}
	for rows.Next() {
		var player TriviaPlayer
		if err = rows.Scan(&player.ID, &player.Name, &player.Score, &player.Rounds); err != nil {
			rows.Close()
			return result, err
		}
		result.Players = append(result.Players, player)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return result, err
	}
	return result, tx.Commit(ctx)
}
func (r *TriviaRepository) Answer(ctx context.Context, id string, user, round, choice int) (TriviaResult, error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return TriviaResult{}, err
	}
	defer tx.Rollback(ctx)
	row, err := triviaLock(ctx, tx, id, user)
	if err != nil {
		return TriviaResult{}, err
	}
	if round >= 1 && round <= len(row.answers) {
		return row.answers[round-1], nil
	}
	if round != row.index+1 || row.index >= 5 || row.started == nil {
		return TriviaResult{}, ErrTriviaInvalid
	}
	q := row.questions[row.index]
	valid := choice == 0
	title := ""
	for _, item := range q.Choices {
		if item.ID == choice {
			valid = true
		}
		if item.ID == q.Correct {
			title = item.Title
		}
	}
	if !valid {
		return TriviaResult{}, ErrTriviaInvalid
	}
	correct := choice == q.Correct && row.now.Before(row.started.Add(time.Minute))
	if choice != 0 {
		if _, err = triviaAudio(ctx, tx, q.Correct); err != nil {
			return TriviaResult{}, err
		}
	}
	score := row.score
	if correct {
		score += 100
	}
	result := TriviaResult{Round: round, Correct: correct, Title: title, Score: score, Finished: round == 5}
	row.answers = append(row.answers, result)
	data, err := json.Marshal(row.answers)
	if err != nil {
		return result, err
	}
	_, err = tx.Exec(ctx, `UPDATE music_trivia_members SET round_index=round_index+1,score=$3,answers=$4,round_started_at=NULL WHERE game_id=$1 AND user_id=$2`, id, user, score, string(data))
	if err != nil {
		return result, err
	}
	return result, tx.Commit(ctx)
}
