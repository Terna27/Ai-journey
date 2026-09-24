package repository

import (
	"context"
	"errors"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrReelCommentReelNotFound = errors.New(
		"reel is not publicly viewable",
	)

	ErrReelCommentNotFound = errors.New(
		"reel comment not found",
	)

	ErrReelCommentParentNotFound = errors.New(
		"parent reel comment not found",
	)

	ErrReelCommentForbidden = errors.New(
		"reel comment is not owned by this user",
	)
)

type ReelCommentRepository struct {
	db *pgxpool.Pool
}

func NewReelCommentRepository(
	db *pgxpool.Pool,
) *ReelCommentRepository {
	return &ReelCommentRepository{
		db: db,
	}
}

func (r *ReelCommentRepository) Create(
	ctx context.Context,
	reelID int64,
	userID int,
	parentCommentID *int64,
	body string,
) (models.ReelComment, error) {
	tx, err := r.db.BeginTx(
		ctx,
		pgx.TxOptions{},
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var publicReelExists bool

	err = tx.QueryRow(
		ctx,
		`
			SELECT EXISTS (
				SELECT 1
				FROM reels
				WHERE id = $1
				  AND visibility = 'PUBLIC'
				  AND processing_status = 'READY'
				  AND moderation_status = 'APPROVED'
				  AND published_at IS NOT NULL
				  AND published_at <= NOW()
				  AND deleted_at IS NULL
			)
		`,
		reelID,
	).Scan(
		&publicReelExists,
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	if !publicReelExists {
		return models.ReelComment{},
			ErrReelCommentReelNotFound
	}

	var (
		rootParentID     *int64
		replyToCommentID *int64
	)

	if parentCommentID != nil {
		var (
			resolvedParentID  int64
			resolvedReplyToID int64
		)

		err = tx.QueryRow(
			ctx,
			`
				SELECT
					COALESCE(
						parent_comment_id,
						id
					),
					id
				FROM reel_comments
				WHERE id = $1
				  AND reel_id = $2
				  AND deleted_at IS NULL
			`,
			*parentCommentID,
			reelID,
		).Scan(
			&resolvedParentID,
			&resolvedReplyToID,
		)

		if errors.Is(err, pgx.ErrNoRows) {
			return models.ReelComment{},
				ErrReelCommentParentNotFound
		}
		if err != nil {
			return models.ReelComment{}, err
		}

		rootParentID = &resolvedParentID
		replyToCommentID = &resolvedReplyToID
	}

	var comment models.ReelComment

	err = tx.QueryRow(
		ctx,
		`
			INSERT INTO reel_comments (
				reel_id,
				user_id,
				parent_comment_id,
				reply_to_comment_id,
				body
			)
			VALUES ($1, $2, $3, $4, $5)
			RETURNING
				id,
				reel_id,
				user_id,
				parent_comment_id,
				body,
				created_at,
				updated_at
		`,
		reelID,
		userID,
		rootParentID,
		replyToCommentID,
		body,
	).Scan(
		&comment.ID,
		&comment.ReelID,
		&comment.UserID,
		&comment.ParentCommentID,
		&comment.Body,
		&comment.CreatedAt,
		&comment.UpdatedAt,
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				COALESCE(
					NULLIF(BTRIM(a.name), ''),
					NULLIF(BTRIM(u.name), ''),
					'Salem-X User'
				),
				NULLIF(BTRIM(a.profile_image_url), '')
			FROM users u
			LEFT JOIN artists a
				ON a.user_id = u.id
			WHERE u.id = $1
		`,
		userID,
	).Scan(
		&comment.Author.Name,
		&comment.Author.Avatar,
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	comment.Author.UserID = int64(userID)
	comment.ReactionCounts = map[string]int64{}

	if replyToCommentID != nil {
		var replyTo models.ReelCommentReplyTo

		err = tx.QueryRow(
			ctx,
			`
				SELECT
					target.id,
					target.user_id,
					COALESCE(
						NULLIF(BTRIM(target_artist.name), ''),
						NULLIF(BTRIM(target_user.name), ''),
						'Salem-X User'
					),
					NULLIF(
						BTRIM(target_artist.profile_image_url),
						''
					),
					target_artist.id
				FROM reel_comments target
				JOIN users target_user
				  ON target_user.id = target.user_id
				LEFT JOIN artists target_artist
				  ON target_artist.user_id = target_user.id
				WHERE target.id = $1
				  AND target.reel_id = $2
			`,
			*replyToCommentID,
			reelID,
		).Scan(
			&replyTo.CommentID,
			&replyTo.UserID,
			&replyTo.Name,
			&replyTo.Avatar,
			&replyTo.ArtistID,
		)
		if err != nil {
			return models.ReelComment{}, err
		}

		comment.ReplyTo = &replyTo
	}

	_, err = tx.Exec(
		ctx,
		`
			UPDATE reels
			SET comment_count = comment_count + 1
			WHERE id = $1
		`,
		reelID,
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.ReelComment{}, err
	}

	return comment, nil
}

func (r *ReelCommentRepository) List(
	ctx context.Context,
	reelID int64,
	viewerUserID int,
	cursorID *int64,
	limit int,
) ([]models.ReelComment, error) {
	var publicReelExists bool

	err := r.db.QueryRow(
		ctx,
		`
			SELECT EXISTS (
				SELECT 1
				FROM reels
				WHERE id = $1
				  AND visibility = 'PUBLIC'
				  AND processing_status = 'READY'
				  AND moderation_status = 'APPROVED'
				  AND published_at IS NOT NULL
				  AND published_at <= NOW()
				  AND deleted_at IS NULL
			)
		`,
		reelID,
	).Scan(
		&publicReelExists,
	)
	if err != nil {
		return nil, err
	}

	if !publicReelExists {
		return nil,
			ErrReelCommentReelNotFound
	}

	rows, err := r.db.Query(
		ctx,
		`
			SELECT
				rc.id,
				rc.reel_id,
				rc.user_id,
				rc.parent_comment_id,

				CASE
					WHEN rc.deleted_at IS NOT NULL
						THEN 'Comment deleted'
					ELSE rc.body
				END,

				rc.created_at,
				rc.updated_at,
				rc.deleted_at IS NOT NULL,

				(
					rc.deleted_at IS NULL
					AND rc.updated_at > rc.created_at
				),

				COALESCE(
					NULLIF(BTRIM(a.name), ''),
					NULLIF(BTRIM(u.name), ''),
					'Salem-X User'
				),

				NULLIF(BTRIM(a.profile_image_url), '')

			FROM reel_comments rc

			JOIN users u
				ON u.id = rc.user_id

			LEFT JOIN artists a
				ON a.user_id = u.id

			WHERE rc.reel_id = $1
			  AND rc.parent_comment_id IS NULL
			  AND (
					rc.deleted_at IS NULL
					OR EXISTS (
						SELECT 1
						FROM reel_comments child
						WHERE child.parent_comment_id = rc.id
						  AND child.deleted_at IS NULL
					)
			  )
			  AND ($2::bigint IS NULL OR rc.id < $2)

			ORDER BY rc.id DESC

			LIMIT $3
		`,
		reelID,
		cursorID,
		limit,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	comments := make(
		[]models.ReelComment,
		0,
		limit,
	)

	for rows.Next() {
		comment, err := scanReelComment(rows)
		if err != nil {
			return nil, err
		}

		comments = append(
			comments,
			comment,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(comments) == 0 {
		return comments, nil
	}

	rootIDs := make(
		[]int64,
		0,
		len(comments),
	)

	rootIndex := make(
		map[int64]int,
		len(comments),
	)

	for index := range comments {
		rootIDs = append(
			rootIDs,
			comments[index].ID,
		)

		rootIndex[comments[index].ID] = index
	}

	replyRows, err := r.db.Query(
		ctx,
		`
			SELECT
				rc.id,
				rc.reel_id,
				rc.user_id,
				rc.parent_comment_id,
				rc.body,
				rc.created_at,
				rc.updated_at,
				FALSE,
				rc.updated_at > rc.created_at,

				COALESCE(
					NULLIF(BTRIM(a.name), ''),
					NULLIF(BTRIM(u.name), ''),
					'Salem-X User'
				),

				NULLIF(BTRIM(a.profile_image_url), '')

			FROM reel_comments rc

			JOIN users u
				ON u.id = rc.user_id

			LEFT JOIN artists a
				ON a.user_id = u.id

			WHERE rc.reel_id = $1
			  AND rc.deleted_at IS NULL
			  AND rc.parent_comment_id = ANY($2::bigint[])

			ORDER BY
				rc.parent_comment_id ASC,
				rc.created_at ASC,
				rc.id ASC
		`,
		reelID,
		rootIDs,
	)
	if err != nil {
		return nil, err
	}

	defer replyRows.Close()

	for replyRows.Next() {
		reply, err := scanReelComment(
			replyRows,
		)
		if err != nil {
			return nil, err
		}

		if reply.ParentCommentID == nil {
			continue
		}

		index, exists :=
			rootIndex[*reply.ParentCommentID]

		if !exists {
			continue
		}

		comments[index].Replies = append(
			comments[index].Replies,
			reply,
		)
	}

	if err := replyRows.Err(); err != nil {
		return nil, err
	}

	commentPointers := make(
		map[int64]*models.ReelComment,
	)

	for rootPosition := range comments {
		root := &comments[rootPosition]

		commentPointers[root.ID] = root

		for replyPosition := range root.Replies {
			reply := &root.Replies[replyPosition]

			commentPointers[reply.ID] = reply
		}
	}

	commentIDs := make(
		[]int64,
		0,
		len(commentPointers),
	)

	for commentID := range commentPointers {
		commentIDs = append(
			commentIDs,
			commentID,
		)
	}

	if err := r.populateReplyTargets(
		ctx,
		commentPointers,
		commentIDs,
	); err != nil {
		return nil, err
	}

	if err := r.populateReactions(
		ctx,
		commentPointers,
		commentIDs,
		viewerUserID,
	); err != nil {
		return nil, err
	}

	return comments, nil
}

func (r *ReelCommentRepository) populateReplyTargets(
	ctx context.Context,
	comments map[int64]*models.ReelComment,
	commentIDs []int64,
) error {
	if len(commentIDs) == 0 {
		return nil
	}

	rows, err := r.db.Query(
		ctx,
		`
			SELECT
				rc.id,
				target.id,
				target.user_id,
				COALESCE(
					NULLIF(BTRIM(target_artist.name), ''),
					NULLIF(BTRIM(target_user.name), ''),
					'Salem-X User'
				),
				NULLIF(
					BTRIM(target_artist.profile_image_url),
					''
				),
				target_artist.id
			FROM reel_comments rc
			JOIN reel_comments target
			  ON target.id = rc.reply_to_comment_id
			 AND target.reel_id = rc.reel_id
			JOIN users target_user
			  ON target_user.id = target.user_id
			LEFT JOIN artists target_artist
			  ON target_artist.user_id = target_user.id
			WHERE rc.id = ANY($1::bigint[])
			  AND rc.reply_to_comment_id IS NOT NULL
		`,
		commentIDs,
	)
	if err != nil {
		return err
	}
	defer rows.Close()

	for rows.Next() {
		var (
			commentID int64
			replyTo   models.ReelCommentReplyTo
		)

		if err := rows.Scan(
			&commentID,
			&replyTo.CommentID,
			&replyTo.UserID,
			&replyTo.Name,
			&replyTo.Avatar,
			&replyTo.ArtistID,
		); err != nil {
			return err
		}

		comment := comments[commentID]
		if comment == nil {
			continue
		}

		comment.ReplyTo = &replyTo
	}

	return rows.Err()
}

func scanReelComment(
	scanner interface {
		Scan(dest ...any) error
	},
) (models.ReelComment, error) {
	var comment models.ReelComment

	err := scanner.Scan(
		&comment.ID,
		&comment.ReelID,
		&comment.UserID,
		&comment.ParentCommentID,
		&comment.Body,
		&comment.CreatedAt,
		&comment.UpdatedAt,
		&comment.Deleted,
		&comment.Edited,
		&comment.Author.Name,
		&comment.Author.Avatar,
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	comment.Author.UserID =
		comment.UserID

	comment.ReactionCounts =
		map[string]int64{}

	return comment, nil
}

func (r *ReelCommentRepository) populateReactions(
	ctx context.Context,
	comments map[int64]*models.ReelComment,
	commentIDs []int64,
	viewerUserID int,
) error {
	if len(commentIDs) == 0 {
		return nil
	}

	rows, err := r.db.Query(
		ctx,
		`
			SELECT
				comment_id,
				reaction_type,
				COUNT(*)
			FROM reel_comment_reactions
			WHERE comment_id = ANY($1::bigint[])
			GROUP BY
				comment_id,
				reaction_type
		`,
		commentIDs,
	)
	if err != nil {
		return err
	}

	defer rows.Close()

	for rows.Next() {
		var commentID int64
		var reactionType string
		var count int64

		if err := rows.Scan(
			&commentID,
			&reactionType,
			&count,
		); err != nil {
			return err
		}

		comment := comments[commentID]
		if comment == nil || comment.Deleted {
			continue
		}

		comment.ReactionCounts[reactionType] = count
	}

	if err := rows.Err(); err != nil {
		return err
	}

	if viewerUserID <= 0 {
		return nil
	}

	viewerRows, err := r.db.Query(
		ctx,
		`
			SELECT
				comment_id,
				reaction_type
			FROM reel_comment_reactions
			WHERE comment_id = ANY($1::bigint[])
			  AND user_id = $2
		`,
		commentIDs,
		viewerUserID,
	)
	if err != nil {
		return err
	}

	defer viewerRows.Close()

	for viewerRows.Next() {
		var commentID int64
		var reactionType string

		if err := viewerRows.Scan(
			&commentID,
			&reactionType,
		); err != nil {
			return err
		}

		comment := comments[commentID]
		if comment == nil || comment.Deleted {
			continue
		}

		value := reactionType
		comment.ViewerReaction = &value
	}

	return viewerRows.Err()
}

func (r *ReelCommentRepository) Update(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
	body string,
) (models.ReelComment, error) {
	tx, err := r.db.BeginTx(
		ctx,
		pgx.TxOptions{},
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var ownerID int64
	var deletedAt *time.Time

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				user_id,
				deleted_at
			FROM reel_comments
			WHERE id = $1
			  AND reel_id = $2
			FOR UPDATE
		`,
		commentID,
		reelID,
	).Scan(
		&ownerID,
		&deletedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return models.ReelComment{},
			ErrReelCommentNotFound
	}
	if err != nil {
		return models.ReelComment{}, err
	}

	if ownerID != int64(userID) {
		return models.ReelComment{},
			ErrReelCommentForbidden
	}

	if deletedAt != nil {
		return models.ReelComment{},
			ErrReelCommentNotFound
	}

	var comment models.ReelComment

	err = tx.QueryRow(
		ctx,
		`
			UPDATE reel_comments
			SET
				body = $1,
				updated_at = NOW()
			WHERE id = $2
			  AND reel_id = $3
			  AND deleted_at IS NULL
			RETURNING
				id,
				reel_id,
				user_id,
				parent_comment_id,
				body,
				created_at,
				updated_at
		`,
		body,
		commentID,
		reelID,
	).Scan(
		&comment.ID,
		&comment.ReelID,
		&comment.UserID,
		&comment.ParentCommentID,
		&comment.Body,
		&comment.CreatedAt,
		&comment.UpdatedAt,
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				COALESCE(
					NULLIF(BTRIM(a.name), ''),
					NULLIF(BTRIM(u.name), ''),
					'Salem-X User'
				),
				NULLIF(BTRIM(a.profile_image_url), '')
			FROM users u
			LEFT JOIN artists a
				ON a.user_id = u.id
			WHERE u.id = $1
		`,
		userID,
	).Scan(
		&comment.Author.Name,
		&comment.Author.Avatar,
	)
	if err != nil {
		return models.ReelComment{}, err
	}

	comment.Author.UserID = int64(userID)
	comment.Edited = true
	comment.ReactionCounts = map[string]int64{}

	if err := tx.Commit(ctx); err != nil {
		return models.ReelComment{}, err
	}

	return comment, nil
}

func (r *ReelCommentRepository) Delete(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
) error {
	tx, err := r.db.BeginTx(
		ctx,
		pgx.TxOptions{},
	)
	if err != nil {
		return err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var ownerID int64
	var deletedAt *time.Time

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				user_id,
				deleted_at
			FROM reel_comments
			WHERE id = $1
			  AND reel_id = $2
			FOR UPDATE
		`,
		commentID,
		reelID,
	).Scan(
		&ownerID,
		&deletedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return ErrReelCommentNotFound
	}
	if err != nil {
		return err
	}

	if ownerID != int64(userID) {
		return ErrReelCommentForbidden
	}

	if deletedAt != nil {
		if err := tx.Commit(ctx); err != nil {
			return err
		}

		return nil
	}

	commandTag, err := tx.Exec(
		ctx,
		`
			UPDATE reel_comments
			SET
				deleted_at = NOW(),
				updated_at = NOW()
			WHERE id = $1
			  AND deleted_at IS NULL
		`,
		commentID,
	)
	if err != nil {
		return err
	}

	if commandTag.RowsAffected() > 0 {
		_, err = tx.Exec(
			ctx,
			`
				UPDATE reels
				SET comment_count =
					GREATEST(
						comment_count - 1,
						0
					)
				WHERE id = $1
			`,
			reelID,
		)
		if err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (r *ReelCommentRepository) ListReactors(
	ctx context.Context,
	reelID int64,
	commentID int64,
	ownerUserID int,
	reactionType string,
	limit int,
) (models.ReelCommentReactorsResponse, error) {
	var (
		commentOwnerID int64
		deletedAt      *time.Time
	)

	err := r.db.QueryRow(
		ctx,
		`
			SELECT
				rc.user_id,
				rc.deleted_at
			FROM reel_comments rc
			JOIN reels r
			  ON r.id = rc.reel_id
			WHERE rc.id = $1
			  AND rc.reel_id = $2
			  AND r.visibility = 'PUBLIC'
			  AND r.processing_status = 'READY'
			  AND r.moderation_status = 'APPROVED'
			  AND r.published_at IS NOT NULL
			  AND r.published_at <= NOW()
			  AND r.deleted_at IS NULL
		`,
		commentID,
		reelID,
	).Scan(
		&commentOwnerID,
		&deletedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return models.ReelCommentReactorsResponse{},
			ErrReelCommentNotFound
	}
	if err != nil {
		return models.ReelCommentReactorsResponse{}, err
	}

	if deletedAt != nil {
		return models.ReelCommentReactorsResponse{},
			ErrReelCommentNotFound
	}

	if commentOwnerID != int64(ownerUserID) {
		return models.ReelCommentReactorsResponse{},
			ErrReelCommentForbidden
	}

	var count int64

	err = r.db.QueryRow(
		ctx,
		`
			SELECT COUNT(*)
			FROM reel_comment_reactions
			WHERE comment_id = $1
			  AND reaction_type = $2
		`,
		commentID,
		reactionType,
	).Scan(&count)
	if err != nil {
		return models.ReelCommentReactorsResponse{}, err
	}

	rows, err := r.db.Query(
		ctx,
		`
			SELECT
				u.id,
				COALESCE(
					NULLIF(BTRIM(a.name), ''),
					NULLIF(BTRIM(u.name), ''),
					'Salem-X User'
				),
				NULLIF(BTRIM(a.profile_image_url), ''),
				a.id
			FROM reel_comment_reactions rcr
			JOIN users u
			  ON u.id = rcr.user_id
			LEFT JOIN artists a
			  ON a.user_id = u.id
			WHERE rcr.comment_id = $1
			  AND rcr.reaction_type = $2
			ORDER BY
				rcr.created_at DESC,
				rcr.user_id DESC
			LIMIT $3
		`,
		commentID,
		reactionType,
		limit,
	)
	if err != nil {
		return models.ReelCommentReactorsResponse{}, err
	}
	defer rows.Close()

	users := make([]models.ReelCommentReactor, 0)

	for rows.Next() {
		var reactor models.ReelCommentReactor

		if err := rows.Scan(
			&reactor.UserID,
			&reactor.Name,
			&reactor.Avatar,
			&reactor.ArtistID,
		); err != nil {
			return models.ReelCommentReactorsResponse{}, err
		}

		users = append(users, reactor)
	}

	if err := rows.Err(); err != nil {
		return models.ReelCommentReactorsResponse{}, err
	}

	return models.ReelCommentReactorsResponse{
		ReactionType: reactionType,
		Count:        count,
		Users:        users,
	}, nil
}

func (r *ReelCommentRepository) SetReaction(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
	reactionType string,
) (models.ReelCommentReactionState, error) {
	var available bool

	err := r.db.QueryRow(
		ctx,
		`
			SELECT EXISTS (
				SELECT 1
				FROM reel_comments rc
				JOIN reels r
					ON r.id = rc.reel_id
				WHERE rc.id = $1
				  AND rc.reel_id = $2
				  AND rc.deleted_at IS NULL
				  AND r.visibility = 'PUBLIC'
				  AND r.processing_status = 'READY'
				  AND r.moderation_status = 'APPROVED'
				  AND r.published_at IS NOT NULL
				  AND r.published_at <= NOW()
				  AND r.deleted_at IS NULL
			)
		`,
		commentID,
		reelID,
	).Scan(
		&available,
	)
	if err != nil {
		return models.ReelCommentReactionState{}, err
	}

	if !available {
		return models.ReelCommentReactionState{},
			ErrReelCommentNotFound
	}

	_, err = r.db.Exec(
		ctx,
		`
			INSERT INTO reel_comment_reactions (
				comment_id,
				user_id,
				reaction_type
			)
			VALUES ($1, $2, $3)
			ON CONFLICT (
				comment_id,
				user_id
			)
			DO UPDATE SET
				reaction_type = EXCLUDED.reaction_type,
				updated_at = NOW()
		`,
		commentID,
		userID,
		reactionType,
	)
	if err != nil {
		return models.ReelCommentReactionState{}, err
	}

	return r.getReactionState(
		ctx,
		commentID,
		userID,
	)
}

func (r *ReelCommentRepository) RemoveReaction(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
) (models.ReelCommentReactionState, error) {
	var exists bool

	err := r.db.QueryRow(
		ctx,
		`
			SELECT EXISTS (
				SELECT 1
				FROM reel_comments
				WHERE id = $1
				  AND reel_id = $2
				  AND deleted_at IS NULL
			)
		`,
		commentID,
		reelID,
	).Scan(
		&exists,
	)
	if err != nil {
		return models.ReelCommentReactionState{}, err
	}

	if !exists {
		return models.ReelCommentReactionState{},
			ErrReelCommentNotFound
	}

	_, err = r.db.Exec(
		ctx,
		`
			DELETE FROM reel_comment_reactions
			WHERE comment_id = $1
			  AND user_id = $2
		`,
		commentID,
		userID,
	)
	if err != nil {
		return models.ReelCommentReactionState{}, err
	}

	return r.getReactionState(
		ctx,
		commentID,
		userID,
	)
}

func (r *ReelCommentRepository) getReactionState(
	ctx context.Context,
	commentID int64,
	userID int,
) (models.ReelCommentReactionState, error) {
	state := models.ReelCommentReactionState{
		Counts: map[string]int64{},
	}

	rows, err := r.db.Query(
		ctx,
		`
			SELECT
				reaction_type,
				COUNT(*)
			FROM reel_comment_reactions
			WHERE comment_id = $1
			GROUP BY reaction_type
		`,
		commentID,
	)
	if err != nil {
		return state, err
	}

	defer rows.Close()

	for rows.Next() {
		var reactionType string
		var count int64

		if err := rows.Scan(
			&reactionType,
			&count,
		); err != nil {
			return state, err
		}

		state.Counts[reactionType] = count
		state.Total += count
	}

	if err := rows.Err(); err != nil {
		return state, err
	}

	if userID > 0 {
		var reaction string

		err := r.db.QueryRow(
			ctx,
			`
				SELECT reaction_type
				FROM reel_comment_reactions
				WHERE comment_id = $1
				  AND user_id = $2
			`,
			commentID,
			userID,
		).Scan(
			&reaction,
		)

		if err == nil {
			state.ViewerReaction = &reaction
		} else if !errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return state, err
		}
	}

	return state, nil
}
