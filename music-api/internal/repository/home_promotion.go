package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type HomePromotionRepository struct {
	pool *pgxpool.Pool
}

func NewHomePromotionRepository(
	pool *pgxpool.Pool,
) *HomePromotionRepository {
	return &HomePromotionRepository{
		pool: pool,
	}
}

const homePromotionColumns = `
	id,
	placement,
	content_type,
	title,
	subtitle,
	video_url,
	video_public_id,
	poster_url,
	poster_public_id,
	target_type,
	target_id,
	target_url,
	cta_label,
	starts_at,
	ends_at,
	priority,
	is_active,
	created_by,
	created_at,
	updated_at
`

func scanHomePromotion(
	scanner interface {
		Scan(dest ...any) error
	},
) (models.HomePromotion, error) {
	var item models.HomePromotion

	err := scanner.Scan(
		&item.ID,
		&item.Placement,
		&item.ContentType,
		&item.Title,
		&item.Subtitle,
		&item.VideoURL,
		&item.VideoPublicID,
		&item.PosterURL,
		&item.PosterPublicID,
		&item.TargetType,
		&item.TargetID,
		&item.TargetURL,
		&item.CTALabel,
		&item.StartsAt,
		&item.EndsAt,
		&item.Priority,
		&item.IsActive,
		&item.CreatedBy,
		&item.CreatedAt,
		&item.UpdatedAt,
	)

	return item, err
}

func (r *HomePromotionRepository) ListActive(
	ctx context.Context,
) ([]models.HomePromotion, error) {
	rows, err := r.pool.Query(
		ctx,
		`
		SELECT `+homePromotionColumns+`
		FROM home_promotions
		WHERE is_active = TRUE
		  AND (
		    starts_at IS NULL OR
		    starts_at <= NOW()
		  )
		  AND (
		    ends_at IS NULL OR
		    ends_at > NOW()
		  )
		ORDER BY
		  placement ASC,
		  priority DESC,
		  created_at DESC
		`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]models.HomePromotion, 0)

	for rows.Next() {
		item, scanErr :=
			scanHomePromotion(rows)
		if scanErr != nil {
			return nil, scanErr
		}

		items = append(items, item)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return items, nil
}

func (r *HomePromotionRepository) ListAll(
	ctx context.Context,
) ([]models.HomePromotion, error) {
	rows, err := r.pool.Query(
		ctx,
		`
		SELECT `+homePromotionColumns+`
		FROM home_promotions
		ORDER BY
		  priority DESC,
		  created_at DESC
		`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]models.HomePromotion, 0)

	for rows.Next() {
		item, scanErr :=
			scanHomePromotion(rows)
		if scanErr != nil {
			return nil, scanErr
		}

		items = append(items, item)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return items, nil
}

func (r *HomePromotionRepository) Create(
	ctx context.Context,
	input models.CreateHomePromotionInput,
	createdBy *int64,
) (models.HomePromotion, error) {
	row := r.pool.QueryRow(
		ctx,
		`
		INSERT INTO home_promotions (
			placement,
			content_type,
			title,
			subtitle,
			video_url,
			video_public_id,
			poster_url,
			poster_public_id,
			target_type,
			target_id,
			target_url,
			cta_label,
			starts_at,
			ends_at,
			priority,
			is_active,
			created_by
		)
		VALUES (
			$1,$2,$3,$4,$5,
			$6,$7,$8,$9,$10,
			$11,$12,$13,$14,$15,
			$16,$17
		)
		RETURNING `+homePromotionColumns,
		input.Placement,
		input.ContentType,
		input.Title,
		input.Subtitle,
		input.VideoURL,
		input.VideoPublicID,
		input.PosterURL,
		input.PosterPublicID,
		input.TargetType,
		input.TargetID,
		input.TargetURL,
		input.CTALabel,
		input.StartsAt,
		input.EndsAt,
		input.Priority,
		input.IsActive,
		createdBy,
	)

	return scanHomePromotion(row)
}

func (r *HomePromotionRepository) Delete(
	ctx context.Context,
	id int64,
) error {
	_, err := r.pool.Exec(
		ctx,
		`
		DELETE FROM home_promotions
		WHERE id = $1
		`,
		id,
	)

	return err
}

func (r *HomePromotionRepository) SetActive(
	ctx context.Context,
	id int64,
	active bool,
) (models.HomePromotion, error) {
	row := r.pool.QueryRow(
		ctx,
		`
		UPDATE home_promotions
		SET
			is_active = $2,
			updated_at = NOW()
		WHERE id = $1
		RETURNING `+homePromotionColumns,
		id,
		active,
	)

	return scanHomePromotion(row)
}
