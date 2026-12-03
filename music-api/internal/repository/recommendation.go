package repository

import (
	"context"
	"errors"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type RecommendationRepository struct {
	DB *pgxpool.Pool
}

func NewRecommendationRepository(
	db *pgxpool.Pool,
) *RecommendationRepository {
	return &RecommendationRepository{
		DB: db,
	}
}

func (r *RecommendationRepository) LatestPlayedTrack(
	ctx context.Context,
	userID int,
) (models.Music, error) {
	row := r.DB.QueryRow(
		ctx,
		`
			SELECT ` + musicSelectColumns("m") + `
			FROM playback_sessions ps
			JOIN music m
				ON m.id = ps.music_id
			WHERE
				ps.user_id = $1
				AND NOT m.is_moderated
				AND NULLIF(
					BTRIM(m.audio_url),
					''
				) IS NOT NULL
			ORDER BY
				ps.started_at DESC,
				ps.created_at DESC
			LIMIT 1
		`,
		userID,
	)

	return scanRecommendationMusic(row)
}

func (r *RecommendationRepository) MostPlayedTrack(
	ctx context.Context,
) (models.Music, error) {
	row := r.DB.QueryRow(
		ctx,
		`
			SELECT ` + musicSelectColumns("m") + `
			FROM music m
			JOIN playback_sessions ps
				ON ps.music_id = m.id
				AND ps.qualified = TRUE
			WHERE
				NOT m.is_moderated
				AND NULLIF(
					BTRIM(m.audio_url),
					''
				) IS NOT NULL
			GROUP BY
				m.id
			ORDER BY
				COUNT(ps.id) DESC,
				MAX(ps.qualified_at) DESC NULLS LAST,
				m.date_posted DESC,
				m.id DESC
			LIMIT 1
		`,
	)

	return scanRecommendationMusic(row)
}

func (r *RecommendationRepository) RelatedTracks(
	ctx context.Context,
	anchorID int,
	limit int,
) ([]models.Music, error) {
	rows, err := r.DB.Query(
		ctx,
		`
			WITH anchor AS (
				SELECT
					id,
					genre
				FROM music
				WHERE id = $1
			),

			anchor_moods AS (
				SELECT mood_id
				FROM music_moods
				WHERE music_id = $1
			),

			qualified_counts AS (
				SELECT
					music_id,
					COUNT(*)::bigint AS qualified_plays
				FROM playback_sessions
				WHERE qualified = TRUE
				GROUP BY music_id
			)

			SELECT ` + musicSelectColumns("m") + `
			FROM music m
			CROSS JOIN anchor a

			LEFT JOIN qualified_counts qc
				ON qc.music_id = m.id

			LEFT JOIN LATERAL (
				SELECT
					COUNT(*)::int AS shared_moods
				FROM music_moods mm
				WHERE
					mm.music_id = m.id
					AND mm.mood_id IN (
						SELECT mood_id
						FROM anchor_moods
					)
			) mood_match
				ON TRUE

			WHERE
				m.id <> $1
				AND NOT m.is_moderated
				AND NULLIF(
					BTRIM(m.audio_url),
					''
				) IS NOT NULL
				AND (
					LOWER(BTRIM(m.genre)) =
						LOWER(BTRIM(a.genre))
					OR COALESCE(
						mood_match.shared_moods,
						0
					) > 0
				)

			ORDER BY
				CASE
					WHEN LOWER(BTRIM(m.genre)) =
						LOWER(BTRIM(a.genre))
					THEN 1
					ELSE 0
				END DESC,

				COALESCE(
					mood_match.shared_moods,
					0
				) DESC,

				COALESCE(
					qc.qualified_plays,
					0
				) DESC,

				m.date_posted DESC,
				m.id DESC

			LIMIT $2
		`,
		anchorID,
		limit,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	tracks := make(
		[]models.Music,
		0,
	)

	for rows.Next() {
		music, err :=
			scanRecommendationMusic(rows)

		if err != nil {
			return nil, err
		}

		tracks = append(
			tracks,
			music,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return tracks, nil
}

type recommendationMusicScanner interface {
	Scan(dest ...any) error
}

func scanRecommendationMusic(
	row recommendationMusicScanner,
) (models.Music, error) {
	music, err := scanMusicRow(row)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.Music{},
			pgx.ErrNoRows
	}

	if err != nil {
		return models.Music{}, err
	}

	return music, nil
}
