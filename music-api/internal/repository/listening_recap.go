package repository

import (
	"context"
	"encoding/json"
	"time"
)

type RecapItem struct {
	ID         int    `json:"id,omitempty"`
	Label      string `json:"label"`
	Artist     string `json:"artist,omitempty"`
	Image      string `json:"image,omitempty"`
	ListenedMS int64  `json:"listened_ms"`
	Plays      int    `json:"plays"`
}
type ListeningRecap struct {
	Month      string      `json:"month"`
	Timezone   string      `json:"timezone"`
	ListenedMS int64       `json:"listened_ms"`
	Sessions   int         `json:"sessions"`
	Songs      int         `json:"songs"`
	TopSongs   []RecapItem `json:"top_songs"`
	TopArtists []RecapItem `json:"top_artists"`
	TopGenres  []RecapItem `json:"top_genres"`
}

const listeningRecapSQL = `WITH sessions AS (SELECT music_id,listened_ms FROM playback_sessions WHERE user_id=$1 AND started_at>=$2 AND started_at<$3 AND listened_ms>0), visible AS (SELECT m.* FROM music m WHERE NOT m.is_moderated AND (m.release_id IS NULL OR EXISTS(SELECT 1 FROM releases r WHERE r.id=m.release_id AND r.is_published AND NOT r.is_moderated AND (r.release_date IS NULL OR r.release_date<=NOW())))), songs AS (SELECT m.id,m.song_title label,m.artist_name artist,COALESCE(m.image_url,'') image,SUM(s.listened_ms)::bigint listened_ms,COUNT(*)::int plays FROM sessions s JOIN visible m ON m.id=s.music_id GROUP BY m.id,m.song_title,m.artist_name,m.image_url ORDER BY listened_ms DESC,plays DESC,m.id LIMIT 10), artists AS (SELECT COALESCE(m.artist_id::text,'name:'||LOWER(BTRIM(m.artist_name))) artist_key,COALESCE(NULLIF(MIN(BTRIM(m.artist_name)),''),'Unknown artist') label,SUM(s.listened_ms)::bigint listened_ms,COUNT(*)::int plays FROM sessions s JOIN visible m ON m.id=s.music_id GROUP BY 1 ORDER BY listened_ms DESC,plays DESC,artist_key LIMIT 5), genres AS (SELECT COALESCE(NULLIF(LOWER(BTRIM(m.genre)),''),'unknown') label,SUM(s.listened_ms)::bigint listened_ms,COUNT(*)::int plays FROM sessions s JOIN visible m ON m.id=s.music_id GROUP BY 1 ORDER BY listened_ms DESC,plays DESC,label LIMIT 5) SELECT jsonb_build_object('listened_ms',COALESCE((SELECT SUM(listened_ms)::bigint FROM sessions),0),'sessions',(SELECT COUNT(*) FROM sessions),'songs',(SELECT COUNT(DISTINCT music_id) FROM sessions),'top_songs',COALESCE((SELECT jsonb_agg(to_jsonb(songs)) FROM songs),'[]'::jsonb),'top_artists',COALESCE((SELECT jsonb_agg(to_jsonb(artists)) FROM artists),'[]'::jsonb),'top_genres',COALESCE((SELECT jsonb_agg(to_jsonb(genres)) FROM genres),'[]'::jsonb))`

func (r *PlaybackRepository) ListeningRecap(ctx context.Context, user int, start, end time.Time) (ListeningRecap, error) {
	var data []byte
	var result ListeningRecap
	err := r.DB.QueryRow(ctx, listeningRecapSQL, user, start, end).Scan(&data)
	if err != nil {
		return result, err
	}
	err = json.Unmarshal(data, &result)
	return result, err
}
