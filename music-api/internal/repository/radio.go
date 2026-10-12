package repository

import (
	"context"
	"music-api/internal/models"
)

func (r *RecommendationRepository) RadioAnchor(ctx context.Context, id int) (models.Music, error) {
	return NewMusicRepository(r.DB).GetPublicByID(ctx, id)
}

// Radio candidates follow exactly the public catalogue's release visibility rules.
const radioTracksSQL = `
WITH public_tracks AS (
 SELECT m.* FROM music m
 WHERE NOT m.is_moderated
 AND NULLIF(BTRIM(m.audio_url),'') IS NOT NULL
 AND (m.release_id IS NULL OR EXISTS (
  SELECT 1 FROM releases rel WHERE rel.id=m.release_id
  AND rel.is_published=TRUE AND NOT rel.is_moderated
  AND (rel.release_date IS NULL OR rel.release_date<=NOW())
 ))
), anchor AS (SELECT * FROM public_tracks WHERE id=$1),
anchor_moods AS (SELECT mood_id FROM music_moods WHERE music_id=$1)
SELECT m.id,m.artist_id,m.release_id,m.track_number,m.artist_name,m.song_title,m.genre,
 COALESCE(m.image_url,''),COALESCE(m.image_public_id,''),COALESCE(m.audio_url,''),
 COALESCE(m.audio_public_id,''),COALESCE(m.audio_key,''),m.likes,m.loves,m.rating,m.date_posted
FROM public_tracks m CROSS JOIN anchor a
LEFT JOIN LATERAL (
 SELECT COUNT(*) AS shared FROM music_moods mm
 WHERE mm.music_id=m.id AND mm.mood_id IN (SELECT mood_id FROM anchor_moods)
) moods ON TRUE
LEFT JOIN LATERAL (
 SELECT COUNT(*) AS plays FROM playback_sessions ps
 WHERE ps.music_id=m.id AND ps.qualified=TRUE
) activity ON TRUE
WHERE m.id<>$1 AND NOT (m.id=ANY($2::integer[]))
ORDER BY (
 CASE WHEN BTRIM(m.genre)<>'' AND LOWER(BTRIM(m.genre))=LOWER(BTRIM(a.genre)) THEN 4 ELSE 0 END
 + CASE WHEN m.artist_id IS NOT NULL AND m.artist_id=a.artist_id THEN 3 ELSE 0 END
 + COALESCE(moods.shared,0)*2
) DESC,COALESCE(activity.plays,0) DESC,m.date_posted DESC,m.id DESC
LIMIT $3`

func (r *RecommendationRepository) RadioTracks(ctx context.Context, id int, exclude []int, limit int) ([]models.Music, error) {
	rows, err := r.DB.Query(ctx, radioTracksSQL, id, exclude, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	tracks := make([]models.Music, 0)
	for rows.Next() {
		track, err := scanRecommendationMusic(rows)
		if err != nil {
			return nil, err
		}
		tracks = append(tracks, track)
	}
	return tracks, rows.Err()
}
