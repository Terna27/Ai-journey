package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"unicode/utf8"
)

type PartyRequest struct {
	ID      string `json:"id"`
	UserID  int    `json:"user_id"`
	Name    string `json:"name"`
	TrackID int32  `json:"track_id"`
	Title   string `json:"title"`
}
type PartySocial struct {
	Requests     []PartyRequest   `json:"requests"`
	Pinned       string           `json:"pinned"`
	Typing       map[string]int64 `json:"typing"`
	Votes        []int            `json:"votes"`
	VoteRevision int64            `json:"vote_revision"`
	Banned       []int            `json:"-"`
}
type PartyBurst struct {
	Emoji string `json:"emoji"`
	Count int    `json:"count"`
}
type PartySocialAction struct {
	Bursts    []PartyBurst `json:"bursts"`
	Kind      string       `json:"kind"`
	TrackID   int32        `json:"track_id"`
	UserID    int          `json:"user_id"`
	RequestID string       `json:"request_id"`
	Text      string       `json:"text"`
	Revision  int64        `json:"revision"`
}

func (r *ListeningPartyRepository) Social(ctx context.Context, id string, user int, a PartySocialAction) error {
	tx, err := r.begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	p, err := partyLock(ctx, tx, id)
	if err != nil {
		return err
	}
	if err = partyMember(ctx, tx, id, user); err != nil {
		return err
	}
	var raw []byte
	var x PartySocial
	if err = tx.QueryRow(ctx, `SELECT social FROM listening_parties WHERE id=$1`, id).Scan(&raw); err != nil {
		return err
	}
	if err = json.Unmarshal(raw, &x); err != nil {
		return err
	}
	var storedBans struct {
		Banned []int `json:"banned"`
	}
	if err = json.Unmarshal(raw, &storedBans); err != nil {
		return err
	}
	x.Banned = storedBans.Banned
	if x.Banned == nil {
		x.Banned = []int{}
	}
	if x.Typing == nil {
		x.Typing = map[string]int64{}
	}
	hostAction := a.Kind == "approve" || a.Kind == "reject" || a.Kind == "pin" || a.Kind == "handover" || a.Kind == "remove"
	if hostAction && user != p.host {
		return ErrPartyForbidden
	}
	if hostAction && a.Revision != p.revision {
		return ErrPartyConflict
	}
	switch a.Kind {
	case "burst":
		if len(a.Bursts) < 1 || len(a.Bursts) > 3 {
			return ErrPartyConflict
		}
		total := 0
		seen := map[string]bool{}
		for _, b := range a.Bursts {
			if b.Emoji != "love" && b.Emoji != "fire" && b.Emoji != "clap" {
				return ErrPartyConflict
			}
			if b.Count < 1 || b.Count > 8 || seen[b.Emoji] {
				return ErrPartyConflict
			}
			seen[b.Emoji] = true
			total += b.Count
		}
		if total > 8 {
			return ErrPartyConflict
		}
		tag, e := tx.Exec(ctx, `UPDATE listening_party_members SET last_reaction_at=clock_timestamp() WHERE party_id=$1 AND user_id=$2 AND last_reaction_at<clock_timestamp()-INTERVAL '1 second'`, id, user)
		if e != nil {
			return e
		}
		if tag.RowsAffected() == 0 {
			return ErrPartyRateLimit
		}
		for _, b := range a.Bursts {
			if _, e = tx.Exec(ctx, `INSERT INTO listening_party_events(party_id,user_id,kind,body,burst_count) VALUES($1,$2,'reaction',$3,$4)`, id, user, b.Emoji, b.Count); e != nil {
				return e
			}
		}
		if _, e = tx.Exec(ctx, `DELETE FROM listening_party_events WHERE party_id=$1 AND id NOT IN(SELECT id FROM (SELECT id FROM listening_party_events WHERE party_id=$1 AND kind='chat' ORDER BY id DESC LIMIT 200)c UNION ALL SELECT id FROM (SELECT id FROM listening_party_events WHERE party_id=$1 AND kind='reaction' ORDER BY id DESC LIMIT 64)r)`, id); e != nil {
			return e
		}

	case "request":
		for _, track := range p.ids {
			if track == a.TrackID {
				return ErrPartyConflict
			}
		}
		if len(x.Requests) >= 30 {
			return ErrPartyFull
		}
		for _, v := range x.Requests {
			if v.UserID == user && v.TrackID == a.TrackID {
				return ErrPartyConflict
			}
		}
		count := 0
		for _, v := range x.Requests {
			if v.UserID == user {
				count++
			}
		}
		if count >= 3 {
			return ErrPartyRateLimit
		}
		tracks, e := partyTracks(ctx, tx, []int32{a.TrackID})
		if e != nil {
			return e
		}
		var name string
		if e = tx.QueryRow(ctx, `SELECT name FROM users WHERE id=$1`, user).Scan(&name); e != nil {
			return e
		}
		x.Requests = append(x.Requests, PartyRequest{ID: fmt.Sprintf("%d-%d", user, p.now.UnixNano()), UserID: user, Name: name, TrackID: a.TrackID, Title: tracks[0].SongTitle})
	case "approve", "reject":
		index := -1
		for i, v := range x.Requests {
			if v.ID == a.RequestID {
				index = i
				break
			}
		}
		if index < 0 {
			return ErrPartyConflict
		}
		if a.Kind == "approve" {
			if len(p.ids) >= 50 {
				return ErrPartyFull
			}
			track := x.Requests[index].TrackID
			for _, id := range p.ids {
				if id == track {
					return ErrPartyConflict
				}
			}
			if _, err = partyTracks(ctx, tx, []int32{track}); err != nil {
				return err
			}
			_, err = tx.Exec(ctx, `UPDATE listening_parties SET queue_ids=array_append(queue_ids,$2),revision=revision+1 WHERE id=$1`, id, track)
			if err != nil {
				return err
			}
		}
		x.Requests = append(x.Requests[:index], x.Requests[index+1:]...)
	case "pin":
		text := strings.TrimSpace(a.Text)
		if utf8.RuneCountInString(text) > 500 {
			return ErrPartyConflict
		}
		x.Pinned = text
	case "typing":
		key := fmt.Sprint(user)
		if a.Text == "stop" {
			delete(x.Typing, key)
		} else {
			x.Typing[key] = p.now.UnixMilli()
		}
		for k, v := range x.Typing {
			if p.now.UnixMilli()-v > 6000 {
				delete(x.Typing, k)
			}
		}
	case "vote":
		if a.Revision != p.revision {
			return ErrPartyConflict
		}
		if x.VoteRevision != p.revision {
			x.Votes = nil
			x.VoteRevision = p.revision
		}
		found := false
		for _, v := range x.Votes {
			if v == user {
				found = true
			}
		}
		if !found {
			x.Votes = append(x.Votes, user)
		}
		rows, e := tx.Query(ctx, `SELECT user_id FROM listening_party_members WHERE party_id=$1 AND (user_id=$2 OR last_seen_at>NOW()-INTERVAL '2 minutes')`, id, p.host)
		if e != nil {
			return e
		}
		active := map[int]bool{}
		for rows.Next() {
			var u int
			if e = rows.Scan(&u); e != nil {
				rows.Close()
				return e
			}
			active[u] = true
		}
		rows.Close()
		if e = rows.Err(); e != nil {
			return e
		}
		votes := []int{}
		for _, u := range x.Votes {
			if active[u] {
				votes = append(votes, u)
			}
		}
		x.Votes = votes
		if len(votes) >= len(active)/2+1 {
			next := p.index
			playing := p.playing
			if next+1 < len(p.ids) {
				next++
			} else {
				playing = false
			}
			_, err = tx.Exec(ctx, `UPDATE listening_parties SET current_index=$2,position_ms=0,is_playing=$3,sampled_at=clock_timestamp(),revision=revision+1 WHERE id=$1`, id, next, playing)
			if err != nil {
				return err
			}
			x.Votes = nil
		}
	case "handover":
		if a.UserID == user {
			return ErrPartyConflict
		}
		if err = partyMember(ctx, tx, id, a.UserID); err != nil {
			return err
		}
		var other bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM listening_parties WHERE host_user_id=$1 AND ended_at IS NULL AND id<>$2)`, a.UserID, id).Scan(&other); err != nil {
			return err
		}
		if other {
			return ErrPartyConflict
		}
		_, err = tx.Exec(ctx, `UPDATE listening_parties SET host_user_id=$2,host_seen_at=clock_timestamp(),revision=revision+1 WHERE id=$1`, id, a.UserID)
		if err != nil {
			return err
		}
		x.Votes = nil
	case "remove":
		if a.UserID <= 0 || a.UserID == p.host {
			return ErrPartyConflict
		}
		if err = partyMember(ctx, tx, id, a.UserID); err != nil {
			return err
		}
		if len(x.Banned) >= 100 {
			return ErrPartyFull
		}
		x.Banned = append(x.Banned, a.UserID)
		delete(x.Typing, fmt.Sprint(a.UserID))
		requests := []PartyRequest{}
		for _, v := range x.Requests {
			if v.UserID != a.UserID {
				requests = append(requests, v)
			}
		}
		x.Requests = requests
		_, err = tx.Exec(ctx, `DELETE FROM listening_party_members WHERE party_id=$1 AND user_id=$2`, id, a.UserID)
		if err != nil {
			return err
		}
	default:
		return ErrPartyConflict
	}
	// Banned is intentionally excluded from snapshots, but retained in the database.
	stored := struct {
		PartySocial
		Banned []int `json:"banned"`
	}{x, x.Banned}
	raw, err = json.Marshal(stored)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE listening_parties SET social=$2 WHERE id=$1`, id, raw)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
