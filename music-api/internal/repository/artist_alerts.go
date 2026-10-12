package repository

import (
	"context"
	"encoding/json"
)

type ArtistAlert struct {
	ID           string `json:"id"`
	Kind         string `json:"kind"`
	Artist       string `json:"artist"`
	Title        string `json:"title"`
	At           string `json:"at"`
	Read         bool   `json:"read"`
	ReleaseID    int    `json:"release_id"`
	SessionID    string `json:"session_id"`
	EpisodeID    int    `json:"episode_id"`
	PodcastTitle string `json:"podcast_title"`
	Artwork      string `json:"artwork"`
	Live         bool   `json:"live"`
}
type ArtistAlertFeed struct {
	Items    []ArtistAlert `json:"items"`
	Unread   int           `json:"unread"`
	Releases bool          `json:"releases"`
	Live     bool          `json:"live"`
}

const artistAlertCandidates = `WITH candidates AS (
SELECT 'release:'||r.id::text id,'release' kind,a.name artist,r.title title,GREATEST(r.notification_published_at,r.release_date::timestamptz) at,r.id release_id,''::text session_id,0::bigint episode_id,''::text podcast_title,r.cover_image_url artwork,FALSE live
FROM artist_follows f JOIN artists a ON a.id=f.artist_id JOIN releases r ON r.artist_id=a.id JOIN artist_alert_preferences pref ON pref.user_id=f.user_id
WHERE f.user_id=$1 AND pref.releases AND r.is_published AND NOT r.is_moderated AND r.notification_published_at IS NOT NULL AND (r.release_date IS NULL OR r.release_date<=CURRENT_DATE) AND GREATEST(r.notification_published_at,r.release_date::timestamptz)>=GREATEST(f.created_at,pref.activated_at)
UNION ALL
SELECT 'live:'||l.id::text,'live',a.name,e.title,l.started_at,0,l.id::text,e.id,p.title,COALESCE(p.artwork_url,''),l.status='LIVE'
FROM artist_follows f JOIN artists a ON a.id=f.artist_id JOIN podcast_live_sessions l ON l.host_user_id=a.user_id JOIN podcast_episodes e ON e.id=l.episode_id JOIN podcasts p ON p.id=e.podcast_id JOIN artist_alert_preferences pref ON pref.user_id=f.user_id
WHERE f.user_id=$1 AND pref.live AND l.status IN ('LIVE','ENDED') AND l.started_at>=GREATEST(f.created_at,pref.activated_at) AND p.status='PUBLISHED' AND e.status IN ('LIVE','ENDED') AND NOT p.is_moderated AND NOT e.is_moderated
)`

func (r *ArtistFollowRepository) AlertFeed(ctx context.Context, user int) (ArtistAlertFeed, error) {
	result := ArtistAlertFeed{Items: []ArtistAlert{}}
	_, err := r.DB.Exec(ctx, `INSERT INTO artist_alert_preferences(user_id) VALUES($1) ON CONFLICT DO NOTHING`, user)
	if err != nil {
		return result, err
	}
	var raw []byte
	err = r.DB.QueryRow(ctx, artistAlertCandidates+`SELECT jsonb_build_object('items',COALESCE((SELECT jsonb_agg(to_jsonb(items)) FROM (SELECT c.*,EXISTS(SELECT 1 FROM artist_alert_reads ar WHERE ar.user_id=$1 AND ar.event_id=c.id) read FROM candidates c ORDER BY at DESC,id LIMIT 100)items),'[]'::jsonb),'unread',(SELECT COUNT(*) FROM candidates c WHERE NOT EXISTS(SELECT 1 FROM artist_alert_reads ar WHERE ar.user_id=$1 AND ar.event_id=c.id)),'releases',(SELECT releases FROM artist_alert_preferences WHERE user_id=$1),'live',(SELECT live FROM artist_alert_preferences WHERE user_id=$1))`, user).Scan(&raw)
	if err != nil {
		return result, err
	}
	err = json.Unmarshal(raw, &result)
	return result, err
}
func (r *ArtistFollowRepository) ReadAlert(ctx context.Context, user int, event string) error {
	_, err := r.DB.Exec(ctx, artistAlertCandidates+`INSERT INTO artist_alert_reads(user_id,event_id) SELECT $1,id FROM candidates WHERE id=$2 OR $2='all' ON CONFLICT DO NOTHING`, user, event)
	return err
}
func (r *ArtistFollowRepository) AlertPreferences(ctx context.Context, user int, releases, live bool) error {
	_, err := r.DB.Exec(ctx, `INSERT INTO artist_alert_preferences(user_id,releases,live) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET releases=$2,live=$3`, user, releases, live)
	return err
}
