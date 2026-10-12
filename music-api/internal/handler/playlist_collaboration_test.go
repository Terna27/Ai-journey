package handler

import (
	"context"
	"music-api/internal/middleware"
	"music-api/internal/models"
	"net/http/httptest"
	"strings"
	"testing"
)

type collaborationHandlerFake struct {
	calls   int
	enabled bool
}

func (f *collaborationHandlerFake) State(context.Context, int64, int) (models.PlaylistCollaboration, error) {
	return models.PlaylistCollaboration{}, nil
}
func (f *collaborationHandlerFake) SetEnabled(_ context.Context, _ int64, _ int, enabled bool) error {
	f.calls++
	f.enabled = enabled
	return nil
}
func (f *collaborationHandlerFake) Invite(context.Context, int64, int) (models.PlaylistInvite, error) {
	return models.PlaylistInvite{}, nil
}
func (f *collaborationHandlerFake) Join(context.Context, int, string) (int64, error) { return 1, nil }
func (f *collaborationHandlerFake) Remove(context.Context, int64, int, int) error    { return nil }
func (f *collaborationHandlerFake) Leave(context.Context, int64, int) error          { return nil }
func TestCollaborationEnableRequiresExplicitBoolean(t *testing.T) {
	for _, body := range []string{`{}`, `{"enabled":null}`, `{"enabled":"false"}`, `{"enabled":true,"extra":1}`, `{"enabled":false} {}`} {
		f := &collaborationHandlerFake{}
		h := NewPlaylistCollaborationHandler(f)
		r := httptest.NewRequest("PUT", "/", strings.NewReader(body))
		r.SetPathValue("id", "1")
		r = r.WithContext(middleware.WithUserID(r.Context(), 3))
		w := httptest.NewRecorder()
		h.SetEnabled(w, r)
		if w.Code != 400 || f.calls != 0 {
			t.Fatalf("body %s: status %d calls %d", body, w.Code, f.calls)
		}
	}
	f := &collaborationHandlerFake{}
	h := NewPlaylistCollaborationHandler(f)
	r := httptest.NewRequest("PUT", "/", strings.NewReader(`{"enabled":false}`))
	r.SetPathValue("id", "1")
	r = r.WithContext(middleware.WithUserID(r.Context(), 3))
	w := httptest.NewRecorder()
	h.SetEnabled(w, r)
	if w.Code != 200 || f.calls != 1 || f.enabled {
		t.Fatalf("valid disable status %d", w.Code)
	}
}
func TestCollaborationRequiresAuthentication(t *testing.T) {
	f := &collaborationHandlerFake{}
	h := NewPlaylistCollaborationHandler(f)
	w := httptest.NewRecorder()
	h.SetEnabled(w, httptest.NewRequest("PUT", "/", strings.NewReader(`{"enabled":false}`)))
	if w.Code != 401 || f.calls != 0 {
		t.Fatal("unauthenticated mutation accepted")
	}
}
