package repository

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	"music-api/internal/models"
	"time"
)

var ErrPlaylistInviteInvalid = errors.New("invite code is invalid or expired")
var ErrPlaylistMemberLimit = errors.New("playlist has reached its member limit")

const MaxPlaylistMembers = 50

const playlistMemberSQL = `SELECT EXISTS(SELECT 1 FROM playlist_members WHERE playlist_id=$1 AND user_id=$2)`
const accessiblePlaylistSQL = `SELECT id,user_id,name,description,is_public,is_collaborative,created_at,updated_at FROM playlists WHERE id=$1 FOR SHARE`
const accessibleTracksSQL = `SELECT m.id,m.artist_id,m.release_id,m.track_number,m.artist_name,m.song_title,m.genre,
 COALESCE(m.image_url,''),COALESCE(m.image_public_id,''),COALESCE(m.audio_url,''),COALESCE(m.audio_public_id,''),COALESCE(m.audio_key,''),m.likes,m.loves,m.rating,m.date_posted
 FROM playlist_tracks pt JOIN music m ON m.id=pt.music_id
 WHERE pt.playlist_id=$1 AND NOT m.is_moderated
 AND (m.release_id IS NULL OR EXISTS(SELECT 1 FROM releases r WHERE r.id=m.release_id AND r.is_published=TRUE AND NOT r.is_moderated AND (r.release_date IS NULL OR r.release_date<=NOW())))
 ORDER BY pt.position,pt.added_at,m.id`

func (r *PlaylistRepository) GetAccessibleDetails(ctx context.Context, id int64, userID int) (models.PlaylistDetails, error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return models.PlaylistDetails{}, err
	}
	defer tx.Rollback(ctx)
	var p models.Playlist
	err = tx.QueryRow(ctx, accessiblePlaylistSQL, id).Scan(&p.ID, &p.UserID, &p.Name, &p.Description, &p.IsPublic, &p.IsCollaborative, &p.CreatedAt, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.PlaylistDetails{}, ErrPlaylistNotFound
	}
	if err != nil {
		return models.PlaylistDetails{}, err
	}
	member := false
	if p.IsCollaborative && p.UserID != userID {
		err = tx.QueryRow(ctx, playlistMemberSQL, id, userID).Scan(&member)
		if err != nil {
			return models.PlaylistDetails{}, err
		}
	}
	if p.UserID != userID && !p.IsPublic && !member {
		return models.PlaylistDetails{}, ErrPlaylistNotFound
	}
	rows, err := tx.Query(ctx, accessibleTracksSQL, id)
	if err != nil {
		return models.PlaylistDetails{}, err
	}
	tracks := make([]models.Music, 0)
	for rows.Next() {
		track, err := scanRecommendationMusic(rows)
		if err != nil {
			rows.Close()
			return models.PlaylistDetails{}, err
		}
		tracks = append(tracks, track)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return models.PlaylistDetails{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return models.PlaylistDetails{}, err
	}
	return models.PlaylistDetails{Playlist: p, Tracks: tracks, CanAddTracks: p.UserID == userID || member}, nil
}

func lockPlaylist(ctx context.Context, tx pgx.Tx, id int64) (int, bool, error) {
	var owner int
	var enabled bool
	err := tx.QueryRow(ctx, `SELECT user_id,is_collaborative FROM playlists WHERE id=$1 FOR UPDATE`, id).Scan(&owner, &enabled)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrPlaylistNotFound
	}
	return owner, enabled, err
}
func (r *PlaylistRepository) CollaborationState(ctx context.Context, id int64, userID int) (models.PlaylistCollaboration, error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return models.PlaylistCollaboration{}, err
	}
	defer tx.Rollback(ctx)
	var owner int
	var enabled bool
	err = tx.QueryRow(ctx, `SELECT user_id,is_collaborative FROM playlists WHERE id=$1 FOR SHARE`, id).Scan(&owner, &enabled)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.PlaylistCollaboration{}, ErrPlaylistNotFound
	}
	if err != nil {
		return models.PlaylistCollaboration{}, err
	}
	if owner != userID {
		var member bool
		if enabled {
			err = tx.QueryRow(ctx, playlistMemberSQL, id, userID).Scan(&member)
		}
		if err != nil {
			return models.PlaylistCollaboration{}, err
		}
		if !member {
			return models.PlaylistCollaboration{}, ErrPlaylistNotFound
		}
	}
	rows, err := tx.Query(ctx, `SELECT u.id,u.name,TRUE,p.created_at FROM playlists p JOIN users u ON u.id=p.user_id WHERE p.id=$1
 UNION ALL SELECT u.id,u.name,FALSE,pm.joined_at FROM playlist_members pm JOIN users u ON u.id=pm.user_id WHERE pm.playlist_id=$1 ORDER BY 3 DESC,4,1`, id)
	if err != nil {
		return models.PlaylistCollaboration{}, err
	}
	result := models.PlaylistCollaboration{Enabled: enabled, IsOwner: owner == userID, Members: make([]models.PlaylistMember, 0)}
	for rows.Next() {
		var member models.PlaylistMember
		err = rows.Scan(&member.UserID, &member.Name, &member.IsOwner, &member.JoinedAt)
		if err != nil {
			rows.Close()
			return result, err
		}
		result.Members = append(result.Members, member)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return result, err
	}
	err = tx.Commit(ctx)
	return result, err
}
func (r *PlaylistRepository) SetCollaboration(ctx context.Context, id int64, userID int, enabled bool) error {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	owner, _, err := lockPlaylist(ctx, tx, id)
	if err != nil {
		return err
	}
	if owner != userID {
		return ErrPlaylistNotFound
	}
	if _, err = tx.Exec(ctx, `UPDATE playlists SET is_collaborative=$2,updated_at=NOW() WHERE id=$1`, id, enabled); err != nil {
		return err
	}
	if !enabled {
		if _, err = tx.Exec(ctx, `DELETE FROM playlist_invites WHERE playlist_id=$1`, id); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `DELETE FROM playlist_members WHERE playlist_id=$1`, id); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
func (r *PlaylistRepository) CreatePlaylistInvite(ctx context.Context, id int64, userID int, hash string, expires time.Time) error {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	owner, enabled, err := lockPlaylist(ctx, tx, id)
	if err != nil {
		return err
	}
	if owner != userID || !enabled {
		return ErrPlaylistNotFound
	}
	_, err = tx.Exec(ctx, `INSERT INTO playlist_invites(playlist_id,token_hash,expires_at) VALUES($1,$2,$3)
 ON CONFLICT(playlist_id) DO UPDATE SET token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at,uses=0,created_at=NOW()`, id, hash, expires)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (r *PlaylistRepository) JoinPlaylist(ctx context.Context, userID int, hash string) (int64, error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	var id int64
	err = tx.QueryRow(ctx, `SELECT playlist_id FROM playlist_invites WHERE token_hash=$1`, hash).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrPlaylistInviteInvalid
	}
	if err != nil {
		return 0, err
	}
	owner, enabled, err := lockPlaylist(ctx, tx, id)
	if err != nil {
		return 0, err
	}
	if !enabled {
		return 0, ErrPlaylistInviteInvalid
	}
	// Recheck after locking: rotation, removal and disabling cannot race with joining.
	var valid bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM playlist_invites WHERE playlist_id=$1 AND token_hash=$2 AND expires_at>NOW() AND uses<$3)`, id, hash, MaxPlaylistMembers).Scan(&valid)
	if err != nil {
		return 0, err
	}
	if !valid {
		return 0, ErrPlaylistInviteInvalid
	}
	var member bool
	err = tx.QueryRow(ctx, playlistMemberSQL, id, userID).Scan(&member)
	if err != nil {
		return 0, err
	}
	if owner == userID || member {
		return id, tx.Commit(ctx)
	}
	var count int
	err = tx.QueryRow(ctx, `SELECT COUNT(*) FROM playlist_members WHERE playlist_id=$1`, id).Scan(&count)
	if err != nil {
		return 0, err
	}
	if count >= MaxPlaylistMembers {
		return 0, ErrPlaylistMemberLimit
	}
	_, err = tx.Exec(ctx, `INSERT INTO playlist_members(playlist_id,user_id) VALUES($1,$2)`, id, userID)
	if err != nil {
		return 0, err
	}
	_, err = tx.Exec(ctx, `UPDATE playlist_invites SET uses=uses+1 WHERE playlist_id=$1`, id)
	if err != nil {
		return 0, err
	}
	_, err = tx.Exec(ctx, `UPDATE playlists SET updated_at=NOW() WHERE id=$1`, id)
	if err != nil {
		return 0, err
	}
	return id, tx.Commit(ctx)
}
func (r *PlaylistRepository) RemovePlaylistMember(ctx context.Context, id int64, ownerID int, memberID int) error {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	owner, _, err := lockPlaylist(ctx, tx, id)
	if err != nil {
		return err
	}
	if owner != ownerID || memberID == owner {
		return ErrPlaylistNotFound
	}
	tag, err := tx.Exec(ctx, `DELETE FROM playlist_members WHERE playlist_id=$1 AND user_id=$2`, id, memberID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrPlaylistNotFound
	}
	// Old invitations cannot be reused by a removed member.
	if _, err = tx.Exec(ctx, `DELETE FROM playlist_invites WHERE playlist_id=$1`, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (r *PlaylistRepository) LeavePlaylist(ctx context.Context, id int64, userID int) error {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	owner, _, err := lockPlaylist(ctx, tx, id)
	if err != nil {
		return err
	}
	if owner == userID {
		return ErrPlaylistNotFound
	}
	tag, err := tx.Exec(ctx, `DELETE FROM playlist_members WHERE playlist_id=$1 AND user_id=$2`, id, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrPlaylistNotFound
	}
	return tx.Commit(ctx)
}
