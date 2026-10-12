package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"music-api/internal/models"
	"strings"
	"time"
)

var ErrPartyNotFound = errors.New("party is unavailable or has ended")
var ErrPartyForbidden = errors.New("only the host can control this party")
var ErrPartyConflict = errors.New("party changed; refresh and try again")
var ErrPartyFull = errors.New("party has reached its 25 listener limit")
var ErrPartyRateLimit = errors.New("wait a moment before sending again")
var ErrPartyTrackUnavailable = errors.New("a party track is no longer available")

const PartyMemberLimit = 25
const partyTracksSQL = `SELECT m.id,m.artist_id,m.release_id,m.track_number,m.artist_name,m.song_title,m.genre,COALESCE(m.image_url,''),COALESCE(m.image_public_id,''),COALESCE(m.audio_url,''),COALESCE(m.audio_public_id,''),COALESCE(m.audio_key,''),m.likes,m.loves,m.rating,m.date_posted FROM music m WHERE m.id=ANY($1::integer[]) AND NOT m.is_moderated AND NULLIF(BTRIM(m.audio_url),'') IS NOT NULL AND (m.release_id IS NULL OR EXISTS(SELECT 1 FROM releases r WHERE r.id=m.release_id AND r.is_published AND NOT r.is_moderated AND (r.release_date IS NULL OR r.release_date<=NOW()))) ORDER BY array_position($1::integer[],m.id)`

type ListeningPartyRepository struct{ DB *pgxpool.Pool }

func NewListeningPartyRepository(db *pgxpool.Pool) *ListeningPartyRepository {
	return &ListeningPartyRepository{DB: db}
}

type partyRow struct {
	id, title          string
	host               int
	ids                []int32
	index              int
	position, revision int64
	playing            bool
	sampled, seen, now time.Time
	expires            *time.Time
}

func (r *ListeningPartyRepository) begin(ctx context.Context) (pgx.Tx, error) { return r.DB.Begin(ctx) }
func partyLock(ctx context.Context, tx pgx.Tx, id string) (partyRow, error) {
	var p partyRow
	p.id = id
	err := tx.QueryRow(ctx, `SELECT title,host_user_id,queue_ids,current_index,position_ms,is_playing,revision,sampled_at,host_seen_at,expires_at,clock_timestamp() FROM listening_parties WHERE id=$1 AND ended_at IS NULL AND (expires_at IS NULL OR expires_at>NOW()) FOR UPDATE`, id).Scan(&p.title, &p.host, &p.ids, &p.index, &p.position, &p.playing, &p.revision, &p.sampled, &p.seen, &p.expires, &p.now)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrPartyNotFound
	}
	if err != nil {
		return p, err
	}
	// Persist a pause when the host lease expires, rather than letting guests drift indefinitely.
	if p.playing && p.now.Sub(p.seen) > 20*time.Second {
		cutoff := p.seen.Add(20 * time.Second)
		if cutoff.Before(p.sampled) {
			cutoff = p.sampled
		}
		p.position += max(int64(0), cutoff.Sub(p.sampled).Milliseconds())
		p.playing = false
		p.sampled = p.now
		p.revision++
		_, err = tx.Exec(ctx, `UPDATE listening_parties SET position_ms=$2,is_playing=FALSE,sampled_at=$3,revision=$4 WHERE id=$1`, id, p.position, p.sampled, p.revision)
	}
	return p, err
}
func partyMember(ctx context.Context, tx pgx.Tx, id string, user int) error {
	var member bool
	err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM listening_party_members WHERE party_id=$1 AND user_id=$2 AND last_seen_at>NOW()-INTERVAL '2 minutes')`, id, user).Scan(&member)
	if err != nil {
		return err
	}
	if !member {
		return ErrPartyNotFound
	}
	return nil
}
func partyTracks(ctx context.Context, tx pgx.Tx, ids []int32) ([]models.Music, error) {
	rows, err := tx.Query(ctx, partyTracksSQL, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	tracks := make([]models.Music, 0, len(ids))
	for rows.Next() {
		track, err := scanRecommendationMusic(rows)
		if err != nil {
			return nil, err
		}
		tracks = append(tracks, track)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	if len(tracks) != len(ids) {
		return nil, ErrPartyTrackUnavailable
	}
	return tracks, nil
}
func (r *ListeningPartyRepository) Create(ctx context.Context, host int, id, title, hash string, ids []int32, duration ...int) error {
	minutes := 360
	if len(duration) > 0 {
		minutes = duration[0]
	}
	if minutes != -1 && (minutes < 1 || minutes > 1440) {
		return ErrPartyConflict
	}
	tx, err := r.begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Serialize room creation per host; the unique index also guards concurrent instances.
	var user int
	if err = tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, host).Scan(&user); err != nil {
		return err
	}
	if _, err = partyTracks(ctx, tx, ids); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE listening_parties SET ended_at=NOW(),is_playing=FALSE WHERE host_user_id=$1 AND ended_at IS NULL AND expires_at<=NOW()`, host)
	if err != nil {
		return err
	}
	var active bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM listening_parties WHERE host_user_id=$1 AND ended_at IS NULL)`, host).Scan(&active)
	if err != nil {
		return err
	}
	if active {
		return ErrPartyConflict
	}
	// Retain at most seven days of closed/expired rooms and their cascading messages.
	if _, err = tx.Exec(ctx, `DELETE FROM listening_parties WHERE expires_at<NOW()-INTERVAL '7 days' OR ended_at<NOW()-INTERVAL '7 days'`); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO listening_parties(id,host_user_id,title,invite_hash,queue_ids,expires_at) VALUES($1,$2,$3,$4,$5,CASE WHEN $6::integer=-1 THEN NULL ELSE clock_timestamp()+($6::integer*INTERVAL '1 minute') END)`, id, host, title, hash, ids, minutes)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO listening_party_members(party_id,user_id) VALUES($1,$2)`, id, host)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (r *ListeningPartyRepository) Join(ctx context.Context, user int, hash string) (string, error) {
	tx, err := r.begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var id string
	err = tx.QueryRow(ctx, `SELECT id FROM listening_parties WHERE invite_hash=$1`, hash).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrPartyNotFound
	}
	if err != nil {
		return "", err
	}
	p, err := partyLock(ctx, tx, id)
	if err != nil {
		return "", err
	}
	var valid bool
	err = tx.QueryRow(ctx, `SELECT invite_hash=$2 FROM listening_parties WHERE id=$1`, id, hash).Scan(&valid)
	if err != nil {
		return "", err
	}
	if !valid {
		return "", ErrPartyNotFound
	}
	if _, err = partyTracks(ctx, tx, p.ids); err != nil {
		return "", err
	}
	var blocked bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM listening_parties, jsonb_array_elements_text(CASE WHEN jsonb_typeof(social->'banned')='array' THEN social->'banned' ELSE '[]'::jsonb END) b WHERE id=$1 AND b.value=$2)`, id, fmt.Sprint(user)).Scan(&blocked); err != nil {
		return "", err
	}
	if blocked {
		return "", ErrPartyNotFound
	}
	// Retire abandoned guest seats before admitting another listener.
	if _, err = tx.Exec(ctx, `DELETE FROM listening_party_members WHERE party_id=$1 AND user_id<>$2 AND last_seen_at<NOW()-INTERVAL '2 minutes'`, id, p.host); err != nil {
		return "", err
	}
	var exists bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM listening_party_members WHERE party_id=$1 AND user_id=$2)`, id, user).Scan(&exists)
	if err != nil {
		return "", err
	}
	if !exists {
		var count int
		err = tx.QueryRow(ctx, `SELECT COUNT(*) FROM listening_party_members WHERE party_id=$1 AND (user_id=$2 OR last_seen_at>NOW()-INTERVAL '2 minutes')`, id, p.host).Scan(&count)
		if err != nil {
			return "", err
		}
		if count >= PartyMemberLimit {
			return "", ErrPartyFull
		}
	}
	_, err = tx.Exec(ctx, `INSERT INTO listening_party_members(party_id,user_id) VALUES($1,$2) ON CONFLICT(party_id,user_id) DO UPDATE SET last_seen_at=NOW()`, id, user)
	if err != nil {
		return "", err
	}
	return id, tx.Commit(ctx)
}
func (r *ListeningPartyRepository) Snapshot(ctx context.Context, id string, user int) (models.ListeningParty, error) {
	tx, err := r.begin(ctx)
	if err != nil {
		return models.ListeningParty{}, err
	}
	defer tx.Rollback(ctx)
	p, err := partyLock(ctx, tx, id)
	if err != nil {
		return models.ListeningParty{}, err
	}
	if user != p.host {
		if err = partyMember(ctx, tx, id, user); err != nil {
			return models.ListeningParty{}, err
		}
	}
	// Membership heartbeats allow seats to recover after abandoned connections.
	_, err = tx.Exec(ctx, `UPDATE listening_party_members SET last_seen_at=NOW() WHERE party_id=$1 AND user_id=$2`, id, user)
	if err != nil {
		return models.ListeningParty{}, err
	}
	if user == p.host {
		_, err = tx.Exec(ctx, `UPDATE listening_parties SET host_seen_at=$2 WHERE id=$1`, id, p.now)
		p.seen = p.now
		if err != nil {
			return models.ListeningParty{}, err
		}
	}
	tracks, err := partyTracks(ctx, tx, p.ids)
	if err != nil {
		return models.ListeningParty{}, err
	}
	position := p.position
	if p.playing {
		position += max(int64(0), p.now.Sub(p.sampled).Milliseconds())
	}
	result := models.ListeningParty{ID: id, Title: p.title, HostUserID: p.host, Queue: tracks, CurrentIndex: p.index, PositionMS: position, IsPlaying: p.playing, Revision: p.revision, ServerTime: p.now, ExpiresAt: p.expires, HostConnected: p.now.Sub(p.seen) <= 20*time.Second, Members: []models.PartyMember{}, Events: []models.PartyEvent{}}
	rows, err := tx.Query(ctx, `SELECT u.id,u.name,u.id=$2 FROM listening_party_members m JOIN users u ON u.id=m.user_id WHERE m.party_id=$1 AND (m.user_id=$2 OR m.last_seen_at>NOW()-INTERVAL '2 minutes') ORDER BY 3 DESC,m.joined_at,u.id`, id, p.host)
	if err != nil {
		return result, err
	}
	for rows.Next() {
		var m models.PartyMember
		if err = rows.Scan(&m.UserID, &m.Name, &m.IsHost); err != nil {
			rows.Close()
			return result, err
		}
		result.Members = append(result.Members, m)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return result, err
	}
	rows, err = tx.Query(ctx, `SELECT e.id,e.user_id,u.name,e.kind,e.body,e.created_at,e.burst_count FROM ((SELECT * FROM listening_party_events WHERE party_id=$1 AND kind='chat' ORDER BY id DESC LIMIT 50) UNION ALL (SELECT * FROM listening_party_events WHERE party_id=$1 AND kind='reaction' ORDER BY id DESC LIMIT 24))e JOIN users u ON u.id=e.user_id ORDER BY e.id`, id)
	if err != nil {
		return result, err
	}
	for rows.Next() {
		var e models.PartyEvent
		if err = rows.Scan(&e.ID, &e.UserID, &e.Name, &e.Kind, &e.Body, &e.CreatedAt, &e.Count); err != nil {
			rows.Close()
			return result, err
		}
		result.Events = append(result.Events, e)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return result, err
	}
	var socialJSON []byte
	if err = tx.QueryRow(ctx, `SELECT social FROM listening_parties WHERE id=$1`, id).Scan(&socialJSON); err != nil {
		return result, err
	}
	var social PartySocial
	if err = json.Unmarshal(socialJSON, &social); err != nil {
		return result, err
	}
	if social.VoteRevision != p.revision {
		social.Votes = nil
	}
	activeMembers := map[int]bool{}
	for _, member := range result.Members {
		activeMembers[member.UserID] = true
	}
	activeVotes := []int{}
	for _, v := range social.Votes {
		if activeMembers[v] {
			activeVotes = append(activeVotes, v)
		}
	}
	social.Votes = activeVotes
	result.Social = social
	return result, tx.Commit(ctx)
}
func (r *ListeningPartyRepository) Control(ctx context.Context, id string, user int, c models.PartyControl) error {
	tx, err := r.begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	p, err := partyLock(ctx, tx, id)
	if err != nil {
		return err
	}
	if p.host != user {
		return ErrPartyForbidden
	}
	if c.Revision != p.revision {
		return ErrPartyConflict
	}
	if _, err = partyTracks(ctx, tx, p.ids); err != nil {
		return err
	}
	position := p.position
	if p.playing {
		position += max(int64(0), p.now.Sub(p.sampled).Milliseconds())
	}
	switch c.Kind {
	case "play":
		p.playing = true
	case "pause":
		p.playing = false
	case "seek":
		position = c.PositionMS
	case "select":
		if c.Index < 0 || c.Index >= len(p.ids) {
			return ErrPartyConflict
		}
		p.index = c.Index
		position = 0
		p.playing = true
	case "next":
		if p.index+1 < len(p.ids) {
			p.index++
			position = 0
		} else {
			p.playing = false
		}
	case "previous":
		if p.index > 0 {
			p.index--
		}
		position = 0
	default:
		return ErrPartyConflict
	}
	_, err = tx.Exec(ctx, `UPDATE listening_parties SET current_index=$2,position_ms=$3,is_playing=$4,revision=revision+1,sampled_at=$5,host_seen_at=$5 WHERE id=$1`, id, p.index, position, p.playing, p.now)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (r *ListeningPartyRepository) Invite(ctx context.Context, id string, user int, hash string) error {
	tx, err := r.begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	p, err := partyLock(ctx, tx, id)
	if err != nil {
		return err
	}
	if p.host != user {
		return ErrPartyForbidden
	}
	_, err = tx.Exec(ctx, `UPDATE listening_parties SET invite_hash=$2 WHERE id=$1`, id, hash)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (r *ListeningPartyRepository) Event(ctx context.Context, id string, user int, kind, body string) error {
	tx, err := r.begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = partyLock(ctx, tx, id); err != nil {
		return err
	}
	if err = partyMember(ctx, tx, id, user); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `UPDATE listening_party_members SET last_event_at=NOW() WHERE party_id=$1 AND user_id=$2 AND last_event_at<NOW()-INTERVAL '1 second'`, id, user)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrPartyRateLimit
	}
	_, err = tx.Exec(ctx, `INSERT INTO listening_party_events(party_id,user_id,kind,body) VALUES($1,$2,$3,$4)`, id, user, kind, strings.TrimSpace(body))
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `DELETE FROM listening_party_events WHERE party_id=$1 AND id NOT IN(SELECT id FROM (SELECT id FROM listening_party_events WHERE party_id=$1 AND kind='chat' ORDER BY id DESC LIMIT 200)c UNION ALL SELECT id FROM (SELECT id FROM listening_party_events WHERE party_id=$1 AND kind='reaction' ORDER BY id DESC LIMIT 64)r)`, id)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (r *ListeningPartyRepository) Leave(ctx context.Context, id string, user int) error {
	tx, err := r.begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	p, err := partyLock(ctx, tx, id)
	if err != nil {
		return err
	}
	if user != p.host {
		if err = partyMember(ctx, tx, id, user); err != nil {
			return err
		}
	}
	if user == p.host {
		_, err = tx.Exec(ctx, `UPDATE listening_parties SET ended_at=NOW(),is_playing=FALSE WHERE id=$1`, id)
	} else {
		_, err = tx.Exec(ctx, `DELETE FROM listening_party_members WHERE party_id=$1 AND user_id=$2`, id, user)
	}
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
