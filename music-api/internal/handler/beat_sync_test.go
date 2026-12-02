package handler

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"music-api/internal/services"
)

func TestBeatSyncHandler_MissingAudioURL(t *testing.T) {
	detector := services.NewBeatDetectorService("", nil)
	h := NewBeatSyncHandler(detector, nil, nil)

	body, _ := json.Marshal(map[string]any{
		"audio_url": "",
		"start_ms":  0,
	})

	req := httptest.NewRequest(http.MethodPost, "/api/v1/reels/editor/beats", bytes.NewReader(body))
	w := httptest.NewRecorder()

	h.DetectBeats(w, req)

	if w.Code != http.StatusBadRequest {
		t.Errorf("expected 400 Bad Request, got %d", w.Code)
	}

	var res map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if res["status"] != "failed" {
		t.Errorf("expected status 'failed', got '%v'", res["status"])
	}
}

func TestBeatSyncHandler_SSRF_RejectsLocalAndPrivateHosts(t *testing.T) {
	detector := services.NewBeatDetectorService("", nil)
	h := NewBeatSyncHandler(detector, nil, nil)

	forbiddenURLs := []string{
		"http://localhost:8080/secret.mp3",
		"http://127.0.0.1:8080/audio.mp3",
		"http://169.254.169.254/latest/meta-data/",
		"http://10.0.0.1/audio.mp3",
		"http://192.168.1.1/audio.mp3",
		"file:///etc/passwd",
		"https://evil-attacker-site.com/audio.mp3",
		"https://evilr2.dev/audio.mp3",
		"https://127.0.0.1/audio.mp3",
	}

	for _, u := range forbiddenURLs {
		body, _ := json.Marshal(map[string]any{
			"audio_url": u,
			"start_ms":  0,
		})

		req := httptest.NewRequest(http.MethodPost, "/api/v1/reels/editor/beats", bytes.NewReader(body))
		w := httptest.NewRecorder()

		h.DetectBeats(w, req)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected 400 Bad Request for forbidden URL %q, got %d", u, w.Code)
		}

		var res map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &res)
		if res["status"] != "failed" {
			t.Errorf("expected status 'failed' for %q, got '%v'", u, res["status"])
		}
	}
}

func TestBeatSyncHandler_InvalidMethod(t *testing.T) {
	detector := services.NewBeatDetectorService("", nil)
	h := NewBeatSyncHandler(detector, nil, nil)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/reels/editor/beats", nil)
	w := httptest.NewRecorder()

	h.DetectBeats(w, req)

	if w.Code != http.StatusMethodNotAllowed {
		t.Errorf("expected 405 Method Not Allowed, got %d", w.Code)
	}
}
