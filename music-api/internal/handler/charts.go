package handler

import (
	"log"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/models"
	"music-api/internal/services"
)

// ChartsHandler handles public Salem-X Charts HTTP endpoints.
type ChartsHandler struct {
	Service *services.ChartsService
}

// NewChartsHandler creates a ChartsHandler backed by service.
func NewChartsHandler(service *services.ChartsService) *ChartsHandler {
	return &ChartsHandler{Service: service}
}

// GetCharts handles GET /api/v1/charts.
func (h *ChartsHandler) GetCharts(w http.ResponseWriter, r *http.Request) {
	limit := models.DefaultChartsLimit
	if rawLimit := strings.TrimSpace(r.URL.Query().Get("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 || parsed > models.MaxChartsLimit {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_LIMIT",
				"limit must be between 1 and 50",
			)
			return
		}
		limit = parsed
	}

	result, err := h.Service.GetCharts(r.Context(), limit)
	if err != nil {
		log.Printf("GetCharts failed: %v", err)
		WriteError(
			w,
			http.StatusInternalServerError,
			"CHARTS_FAILED",
			"failed to load Salem-X charts",
		)
		return
	}

	WriteJSON(w, http.StatusOK, result)
}
