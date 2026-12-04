package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAudiusDiscovery(t *testing.T) {
	callCount := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-API-Key") != "test-key" {
			t.Error("Audius metadata request omitted the server API key")
		}
		switch r.URL.Path {
		case "/tracks/song1":
			callCount++
			_ = json.NewEncoder(w).Encode(map[string]any{
				"data": map[string]any{
					"id": "song1", "title": "A song", "permalink": "/artist/a-song",
					"is_streamable": true, "is_available": true, "is_stream_gated": callCount >= 3,
					"access": map[string]bool{"stream": true}, "user": map[string]string{"name": "An artist"},
					"artwork": map[string]any{"480x480": "https://example.com/art.jpg", "mirrors": []string{}},
				},
			})
		case "/tracks/song2":
			http.Error(w, "Unavailable", http.StatusNotFound)
		default:
			t.Errorf("unexpected Audius request to %s", r.URL.Path)
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(upstream.Close)

	discovery, err := NewAudiusDiscovery(`[
		{"id":"song1","copyright_notice":"© An artist"},
		{"id":"song2","copyright_notice":"© Another artist"}
	]`, "test-key")
	if err != nil {
		t.Fatal(err)
	}
	discovery.apiURL = upstream.URL

	list := httptest.NewRecorder()
	discovery.List(list, httptest.NewRequest(http.MethodGet, "/", nil))
	var body struct {
		Tracks []audiusDiscoveryTrack `json:"tracks"`
	}
	err = json.Unmarshal(list.Body.Bytes(), &body)
	if list.Code != http.StatusOK || err != nil || len(body.Tracks) != 1 {
		t.Fatalf("unexpected shelf response: %d %s", list.Code, list.Body)
	}
	if track := body.Tracks[0]; track.ID != "song1" || track.CopyrightNotice != "© An artist" ||
		track.TrackURL != "https://audius.co/artist/a-song" || track.ArtworkURL != "https://example.com/art.jpg" {
		t.Fatalf("incorrect attribution: %+v", track)
	}

	for _, check := range []struct {
		id     string
		status int
	}{
		{"unapproved", http.StatusNotFound},
		{"song1", http.StatusTemporaryRedirect},
		{"song1", http.StatusNotFound},
	} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.SetPathValue("id", check.id)
		result := httptest.NewRecorder()
		discovery.Stream(result, req)
		if result.Code != check.status {
			t.Fatalf("%s: expected %d, got %d %s", check.id, check.status, result.Code, result.Body)
		}
		if check.status == http.StatusTemporaryRedirect && result.Header().Get("Location") != audiusAPI+"/tracks/song1/stream" {
			t.Fatalf("unexpected public stream URL: %s", result.Header().Get("Location"))
		}
		if result.Header().Get("Cache-Control") != "no-store" || strings.Contains(result.Body.String(), "test-key") {
			t.Fatal("stream response must not be cached and must not disclose the API key")
		}
	}
}

func TestAudiusDiscoveryDisabledWithoutApprovedTracks(t *testing.T) {
	discovery, err := NewAudiusDiscovery("", "")
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	discovery.List(w, httptest.NewRequest(http.MethodGet, "/", nil))
	if w.Code != http.StatusOK || strings.TrimSpace(w.Body.String()) != `{"tracks":[]}` {
		t.Fatalf("unexpected disabled shelf response: %d %s", w.Code, w.Body)
	}
}
