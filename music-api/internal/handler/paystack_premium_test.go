package handler

import (
	"music-api/internal/services"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPaystackWebhookRejectsUnsignedBody(t *testing.T) {
	h := PaystackPremiumHandler{Service: &services.PaystackPremiumService{Secret: "test"}}
	r := httptest.NewRequest("POST", "/", strings.NewReader(`{"event":"charge.success"}`))
	w := httptest.NewRecorder()
	h.Webhook(w, r)
	if w.Code != 401 {
		t.Fatal(w.Code)
	}
}
func TestPaystackPageSecurity(t *testing.T) {
	h := PaystackPremiumHandler{}
	w := httptest.NewRecorder()
	h.Page(w, httptest.NewRequest("GET", "/premium", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), "Sign in to Salemx") {
		t.Fatal("missing checkout page")
	}
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "frame-ancestors 'none'") || strings.Contains(w.Body.String(), "NONCE_VALUE") {
		t.Fatal("page security headers or nonce missing")
	}
}
