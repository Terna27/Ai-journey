package handler

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/services"
)

type AdDeliveryHandler struct {
	deliveryService services.AdDeliveryService
}

func NewAdDeliveryHandler(deliveryService services.AdDeliveryService) *AdDeliveryHandler {
	return &AdDeliveryHandler{
		deliveryService: deliveryService,
	}
}

// GET /api/v1/ads/delivery?placement=...&limit=...&exclude_ids=...
func (h *AdDeliveryHandler) GetDelivery(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		WriteError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "method not allowed")
		return
	}

	placement := strings.TrimSpace(r.URL.Query().Get("placement"))
	if placement == "" {
		WriteError(w, http.StatusBadRequest, "INVALID_INPUT", "query parameter 'placement' is required")
		return
	}

	limit := 1
	if limitStr := strings.TrimSpace(r.URL.Query().Get("limit")); limitStr != "" {
		if parsed, err := strconv.Atoi(limitStr); err == nil && parsed > 0 {
			limit = parsed
		}
	}

	var excludeIDs []int64
	if excludeStr := strings.TrimSpace(r.URL.Query().Get("exclude_ids")); excludeStr != "" {
		parts := strings.Split(excludeStr, ",")
		for _, p := range parts {
			if id, err := strconv.ParseInt(strings.TrimSpace(p), 10, 64); err == nil {
				excludeIDs = append(excludeIDs, id)
			}
		}
	}

	resp, err := h.deliveryService.GetEligibleAds(r.Context(), placement, excludeIDs, limit)
	if err != nil {
		if strings.Contains(err.Error(), "invalid or inactive") || strings.Contains(err.Error(), "required") {
			WriteError(w, http.StatusBadRequest, "INVALID_PLACEMENT", err.Error())
			return
		}
		WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to fetch ad delivery")
		return
	}

	WriteJSON(w, http.StatusOK, resp)
}

// POST /api/v1/ads/events
func (h *AdDeliveryHandler) RecordEvent(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		WriteError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "method not allowed")
		return
	}

	var input models.AdDeliveryEventInput
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		WriteError(w, http.StatusBadRequest, "INVALID_JSON", "invalid request body")
		return
	}

	var userID *int64
	if uID, ok := middleware.UserIDFromContext(r.Context()); ok && uID > 0 {
		converted := int64(uID)
		userID = &converted
	}

	err := h.deliveryService.RecordEvent(r.Context(), input, userID)
	if err != nil {
		switch {
		case strings.Contains(err.Error(), "visibility threshold"):
			WriteError(w, http.StatusUnprocessableEntity, "VISIBILITY_THRESHOLD_NOT_MET", err.Error())
		case strings.Contains(err.Error(), "idempotency key"):
			WriteError(w, http.StatusBadRequest, "MISSING_IDEMPOTENCY_KEY", err.Error())
		case strings.Contains(err.Error(), "invalid ad event type"):
			WriteError(w, http.StatusBadRequest, "INVALID_EVENT_TYPE", err.Error())
		case strings.Contains(err.Error(), "destination url"):
			WriteError(w, http.StatusBadRequest, "INVALID_DESTINATION_URL", err.Error())
		default:
			WriteError(w, http.StatusBadRequest, "INVALID_INPUT", err.Error())
		}
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{
		"success": true,
		"event":   input.EventType,
	})
}
