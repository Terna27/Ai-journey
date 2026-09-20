package handler

import (
	"log"
	"net/http"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type RecommendationHandler struct {
	Service *services.RecommendationService
}

func NewRecommendationHandler(
	service *services.RecommendationService,
) *RecommendationHandler {
	return &RecommendationHandler{
		Service: service,
	}
}

func (h *RecommendationHandler) Popular(
	w http.ResponseWriter,
	r *http.Request,
) {
	result, err :=
		h.Service.Popular(
			r.Context(),
		)

	if err != nil {
		log.Printf(
			"popular recommendations failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"RECOMMENDATIONS_FAILED",
			"failed to load recommendations",
		)

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}

func (h *RecommendationHandler) ForUser(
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

	result, err :=
		h.Service.ForUser(
			r.Context(),
			userID,
		)

	if err != nil {
		log.Printf(
			"user recommendations failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"RECOMMENDATIONS_FAILED",
			"failed to load recommendations",
		)

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}
