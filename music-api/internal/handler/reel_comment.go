package handler

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type ReelCommentHandler struct {
	service *services.ReelCommentService
}

func NewReelCommentHandler(
	service *services.ReelCommentService,
) *ReelCommentHandler {
	return &ReelCommentHandler{
		service: service,
	}
}

type createReelCommentRequest struct {
	Body string `json:"body"`

	ParentCommentID *int64 `json:"parent_comment_id,omitempty"`
}

type updateReelCommentRequest struct {
	Body string `json:"body"`
}

type setReelCommentReactionRequest struct {
	ReactionType string `json:"reaction_type"`
}

func decodeReelCommentJSON(
	r *http.Request,
	target any,
) error {
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(target); err != nil {
		return err
	}

	var extra any

	err := decoder.Decode(&extra)

	if errors.Is(err, io.EOF) {
		return nil
	}

	if err == nil {
		return errors.New(
			"request body contains multiple JSON values",
		)
	}

	return err
}

func (h *ReelCommentHandler) List(
	w http.ResponseWriter,
	r *http.Request,
) {
	reelID, ok :=
		parsePositiveReelID(
			w,
			r.PathValue("id"),
		)
	if !ok {
		return
	}

	limit := 20

	if rawLimit :=
		strings.TrimSpace(
			r.URL.Query().Get("limit"),
		); rawLimit != "" {

		parsed, err :=
			strconv.Atoi(rawLimit)

		if err != nil || parsed <= 0 {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_LIMIT",
				"limit must be a positive integer",
			)
			return
		}

		limit = parsed
	}

	var cursorID *int64

	if rawCursor :=
		strings.TrimSpace(
			r.URL.Query().Get("cursor"),
		); rawCursor != "" {

		parsed, err :=
			strconv.ParseInt(
				rawCursor,
				10,
				64,
			)

		if err != nil || parsed <= 0 {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_CURSOR",
				"invalid comment cursor",
			)
			return
		}

		cursorID = &parsed
	}

	viewerUserID := 0

	if authenticatedUserID, exists :=
		middleware.UserIDFromContext(
			r.Context(),
		); exists {

		viewerUserID =
			authenticatedUserID
	}

	result, err :=
		h.service.List(
			r.Context(),
			reelID,
			viewerUserID,
			cursorID,
			limit,
		)

	writeReelCommentListResult(
		w,
		result,
		err,
	)
}

func (h *ReelCommentHandler) Create(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	reelID, ok :=
		parsePositiveReelID(
			w,
			r.PathValue("id"),
		)
	if !ok {
		return
	}

	var input createReelCommentRequest

	if err := decodeReelCommentJSON(
		r,
		&input,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST_BODY",
			"invalid request body",
		)
		return
	}

	comment, err :=
		h.service.Create(
			r.Context(),
			reelID,
			userID,
			input.ParentCommentID,
			input.Body,
		)

	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelComment,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_COMMENT",
			"comment must contain between 1 and 1000 characters",
		)

	case errors.Is(
		err,
		services.ErrReelCommentReelNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"REEL_NOT_FOUND",
			"reel not found",
		)

	case errors.Is(
		err,
		services.ErrReelCommentParentNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"PARENT_COMMENT_NOT_FOUND",
			"parent comment not found",
		)

	case err != nil:
		log.Printf(
			"create reel comment failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to create comment",
		)

	default:
		WriteJSON(
			w,
			http.StatusCreated,
			comment,
		)
	}
}

func (h *ReelCommentHandler) Update(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	reelID, ok :=
		parsePositiveReelID(
			w,
			r.PathValue("id"),
		)
	if !ok {
		return
	}

	commentID, ok :=
		parsePositiveCommentID(
			w,
			r.PathValue("commentID"),
		)
	if !ok {
		return
	}

	var input updateReelCommentRequest

	if err := decodeReelCommentJSON(
		r,
		&input,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST_BODY",
			"invalid request body",
		)
		return
	}

	comment, err :=
		h.service.Update(
			r.Context(),
			reelID,
			commentID,
			userID,
			input.Body,
		)

	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelComment,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_COMMENT",
			"comment must contain between 1 and 1000 characters",
		)

	case errors.Is(
		err,
		services.ErrReelCommentNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"COMMENT_NOT_FOUND",
			"comment not found",
		)

	case errors.Is(
		err,
		services.ErrReelCommentForbidden,
	):
		WriteError(
			w,
			http.StatusForbidden,
			"COMMENT_FORBIDDEN",
			"you can only edit your own comment",
		)

	case err != nil:
		log.Printf(
			"update reel comment failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to update comment",
		)

	default:
		WriteJSON(
			w,
			http.StatusOK,
			comment,
		)
	}
}

func (h *ReelCommentHandler) Delete(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	reelID, ok :=
		parsePositiveReelID(
			w,
			r.PathValue("id"),
		)
	if !ok {
		return
	}

	commentID, ok :=
		parsePositiveCommentID(
			w,
			r.PathValue("commentID"),
		)
	if !ok {
		return
	}

	err :=
		h.service.Delete(
			r.Context(),
			reelID,
			commentID,
			userID,
		)

	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelComment,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_COMMENT",
			"invalid comment request",
		)

	case errors.Is(
		err,
		services.ErrReelCommentNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"COMMENT_NOT_FOUND",
			"comment not found",
		)

	case errors.Is(
		err,
		services.ErrReelCommentForbidden,
	):
		WriteError(
			w,
			http.StatusForbidden,
			"COMMENT_FORBIDDEN",
			"you can only delete your own comment",
		)

	case err != nil:
		log.Printf(
			"delete reel comment failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to delete comment",
		)

	default:
		w.WriteHeader(
			http.StatusNoContent,
		)
	}
}

func (h *ReelCommentHandler) ListReactors(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	reelID, ok :=
		parsePositiveReelID(
			w,
			r.PathValue("id"),
		)
	if !ok {
		return
	}

	commentID, ok :=
		parsePositiveCommentID(
			w,
			r.PathValue("commentID"),
		)
	if !ok {
		return
	}

	reactionType :=
		r.URL.Query().Get("type")

	limit := 50

	if rawLimit :=
		strings.TrimSpace(
			r.URL.Query().Get("limit"),
		); rawLimit != "" {

		parsed, err :=
			strconv.Atoi(rawLimit)

		if err != nil ||
			parsed <= 0 ||
			parsed > 100 {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REACTION_LIMIT",
				"limit must be between 1 and 100",
			)
			return
		}

		limit = parsed
	}

	result, err :=
		h.service.ListReactors(
			r.Context(),
			reelID,
			commentID,
			userID,
			reactionType,
			limit,
		)

	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelCommentReaction,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REACTION",
			"invalid reaction type",
		)

	case errors.Is(
		err,
		services.ErrReelCommentNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"COMMENT_NOT_FOUND",
			"comment not found",
		)

	case errors.Is(
		err,
		services.ErrReelCommentForbidden,
	):
		WriteError(
			w,
			http.StatusForbidden,
			"REACTION_LIST_FORBIDDEN",
			"only the comment owner can view who reacted",
		)

	case err != nil:
		log.Printf(
			"list reel comment reactors failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to load reactions",
		)

	default:
		WriteJSON(
			w,
			http.StatusOK,
			result,
		)
	}
}

func (h *ReelCommentHandler) SetReaction(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	reelID, ok :=
		parsePositiveReelID(
			w,
			r.PathValue("id"),
		)
	if !ok {
		return
	}

	commentID, ok :=
		parsePositiveCommentID(
			w,
			r.PathValue("commentID"),
		)
	if !ok {
		return
	}

	var input setReelCommentReactionRequest

	if err := decodeReelCommentJSON(
		r,
		&input,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST_BODY",
			"invalid request body",
		)
		return
	}

	state, err :=
		h.service.SetReaction(
			r.Context(),
			reelID,
			commentID,
			userID,
			input.ReactionType,
		)

	writeReelCommentReactionResult(
		w,
		state,
		err,
	)
}

func (h *ReelCommentHandler) RemoveReaction(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	reelID, ok :=
		parsePositiveReelID(
			w,
			r.PathValue("id"),
		)
	if !ok {
		return
	}

	commentID, ok :=
		parsePositiveCommentID(
			w,
			r.PathValue("commentID"),
		)
	if !ok {
		return
	}

	state, err :=
		h.service.RemoveReaction(
			r.Context(),
			reelID,
			commentID,
			userID,
		)

	writeReelCommentReactionResult(
		w,
		state,
		err,
	)
}

func parsePositiveReelID(
	w http.ResponseWriter,
	raw string,
) (int64, bool) {
	reelID, err :=
		strconv.ParseInt(
			strings.TrimSpace(raw),
			10,
			64,
		)

	if err != nil || reelID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_ID",
			"invalid reel ID",
		)

		return 0, false
	}

	return reelID, true
}

func parsePositiveCommentID(
	w http.ResponseWriter,
	raw string,
) (int64, bool) {
	commentID, err :=
		strconv.ParseInt(
			strings.TrimSpace(raw),
			10,
			64,
		)

	if err != nil || commentID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_COMMENT_ID",
			"invalid comment ID",
		)

		return 0, false
	}

	return commentID, true
}

func writeReelCommentListResult(
	w http.ResponseWriter,
	result any,
	err error,
) {
	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelComment,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_COMMENT_REQUEST",
			"invalid comment request",
		)

	case errors.Is(
		err,
		services.ErrReelCommentReelNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"REEL_NOT_FOUND",
			"reel not found",
		)

	case err != nil:
		log.Printf(
			"list reel comments failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to load comments",
		)

	default:
		WriteJSON(
			w,
			http.StatusOK,
			result,
		)
	}
}

func writeReelCommentReactionResult(
	w http.ResponseWriter,
	result any,
	err error,
) {
	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelCommentReaction,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REACTION",
			"reaction_type must be LOVE, LIKE, LAUGH, FIRE, WOW, or SAD",
		)

	case errors.Is(
		err,
		services.ErrReelCommentNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"COMMENT_NOT_FOUND",
			"comment not found",
		)

	case err != nil:
		log.Printf(
			"reel comment reaction failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to update comment reaction",
		)

	default:
		WriteJSON(
			w,
			http.StatusOK,
			result,
		)
	}
}
