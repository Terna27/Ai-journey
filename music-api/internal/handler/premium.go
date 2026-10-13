package handler

import (
	"errors"
	"music-api/internal/middleware"
	"music-api/internal/services"
	"net/http"
)

type PremiumHandler struct{ Service *services.PremiumService }

func premiumUser(w http.ResponseWriter, r *http.Request) (int, bool) {
	w.Header().Set("Cache-Control", "no-store")
	id, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		WriteError(w, 401, "AUTHENTICATION_REQUIRED", "Sign in to manage Premium.")
	}
	return id, ok
}
func premiumError(w http.ResponseWriter, err error) {
	if errors.Is(err, services.ErrPremiumInvalid) {
		WriteError(w, 403, "INVALID_SUBSCRIPTION", "This purchase is not valid for this Salemx account.")
		return
	}
	WriteError(w, 503, "PREMIUM_UNAVAILABLE", "Premium verification is unavailable. Please try again later.")
}
func (h *PremiumHandler) Config(w http.ResponseWriter, r *http.Request) {
	user, ok := premiumUser(w, r)
	if !ok {
		return
	}
	enabled := h.Service.Ready() && h.Service.SalesEnabled
	WriteJSON(w, 200, map[string]any{"enabled": enabled, "account_id": h.Service.AccountID(user), "monthly_product": h.Service.Monthly, "annual_product": h.Service.Annual, "package_name": h.Service.Package})
}
func (h *PremiumHandler) Status(w http.ResponseWriter, r *http.Request) {
	user, ok := premiumUser(w, r)
	if !ok {
		return
	}
	result, err := h.Service.Status(r.Context(), user)
	if err != nil {
		premiumError(w, err)
		return
	}
	WriteJSON(w, 200, result)
}
func (h *PremiumHandler) Verify(w http.ResponseWriter, r *http.Request) {
	user, ok := premiumUser(w, r)
	if !ok {
		return
	}
	var body struct {
		PurchaseToken string `json:"purchase_token"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	result, err := h.Service.Verify(r.Context(), user, body.PurchaseToken)
	if err != nil {
		premiumError(w, err)
		return
	}
	WriteJSON(w, 200, result)
}
