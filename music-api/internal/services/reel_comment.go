package services

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	ErrInvalidReelComment = errors.New(
		"invalid reel comment",
	)

	ErrReelCommentReelNotFound = errors.New(
		"reel not found",
	)

	ErrReelCommentNotFound = errors.New(
		"comment not found",
	)

	ErrReelCommentParentNotFound = errors.New(
		"parent comment not found",
	)

	ErrReelCommentForbidden = errors.New(
		"comment does not belong to user",
	)

	ErrInvalidReelCommentReaction = errors.New(
		"invalid reel comment reaction",
	)
)

var allowedReelCommentReactions = map[string]struct{}{
	"LOVE":  {},
	"LIKE":  {},
	"LAUGH": {},
	"FIRE":  {},
	"WOW":   {},
	"SAD":   {},
}

type ReelCommentService struct {
	repo *repository.ReelCommentRepository
}

func NewReelCommentService(
	repo *repository.ReelCommentRepository,
) *ReelCommentService {
	return &ReelCommentService{
		repo: repo,
	}
}

func (s *ReelCommentService) Create(
	ctx context.Context,
	reelID int64,
	userID int,
	parentCommentID *int64,
	body string,
) (models.ReelComment, error) {
	body = strings.TrimSpace(body)

	if reelID <= 0 ||
		userID <= 0 ||
		body == "" ||
		utf8.RuneCountInString(body) > 1000 {
		return models.ReelComment{},
			ErrInvalidReelComment
	}

	if parentCommentID != nil &&
		*parentCommentID <= 0 {
		return models.ReelComment{},
			ErrInvalidReelComment
	}

	comment, err :=
		s.repo.Create(
			ctx,
			reelID,
			userID,
			parentCommentID,
			body,
		)

	switch {
	case errors.Is(
		err,
		repository.ErrReelCommentReelNotFound,
	):
		return models.ReelComment{},
			ErrReelCommentReelNotFound

	case errors.Is(
		err,
		repository.ErrReelCommentParentNotFound,
	):
		return models.ReelComment{},
			ErrReelCommentParentNotFound

	default:
		return comment, err
	}
}

func (s *ReelCommentService) List(
	ctx context.Context,
	reelID int64,
	viewerUserID int,
	cursorID *int64,
	limit int,
) (models.ReelCommentsResponse, error) {
	if reelID <= 0 ||
		viewerUserID < 0 ||
		limit <= 0 {
		return models.ReelCommentsResponse{},
			ErrInvalidReelComment
	}

	if limit > 50 {
		limit = 50
	}

	items, err :=
		s.repo.List(
			ctx,
			reelID,
			viewerUserID,
			cursorID,
			limit+1,
		)

	if errors.Is(
		err,
		repository.ErrReelCommentReelNotFound,
	) {
		return models.ReelCommentsResponse{},
			ErrReelCommentReelNotFound
	}

	if err != nil {
		return models.ReelCommentsResponse{},
			err
	}

	response := models.ReelCommentsResponse{
		Items: items,
	}

	if len(items) > limit {
		response.HasMore = true
		response.Items = items[:limit]

		nextCursor :=
			response.Items[len(response.Items)-1].ID

		response.NextCursor =
			&nextCursor
	}

	return response, nil
}

func (s *ReelCommentService) Update(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
	body string,
) (models.ReelComment, error) {
	body = strings.TrimSpace(body)

	if reelID <= 0 ||
		commentID <= 0 ||
		userID <= 0 ||
		body == "" ||
		utf8.RuneCountInString(body) > 1000 {
		return models.ReelComment{},
			ErrInvalidReelComment
	}

	comment, err :=
		s.repo.Update(
			ctx,
			reelID,
			commentID,
			userID,
			body,
		)

	switch {
	case errors.Is(
		err,
		repository.ErrReelCommentNotFound,
	):
		return models.ReelComment{},
			ErrReelCommentNotFound

	case errors.Is(
		err,
		repository.ErrReelCommentForbidden,
	):
		return models.ReelComment{},
			ErrReelCommentForbidden

	default:
		return comment, err
	}
}

func (s *ReelCommentService) Delete(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
) error {
	if reelID <= 0 ||
		commentID <= 0 ||
		userID <= 0 {
		return ErrInvalidReelComment
	}

	err :=
		s.repo.Delete(
			ctx,
			reelID,
			commentID,
			userID,
		)

	switch {
	case errors.Is(
		err,
		repository.ErrReelCommentNotFound,
	):
		return ErrReelCommentNotFound

	case errors.Is(
		err,
		repository.ErrReelCommentForbidden,
	):
		return ErrReelCommentForbidden

	default:
		return err
	}
}

func (s *ReelCommentService) ListReactors(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
	reactionType string,
	limit int,
) (models.ReelCommentReactorsResponse, error) {
	reactionType = strings.ToUpper(
		strings.TrimSpace(reactionType),
	)

	if reelID <= 0 ||
		commentID <= 0 ||
		userID <= 0 {
		return models.ReelCommentReactorsResponse{},
			ErrInvalidReelCommentReaction
	}

	if _, exists :=
		allowedReelCommentReactions[reactionType]; !exists {
		return models.ReelCommentReactorsResponse{},
			ErrInvalidReelCommentReaction
	}

	if limit <= 0 {
		limit = 50
	}

	if limit > 100 {
		limit = 100
	}

	result, err := s.repo.ListReactors(
		ctx,
		reelID,
		commentID,
		userID,
		reactionType,
		limit,
	)

	switch {
	case errors.Is(
		err,
		repository.ErrReelCommentNotFound,
	):
		return models.ReelCommentReactorsResponse{},
			ErrReelCommentNotFound

	case errors.Is(
		err,
		repository.ErrReelCommentForbidden,
	):
		return models.ReelCommentReactorsResponse{},
			ErrReelCommentForbidden

	default:
		return result, err
	}
}

func (s *ReelCommentService) SetReaction(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
	reactionType string,
) (models.ReelCommentReactionState, error) {
	reactionType =
		strings.ToUpper(
			strings.TrimSpace(
				reactionType,
			),
		)

	if reelID <= 0 ||
		commentID <= 0 ||
		userID <= 0 {
		return models.ReelCommentReactionState{},
			ErrInvalidReelCommentReaction
	}

	if _, exists :=
		allowedReelCommentReactions[reactionType]; !exists {

		return models.ReelCommentReactionState{},
			ErrInvalidReelCommentReaction
	}

	state, err :=
		s.repo.SetReaction(
			ctx,
			reelID,
			commentID,
			userID,
			reactionType,
		)

	if errors.Is(
		err,
		repository.ErrReelCommentNotFound,
	) {
		return models.ReelCommentReactionState{},
			ErrReelCommentNotFound
	}

	return state, err
}

func (s *ReelCommentService) RemoveReaction(
	ctx context.Context,
	reelID int64,
	commentID int64,
	userID int,
) (models.ReelCommentReactionState, error) {
	if reelID <= 0 ||
		commentID <= 0 ||
		userID <= 0 {
		return models.ReelCommentReactionState{},
			ErrInvalidReelCommentReaction
	}

	state, err :=
		s.repo.RemoveReaction(
			ctx,
			reelID,
			commentID,
			userID,
		)

	if errors.Is(
		err,
		repository.ErrReelCommentNotFound,
	) {
		return models.ReelCommentReactionState{},
			ErrReelCommentNotFound
	}

	return state, err
}
