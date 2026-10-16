package handler

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"
)

type AdsHandler struct {
	Service services.AdsService
}

func NewAdsHandler(service services.AdsService) *AdsHandler {
	return &AdsHandler{Service: service}
}

func requireAdsAuth(w http.ResponseWriter, r *http.Request) (int, bool) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID <= 0 {
		WriteError(w, http.StatusUnauthorized, "AUTHENTICATION_REQUIRED", "authorization token is required")
		return 0, false
	}
	return userID, true
}

func parseAdsPathID(w http.ResponseWriter, r *http.Request, key string) (int64, bool) {
	val := r.PathValue(key)
	id, err := strconv.ParseInt(val, 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_ID", "invalid "+key+" parameter")
		return 0, false
	}
	return id, true
}

func decodeAdsJSON(w http.ResponseWriter, r *http.Request, dest any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	defer r.Body.Close()

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(dest); err != nil {
		WriteError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid or malformed JSON payload")
		return false
	}

	if err := decoder.Decode(new(any)); err != io.EOF {
		WriteError(w, http.StatusBadRequest, "INVALID_REQUEST", "unexpected trailing JSON content")
		return false
	}

	return true
}

func writeAdsError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, repository.ErrAdvertiserNotFound):
		WriteError(w, http.StatusNotFound, "ADVERTISER_NOT_FOUND", "advertiser profile not found")
	case errors.Is(err, repository.ErrAdvertiserAlreadyExists):
		WriteError(w, http.StatusConflict, "ADVERTISER_ALREADY_EXISTS", "user already has an advertiser account")
	case errors.Is(err, repository.ErrAdCampaignNotFound):
		WriteError(w, http.StatusNotFound, "CAMPAIGN_NOT_FOUND", "ad campaign not found")
	case errors.Is(err, repository.ErrAdvertisingPlanNotFound):
		WriteError(w, http.StatusNotFound, "PLAN_NOT_FOUND", "advertising plan not found")
	case errors.Is(err, repository.ErrAdPlacementNotFound):
		WriteError(w, http.StatusNotFound, "PLACEMENT_NOT_FOUND", "ad placement not found")
	case errors.Is(err, repository.ErrAdCreativeNotFound):
		WriteError(w, http.StatusNotFound, "CREATIVE_NOT_FOUND", "ad creative not found")
	case errors.Is(err, repository.ErrCampaignNotEligibleUpdate):
		WriteError(w, http.StatusConflict, "CAMPAIGN_NOT_UPDATABLE", err.Error())
	case errors.Is(err, repository.ErrCampaignNotEligibleDelete):
		WriteError(w, http.StatusConflict, "CAMPAIGN_NOT_DELETABLE", err.Error())
	case errors.Is(err, repository.ErrAdvertiserReadOnly):
		WriteError(w, http.StatusForbidden, "READ_ONLY_MEMBER", "you have read-only access to this advertiser account")
	case errors.Is(err, repository.ErrPrivilegedTransition):
		WriteError(w, http.StatusForbidden, "PRIVILEGED_TRANSITION_FORBIDDEN", "this campaign status change requires administrator privileges")
	case errors.Is(err, repository.ErrCampaignNotDeliverable),
		errors.Is(err, repository.ErrCampaignUnfunded),
		errors.Is(err, repository.ErrCampaignNoApprovedCreatives),
		errors.Is(err, repository.ErrCampaignNoActivePlacements),
		errors.Is(err, repository.ErrCampaignExpired):
		WriteError(w, http.StatusConflict, "CAMPAIGN_NOT_DELIVERABLE", err.Error())
	case errors.Is(err, repository.ErrInvalidStatusTransition):
		WriteError(w, http.StatusConflict, "INVALID_STATUS_TRANSITION", err.Error())
	case errors.Is(err, repository.ErrUntrustedMediaOrigin):
		WriteError(w, http.StatusBadRequest, "UNTRUSTED_MEDIA_ORIGIN", err.Error())
	case errors.Is(err, repository.ErrInconsistentPaymentAdvertiser):
		WriteError(w, http.StatusBadRequest, "INCONSISTENT_PAYMENT_ADVERTISER", err.Error())
	case errors.Is(err, services.ErrUnauthorizedAccess), errors.Is(err, repository.ErrAdvertiserUnauthorized):
		WriteError(w, http.StatusForbidden, "FORBIDDEN", "you do not have permission to access this resource")
	case errors.Is(err, services.ErrPlanNotActive):
		WriteError(w, http.StatusBadRequest, "PLAN_INACTIVE", "selected advertising plan is inactive")
	case errors.Is(err, services.ErrInvalidInput),
		errors.Is(err, services.ErrInvalidDateRange),
		errors.Is(err, services.ErrInvalidDestination),
		errors.Is(err, services.ErrInvalidStorageKey):
		WriteError(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	default:
		log.Printf("[Ads Handler] unexpected server error: %v", err)
		WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "an unexpected server error occurred")
	}
}

// POST /api/v1/ads/advertisers - Register advertiser
func (h *AdsHandler) RegisterAdvertiser(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	var input services.RegisterAdvertiserInput
	if !decodeAdsJSON(w, r, &input) {
		return
	}

	adv, err := h.Service.RegisterAdvertiser(r.Context(), userID, input)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusCreated, adv)
}

// GET /api/v1/ads/advertisers/me - Retrieve advertiser account
func (h *AdsHandler) GetMyAdvertiser(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	adv, err := h.Service.GetAdvertiserForUser(r.Context(), userID)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, adv)
}

// GET /api/v1/ads/plans - List plans (all plans by default; active only if active_only=true)
func (h *AdsHandler) ListPlans(w http.ResponseWriter, r *http.Request) {
	activeParam := r.URL.Query().Get("active_only")
	activeOnly := activeParam == "true" || activeParam == "1"
	var plans []models.AdvertisingPlan
	var err error
	if activeOnly {
		plans, err = h.Service.ListActivePlans(r.Context())
	} else {
		plans, err = h.Service.ListPlans(r.Context(), true)
	}
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, plans)
}

// GET /api/v1/ads/placements - List placements (all placements by default; active only if active_only=true)
func (h *AdsHandler) ListPlacements(w http.ResponseWriter, r *http.Request) {
	activeParam := r.URL.Query().Get("active_only")
	activeOnly := activeParam == "true" || activeParam == "1"
	var placements []models.AdPlacement
	var err error
	if activeOnly {
		placements, err = h.Service.ListActivePlacements(r.Context())
	} else {
		placements, err = h.Service.ListPlacements(r.Context(), true)
	}
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, placements)
}

// POST /api/v1/ads/campaigns - Create campaign
func (h *AdsHandler) CreateCampaign(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	var input services.CreateCampaignInput
	if !decodeAdsJSON(w, r, &input) {
		return
	}

	campaign, err := h.Service.CreateCampaign(r.Context(), userID, input)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusCreated, campaign)
}

// GET /api/v1/ads/campaigns - List own campaigns
func (h *AdsHandler) ListMyCampaigns(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	campaigns, err := h.Service.ListCampaigns(r.Context(), userID)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, campaigns)
}

// GET /api/v1/ads/campaigns/{id} - Get owned campaign
func (h *AdsHandler) GetMyCampaign(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	campaign, err := h.Service.GetCampaign(r.Context(), userID, id)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, campaign)
}

// PATCH /api/v1/ads/campaigns/{id} - Update eligible campaign
func (h *AdsHandler) UpdateCampaign(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	var input models.UpdateCampaignInput
	if !decodeAdsJSON(w, r, &input) {
		return
	}

	updated, err := h.Service.UpdateCampaign(r.Context(), userID, id, input)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, updated)
}

// DELETE /api/v1/ads/campaigns/{id} - Delete or soft-delete eligible campaign
func (h *AdsHandler) DeleteCampaign(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	deleted, softDeleted, err := h.Service.DeleteCampaign(r.Context(), userID, id)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{
		"deleted":      deleted,
		"soft_deleted": softDeleted,
	})
}

// POST /api/v1/ads/campaigns/{id}/creatives - Add creative
func (h *AdsHandler) AddCreative(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	var input services.AddCreativeInput
	if !decodeAdsJSON(w, r, &input) {
		return
	}

	creative, err := h.Service.AddCreative(r.Context(), userID, id, input)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusCreated, creative)
}

// GET /api/v1/ads/campaigns/{id}/creatives - List campaign creatives
func (h *AdsHandler) ListCreatives(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	creatives, err := h.Service.ListCreatives(r.Context(), userID, id)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, creatives)
}

// DELETE /api/v1/ads/campaigns/{id}/creatives/{creative_id} - Delete creative
func (h *AdsHandler) DeleteCreative(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	creativeID, ok := parseAdsPathID(w, r, "creative_id")
	if !ok {
		return
	}

	if err := h.Service.DeleteCreative(r.Context(), userID, id, creativeID); err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

// GET /api/v1/ads/campaigns/{id}/payments - List payments for campaign
func (h *AdsHandler) ListCampaignPayments(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	payments, err := h.Service.ListCampaignPayments(r.Context(), userID, id)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, payments)
}

// POST /api/v1/ads/campaigns/{id}/creatives/upload - Upload creative file to R2
func (h *AdsHandler) UploadCreative(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	// 50 MB max multipart form
	if err := r.ParseMultipartForm(50 << 20); err != nil {
		WriteError(w, http.StatusBadRequest, "INVALID_MULTIPART", "failed to parse multipart upload form")
		return
	}
	defer func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}()

	file, header, err := r.FormFile("file")
	if err != nil {
		WriteError(w, http.StatusBadRequest, "MISSING_FILE", "file parameter is required in upload")
		return
	}
	defer file.Close()

	name := r.FormValue("name")
	if name == "" {
		name = header.Filename
	}
	destinationURL := r.FormValue("destination_url")

	creative, err := h.Service.UploadCreative(r.Context(), userID, id, file, header.Filename, header.Header.Get("Content-Type"), name, destinationURL)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusCreated, creative)
}

// GET /api/v1/ads/payments - List payments for the authenticated advertiser
func (h *AdsHandler) ListMyPayments(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	payments, err := h.Service.ListMyPayments(r.Context(), userID)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, payments)
}

// POST /api/v1/ads/campaigns/{id}/submit - Submit campaign for review
func (h *AdsHandler) SubmitCampaign(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	updated, err := h.Service.SubmitCampaign(r.Context(), userID, id)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, updated)
}

// POST /api/v1/ads/campaigns/{id}/activate - Activate approved campaign
func (h *AdsHandler) ActivateCampaign(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	updated, err := h.Service.ActivateCampaign(r.Context(), userID, id)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, updated)
}

// GET /api/v1/ads/campaigns/{id}/compatibility - Check compatibility and deliverability prerequisites
func (h *AdsHandler) GetCampaignCompatibility(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	id, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	report, err := h.Service.GetCampaignCompatibility(r.Context(), userID, id)
	if err != nil {
		writeAdsError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, report)
}

