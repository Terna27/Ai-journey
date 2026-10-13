package repository

import (
	"context"
	"music-api/internal/models"
)

type MonthlyPodcast struct {
	Podcast       models.Podcast `json:"podcast"`
	MonthlyVisits int64          `json:"monthly_visits"`
}

type monthlyPodcastScanner struct {
	row    podcastRowScanner
	visits *int64
}

func (s monthlyPodcastScanner) Scan(dest ...any) error { return s.row.Scan(append(dest, s.visits)...) }

func (r *PodcastRepository) RecordPodcastVisit(ctx context.Context, id int64, visitor string) error {
	_, err := r.db.Exec(ctx, `INSERT INTO podcast_visits(podcast_id,visitor_hash,visit_bucket)
 SELECT id,$2,floor(extract(epoch FROM now())/1800)::bigint FROM podcasts
 WHERE id=$1 AND status='PUBLISHED' AND NOT is_moderated ON CONFLICT DO NOTHING`, id, visitor)
	return err
}

func (r *PodcastRepository) MonthlyPodcasts(ctx context.Context) ([]MonthlyPodcast, error) {
	// One snapshot ranks and returns the counts; ties use publication time and ID.
	rows, err := r.db.Query(ctx, `SELECT `+podcastColumns()+`,COALESCE(monthly.visits,0)
 FROM podcasts LEFT JOIN (
 SELECT podcast_id,count(*) AS visits FROM podcast_visits
 WHERE visited_at >= date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
 GROUP BY podcast_id) monthly ON monthly.podcast_id=podcasts.id
 WHERE status='PUBLISHED' AND NOT is_moderated
 ORDER BY COALESCE(monthly.visits,0) DESC,published_at DESC NULLS LAST,id DESC LIMIT 10`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []MonthlyPodcast{}
	for rows.Next() {
		var item MonthlyPodcast
		item.Podcast, err = scanPodcast(monthlyPodcastScanner{rows, &item.MonthlyVisits})
		if err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}
