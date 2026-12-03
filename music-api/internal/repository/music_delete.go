package repository

import (
	"context"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

// DeleteAsSuperAdmin rechecks the database role inside the deletion transaction.
func (r *MusicRepository) DeleteAsSuperAdmin(ctx context.Context, id, actorID int) error {
	return r.deleteTrack(ctx, id, 0, actorID)
}

func (r *MusicRepository) deleteTrack(ctx context.Context, id, artistID, actorID int) error {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var audioKey, dataSaverAudioKey, imageKey, title string
	err = tx.QueryRow(ctx, `SELECT COALESCE(audio_public_id, ''), COALESCE(data_saver_audio_public_id, ''), COALESCE(image_public_id, ''), song_title
        FROM music WHERE id = $1 AND (
            ($2 > 0 AND artist_id = $2) OR
            ($3 > 0 AND EXISTS (
                SELECT 1 FROM users WHERE id = $3
                AND platform_role = 'SUPER_ADMIN' AND NOT is_suspended
            ))
        ) FOR UPDATE`, id, artistID, actorID).Scan(&audioKey, &dataSaverAudioKey, &imageKey, &title)
	if err != nil {
		return err
	}

	// Clear reel trim windows before the foreign key sets music_id to NULL;
	// otherwise reels_music_trim_window_valid prevents song deletion.
	if _, err = tx.Exec(ctx, `UPDATE reels SET music_id = NULL,
        music_start_ms = NULL, music_end_ms = NULL WHERE music_id = $1`, id); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `DELETE FROM music WHERE id = $1`, id); err != nil {
		return err
	}

	for _, asset := range []struct{ key, kind string }{{audioKey, "video"}, {dataSaverAudioKey, "video"}, {imageKey, "image"}} {
		if strings.TrimSpace(asset.key) == "" {
			continue
		}
		_, err = tx.Exec(ctx, `INSERT INTO music_media_cleanup(object_key, resource_type)
            VALUES ($1, $2) ON CONFLICT (object_key) DO NOTHING`, asset.key, asset.kind)
		if err != nil {
			return err
		}
	}
	if actorID > 0 {
		err = insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorID, Action: AuditActionTrackDelete, TargetType: AuditTargetTrack,
			TargetID: strconv.Itoa(id), Metadata: map[string]string{"song_title": title},
		})
		if err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// ProcessMediaCleanup keeps failed work durable and serializes concurrent workers.
// Shared release covers and artist artwork are retained. Object keys are assigned
// by uploads; they must never be reused for newly uploaded files.
func (r *MusicRepository) ProcessMediaCleanup(ctx context.Context, deleteAsset func(context.Context, string, string) error) error {
	for i := 0; i < 100; i++ {
		found, err := r.processMediaCleanupItem(ctx, deleteAsset)
		if err != nil {
			return err
		}
		if !found {
			return nil
		}
	}
	return nil
}

func (r *MusicRepository) processMediaCleanupItem(ctx context.Context, deleteAsset func(context.Context, string, string) error) (bool, error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(ctx)
	var id int64
	var key, kind string
	err = tx.QueryRow(ctx, `SELECT id, object_key, resource_type FROM music_media_cleanup
        WHERE next_attempt_at <= now() ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`).Scan(&id, &key, &kind)
	if err == pgx.ErrNoRows {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	var shared bool
	err = tx.QueryRow(ctx, `SELECT
        EXISTS(SELECT 1 FROM music WHERE audio_public_id = $1 OR data_saver_audio_public_id = $1 OR image_public_id = $1) OR
        EXISTS(SELECT 1 FROM releases WHERE cover_image_public_id = $1) OR
        EXISTS(SELECT 1 FROM artists WHERE profile_image_public_id = $1
            OR hero_video_public_id = $1 OR hero_video_poster_public_id = $1) OR
        EXISTS(SELECT 1 FROM podcasts WHERE artwork_public_id = $1) OR
        EXISTS(SELECT 1 FROM podcast_episodes WHERE audio_public_id = $1 OR artwork_public_id = $1)`, key).Scan(&shared)
	if err != nil {
		return false, err
	}
	if !shared {
		if err = deleteAsset(ctx, key, kind); err != nil {
			// Delay this item so a broken object cannot starve later work.
			if _, updateErr := tx.Exec(ctx, `UPDATE music_media_cleanup
                SET next_attempt_at = now() + interval '5 minutes' WHERE id = $1`, id); updateErr != nil {
				return false, updateErr
			}
			if commitErr := tx.Commit(ctx); commitErr != nil {
				return false, commitErr
			}
			return false, err
		}
	}
	if _, err = tx.Exec(ctx, `DELETE FROM music_media_cleanup WHERE id = $1`, id); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}
