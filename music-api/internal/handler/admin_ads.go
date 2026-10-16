package handler

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"
)

type AdminAdsHandler struct {
	Service services.AdminAdsService
}

func NewAdminAdsHandler(service services.AdminAdsService) *AdminAdsHandler {
	return &AdminAdsHandler{Service: service}
}

func writeAdminAdsError(w http.ResponseWriter, operation string, err error) {
	switch {
	case errors.Is(err, services.ErrAdminInsufficientPrivilege):
		WriteError(w, http.StatusForbidden, "SUPER_ADMIN_REQUIRED", "this action requires super administrator privileges")
	case errors.Is(err, repository.ErrPlanHasCampaigns):
		WriteError(w, http.StatusConflict, "PLAN_HAS_CAMPAIGNS", err.Error())
	case errors.Is(err, repository.ErrAdvertisingPlanNotFound):
		WriteError(w, http.StatusNotFound, "PLAN_NOT_FOUND", "advertising plan not found")
	case errors.Is(err, repository.ErrAdCampaignNotFound):
		WriteError(w, http.StatusNotFound, "CAMPAIGN_NOT_FOUND", "ad campaign not found")
	case errors.Is(err, repository.ErrAdCreativeNotFound):
		WriteError(w, http.StatusNotFound, "CREATIVE_NOT_FOUND", "ad creative not found")
	case errors.Is(err, repository.ErrAdPlacementNotFound):
		WriteError(w, http.StatusNotFound, "PLACEMENT_NOT_FOUND", "ad placement not found")
	case errors.Is(err, repository.ErrInvalidStatusTransition):
		WriteError(w, http.StatusBadRequest, "INVALID_STATUS_TRANSITION", err.Error())
	case errors.Is(err, services.ErrInvalidInput):
		WriteError(w, http.StatusBadRequest, "INVALID_INPUT", err.Error())
	default:
		log.Printf("admin ads handler: %s: %v", operation, err)
		WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "an unexpected server error occurred")
	}
}

// GET /api/v1/admin/advertising/overview
func (h *AdminAdsHandler) GetOverview(w http.ResponseWriter, r *http.Request) {
	overview, err := h.Service.GetOverview(r.Context())
	if err != nil {
		writeAdminAdsError(w, "GetOverview", err)
		return
	}
	WriteJSON(w, http.StatusOK, overview)
}

// GET /api/v1/admin/advertising/plans
func (h *AdminAdsHandler) ListPlans(w http.ResponseWriter, r *http.Request) {
	plans, err := h.Service.ListPlans(r.Context())
	if err != nil {
		writeAdminAdsError(w, "ListPlans", err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"plans": plans})
}

// GET /api/v1/admin/advertising/plans/{id}
func (h *AdminAdsHandler) GetPlan(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid plan ID")
		return
	}

	plan, err := h.Service.GetPlan(r.Context(), id)
	if err != nil {
		writeAdminAdsError(w, "GetPlan", err)
		return
	}
	WriteJSON(w, http.StatusOK, plan)
}

// POST /api/v1/admin/advertising/plans
func (h *AdminAdsHandler) CreatePlan(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)

	var input models.CreateAdvertisingPlanInput
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		WriteError(w, http.StatusBadRequest, "INVALID_JSON", "invalid request body")
		return
	}

	plan, err := h.Service.CreatePlan(r.Context(), actor, input)
	if err != nil {
		writeAdminAdsError(w, "CreatePlan", err)
		return
	}
	WriteJSON(w, http.StatusCreated, plan)
}

// PATCH /api/v1/admin/advertising/plans/{id}
func (h *AdminAdsHandler) UpdatePlan(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid plan ID")
		return
	}

	var input models.UpdateAdvertisingPlanInput
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		WriteError(w, http.StatusBadRequest, "INVALID_JSON", "invalid request body")
		return
	}

	plan, err := h.Service.UpdatePlan(r.Context(), actor, id, input)
	if err != nil {
		writeAdminAdsError(w, "UpdatePlan", err)
		return
	}
	WriteJSON(w, http.StatusOK, plan)
}

// POST /api/v1/admin/advertising/plans/{id}/activate
func (h *AdminAdsHandler) ActivatePlan(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid plan ID")
		return
	}

	plan, err := h.Service.SetPlanActive(r.Context(), actor.UserID, id, true)
	if err != nil {
		writeAdminAdsError(w, "ActivatePlan", err)
		return
	}
	WriteJSON(w, http.StatusOK, plan)
}

// POST /api/v1/admin/advertising/plans/{id}/deactivate
func (h *AdminAdsHandler) DeactivatePlan(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid plan ID")
		return
	}

	plan, err := h.Service.SetPlanActive(r.Context(), actor.UserID, id, false)
	if err != nil {
		writeAdminAdsError(w, "DeactivatePlan", err)
		return
	}
	WriteJSON(w, http.StatusOK, plan)
}

// DELETE /api/v1/admin/advertising/plans/{id}
func (h *AdminAdsHandler) DeletePlan(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid plan ID")
		return
	}

	if err := h.Service.DeletePlan(r.Context(), actor.UserID, id); err != nil {
		writeAdminAdsError(w, "DeletePlan", err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"deleted": true, "id": id})
}

// GET /api/v1/admin/advertising/campaigns?status=&search=&limit=&offset=
func (h *AdminAdsHandler) ListCampaigns(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	status := strings.TrimSpace(q.Get("status"))
	search := strings.TrimSpace(q.Get("search"))
	limit := parsePodcastQueryInt(q.Get("limit"), 20)
	offset := parsePodcastQueryInt(q.Get("offset"), 0)

	campaigns, total, err := h.Service.ListCampaigns(r.Context(), status, search, limit, offset)
	if err != nil {
		writeAdminAdsError(w, "ListCampaigns", err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{
		"campaigns": campaigns,
		"total":     total,
		"limit":     limit,
		"offset":    offset,
	})
}

// POST /api/v1/admin/advertising/campaigns/{id}/approve
func (h *AdminAdsHandler) ApproveCampaign(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid campaign ID")
		return
	}

	campaign, err := h.Service.ApproveCampaign(r.Context(), actor.UserID, id)
	if err != nil {
		writeAdminAdsError(w, "ApproveCampaign", err)
		return
	}
	WriteJSON(w, http.StatusOK, campaign)
}

type rejectPayload struct {
	Reason string `json:"reason"`
}

// POST /api/v1/admin/advertising/campaigns/{id}/reject
func (h *AdminAdsHandler) RejectCampaign(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid campaign ID")
		return
	}

	var payload rejectPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil || strings.TrimSpace(payload.Reason) == "" {
		WriteError(w, http.StatusBadRequest, "REASON_REQUIRED", "a valid rejection reason is required")
		return
	}

	campaign, err := h.Service.RejectCampaign(r.Context(), actor.UserID, id, payload.Reason)
	if err != nil {
		writeAdminAdsError(w, "RejectCampaign", err)
		return
	}
	WriteJSON(w, http.StatusOK, campaign)
}

// POST /api/v1/admin/advertising/campaigns/{id}/pause
func (h *AdminAdsHandler) PauseCampaign(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid campaign ID")
		return
	}

	campaign, err := h.Service.PauseCampaign(r.Context(), actor.UserID, id)
	if err != nil {
		writeAdminAdsError(w, "PauseCampaign", err)
		return
	}
	WriteJSON(w, http.StatusOK, campaign)
}

// GET /api/v1/admin/advertising/creatives?status=&limit=&offset=
func (h *AdminAdsHandler) ListCreatives(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	status := strings.TrimSpace(q.Get("status"))
	limit := parsePodcastQueryInt(q.Get("limit"), 20)
	offset := parsePodcastQueryInt(q.Get("offset"), 0)

	creatives, total, err := h.Service.ListCreatives(r.Context(), status, limit, offset)
	if err != nil {
		writeAdminAdsError(w, "ListCreatives", err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{
		"creatives": creatives,
		"total":     total,
		"limit":     limit,
		"offset":    offset,
	})
}

// POST /api/v1/admin/advertising/creatives/{id}/approve
func (h *AdminAdsHandler) ApproveCreative(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid creative ID")
		return
	}

	creative, err := h.Service.ApproveCreative(r.Context(), actor.UserID, id)
	if err != nil {
		writeAdminAdsError(w, "ApproveCreative", err)
		return
	}
	WriteJSON(w, http.StatusOK, creative)
}

// POST /api/v1/admin/advertising/creatives/{id}/reject
func (h *AdminAdsHandler) RejectCreative(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid creative ID")
		return
	}

	var payload rejectPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil || strings.TrimSpace(payload.Reason) == "" {
		WriteError(w, http.StatusBadRequest, "REASON_REQUIRED", "a valid rejection reason is required")
		return
	}

	creative, err := h.Service.RejectCreative(r.Context(), actor.UserID, id, payload.Reason)
	if err != nil {
		writeAdminAdsError(w, "RejectCreative", err)
		return
	}
	WriteJSON(w, http.StatusOK, creative)
}

// GET /api/v1/admin/advertising/placements
func (h *AdminAdsHandler) ListPlacements(w http.ResponseWriter, r *http.Request) {
	placements, err := h.Service.ListPlacements(r.Context())
	if err != nil {
		writeAdminAdsError(w, "ListPlacements", err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"placements": placements})
}

type togglePlacementPayload struct {
	IsActive bool `json:"is_active"`
}

// PATCH /api/v1/admin/advertising/placements/{id}
func (h *AdminAdsHandler) TogglePlacement(w http.ResponseWriter, r *http.Request) {
	actor, _ := adminActorFromContext(r)
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid placement ID")
		return
	}

	var payload togglePlacementPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		WriteError(w, http.StatusBadRequest, "INVALID_JSON", "invalid request body")
		return
	}

	placement, err := h.Service.SetPlacementActive(r.Context(), actor.UserID, id, payload.IsActive)
	if err != nil {
		writeAdminAdsError(w, "TogglePlacement", err)
		return
	}
	WriteJSON(w, http.StatusOK, placement)
}

// GET /api/v1/admin/advertising/payments?status=&limit=&offset=
func (h *AdminAdsHandler) ListPayments(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	status := strings.TrimSpace(q.Get("status"))
	limit := parsePodcastQueryInt(q.Get("limit"), 20)
	offset := parsePodcastQueryInt(q.Get("offset"), 0)

	payments, total, err := h.Service.ListPayments(r.Context(), status, limit, offset)
	if err != nil {
		writeAdminAdsError(w, "ListPayments", err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{
		"payments": payments,
		"total":    total,
		"limit":    limit,
		"offset":   offset,
	})
}
