package handler

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"

	"github.com/jackc/pgx/v5"
)

type fakePlatformSettingsRepo struct {
	settings models.PlatformSettings
}

func (f *fakePlatformSettingsRepo) Get(ctx context.Context) (models.PlatformSettings, error) {
	return f.settings, nil
}

func (f *fakePlatformSettingsRepo) UpdatePlatformName(
	ctx context.Context,
	actorUserID int,
	platformName string,
) (models.PlatformSettings, error) {
	f.settings.PlatformName = platformName
	return f.settings, nil
}

func (f *fakePlatformSettingsRepo) UpdatePlatformLogo(
	ctx context.Context,
	actorUserID int,
	logoURL string,
	logoPublicID string,
) (repository.PlatformLogoUpdateResult, error) {
	prev := f.settings.LogoPublicID
	f.settings.LogoURL = &logoURL
	f.settings.LogoPublicID = &logoPublicID
	return repository.PlatformLogoUpdateResult{
		Settings:             f.settings,
		PreviousLogoPublicID: prev,
	}, nil
}

func (f *fakePlatformSettingsRepo) UpdatePlatformFavicon(
	ctx context.Context,
	actorUserID int,
	faviconURL string,
	faviconPublicID string,
) (repository.PlatformFaviconUpdateResult, error) {
	prev := f.settings.FaviconPublicID
	f.settings.FaviconURL = &faviconURL
	f.settings.FaviconPublicID = &faviconPublicID
	return repository.PlatformFaviconUpdateResult{
		Settings:                f.settings,
		PreviousFaviconPublicID: prev,
	}, nil
}

func (f *fakePlatformSettingsRepo) ResetPlatformFavicon(
	ctx context.Context,
	actorUserID int,
) (repository.PlatformFaviconUpdateResult, error) {
	prev := f.settings.FaviconPublicID
	f.settings.FaviconURL = nil
	f.settings.FaviconPublicID = nil
	return repository.PlatformFaviconUpdateResult{
		Settings:                f.settings,
		PreviousFaviconPublicID: prev,
	}, nil
}

type fakeFaviconUserLookup struct {
	users map[int]models.User
}

func (f *fakeFaviconUserLookup) GetByID(ctx context.Context, id int) (models.User, error) {
	u, ok := f.users[id]
	if !ok {
		return models.User{}, pgx.ErrNoRows
	}
	return u, nil
}

func makeTestPNG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	img.Set(0, 0, color.RGBA{R: 255, G: 94, B: 58, A: 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	return buf.Bytes()
}

func makeTestICO() []byte {
	// 6-byte ICONDIR + 16-byte ICONDIRENTRY + 4-byte stub payload.
	b := make([]byte, 26)
	b[2] = 1
	binary.LittleEndian.PutUint16(b[4:6], 1)
	b[6] = 32
	b[7] = 32
	return b
}

func makeTestWebP(w, h int) []byte {
	b := make([]byte, 30)
	copy(b[0:4], "RIFF")
	copy(b[8:12], "WEBP")
	copy(b[12:16], "VP8X")
	binary.LittleEndian.PutUint32(b[16:20], 10)
	wMinus1 := uint32(w - 1)
	hMinus1 := uint32(h - 1)
	b[24] = byte(wMinus1)
	b[25] = byte(wMinus1 >> 8)
	b[26] = byte(wMinus1 >> 16)
	b[27] = byte(hMinus1)
	b[28] = byte(hMinus1 >> 8)
	b[29] = byte(hMinus1 >> 16)
	return b
}

func newFaviconMultipartRequest(
	t *testing.T,
	method string,
	target string,
	filename string,
	content []byte,
	token string,
) *http.Request {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("favicon", filename)
	if err != nil {
		t.Fatalf("create form file: %v", err)
	}
	if _, err := part.Write(content); err != nil {
		t.Fatalf("write form file: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close writer: %v", err)
	}
	req := httptest.NewRequest(method, target, &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return req
}

func setupFaviconTestMux(t *testing.T) (*http.ServeMux, *services.JWTService, *fakePlatformSettingsRepo) {
	t.Helper()
	r2Server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(r2Server.Close)

	r2, err := services.NewR2StorageService(context.Background(), services.R2StorageConfig{
		Endpoint:        r2Server.URL,
		BucketName:      "salemx-test",
		AccessKeyID:     "test-key",
		SecretAccessKey: "test-secret",
		PublicURL:       "https://media.salemx.com.ng",
		Region:          "auto",
	})
	if err != nil {
		t.Fatalf("new r2 storage service: %v", err)
	}

	repo := &fakePlatformSettingsRepo{
		settings: models.PlatformSettings{
			ID:           1,
			PlatformName: "SalemX",
		},
	}
	svc := services.NewPlatformSettingsService(repo)
	h := NewPlatformSettingsHandler(svc, r2)
	jwtSvc := services.NewJWTService("favicon-test-secret")
	users := &fakeFaviconUserLookup{
		users: map[int]models.User{
			1: {ID: 1, Email: "super@salemx.com.ng", PlatformRole: models.PlatformRoleSuperAdmin},
			2: {ID: 2, Email: "user@salemx.com.ng", PlatformRole: "USER"},
		},
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/platform/settings", h.GetPublicSettings)
	mux.Handle(
		"PATCH /api/v1/admin/platform/settings/favicon",
		middleware.JWTAuth(jwtSvc, middleware.RequireSuperAdmin(users, http.HandlerFunc(h.UpdateFaviconForAdmin))),
	)
	mux.Handle(
		"DELETE /api/v1/admin/platform/settings/favicon",
		middleware.JWTAuth(jwtSvc, middleware.RequireSuperAdmin(users, http.HandlerFunc(h.ResetFaviconForAdmin))),
	)
	return mux, jwtSvc, repo
}

func TestFaviconUploadAndResetFlow(t *testing.T) {
	mux, jwtSvc, _ := setupFaviconTestMux(t)
	superToken, err := jwtSvc.GenerateUserToken(1, "super@salemx.com.ng")
	if err != nil {
		t.Fatalf("generate super token: %v", err)
	}
	userToken, err := jwtSvc.GenerateUserToken(2, "user@salemx.com.ng")
	if err != nil {
		t.Fatalf("generate user token: %v", err)
	}

	// Non-admin user must be forbidden.
	forbiddenReq := newFaviconMultipartRequest(
		t,
		http.MethodPatch,
		"/api/v1/admin/platform/settings/favicon",
		"icon.png",
		makeTestPNG(t, 64, 64),
		userToken,
	)
	forbiddenRec := httptest.NewRecorder()
	mux.ServeHTTP(forbiddenRec, forbiddenReq)
	if forbiddenRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-admin, got %d: %s", forbiddenRec.Code, forbiddenRec.Body.String())
	}

	// Valid PNG, ICO, SVG, and WebP uploads should succeed and update public settings.
	cases := []struct {
		name string
		data []byte
	}{
		{"favicon.png", makeTestPNG(t, 64, 64)},
		{"favicon.ico", makeTestICO()},
		{"favicon.svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#FF5E3A"/></svg>`)},
		{"favicon.webp", makeTestWebP(64, 64)},
	}

	for _, tc := range cases {
		req := newFaviconMultipartRequest(
			t,
			http.MethodPatch,
			"/api/v1/admin/platform/settings/favicon",
			tc.name,
			tc.data,
			superToken,
		)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: expected 200, got %d: %s", tc.name, rec.Code, rec.Body.String())
		}

		var payload services.PublicPlatformSettings
		if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
			t.Fatalf("%s: decode response: %v", tc.name, err)
		}
		if payload.FaviconURL == nil || *payload.FaviconURL == "" {
			t.Fatalf("%s: expected non-empty favicon_url, got %+v", tc.name, payload)
		}
	}

	// Reset clears favicon_url.
	resetReq := httptest.NewRequest(http.MethodDelete, "/api/v1/admin/platform/settings/favicon", nil)
	resetReq.Header.Set("Authorization", "Bearer "+superToken)
	resetRec := httptest.NewRecorder()
	mux.ServeHTTP(resetRec, resetReq)
	if resetRec.Code != http.StatusOK {
		t.Fatalf("reset: expected 200, got %d: %s", resetRec.Code, resetRec.Body.String())
	}
	var resetPayload services.PublicPlatformSettings
	if err := json.Unmarshal(resetRec.Body.Bytes(), &resetPayload); err != nil {
		t.Fatalf("reset decode: %v", err)
	}
	if resetPayload.FaviconURL != nil {
		t.Fatalf("expected nil favicon_url after reset, got %v", *resetPayload.FaviconURL)
	}
}

func TestFaviconValidationRejectsUnsafeAndInvalidFiles(t *testing.T) {
	mux, jwtSvc, _ := setupFaviconTestMux(t)
	superToken, err := jwtSvc.GenerateUserToken(1, "super@salemx.com.ng")
	if err != nil {
		t.Fatalf("generate super token: %v", err)
	}

	badCases := []struct {
		name string
		data []byte
	}{
		{"bad.jpg", []byte("not-a-favicon")},
		{"spoof.png", []byte("not actually png")},
		{"tiny.png", makeTestPNG(t, 8, 8)},
		{"xss.svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)},
		{"onload.svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>`)},
		{"bad.ico", []byte("BADICOHEADER00000000000")},
		{"bad.webp", []byte("RIFF0000NOTWEBP000000000000000")},
	}

	for _, tc := range badCases {
		req := newFaviconMultipartRequest(
			t,
			http.MethodPatch,
			"/api/v1/admin/platform/settings/favicon",
			tc.name,
			tc.data,
			superToken,
		)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s: expected 400, got %d: %s", tc.name, rec.Code, rec.Body.String())
		}
	}
}
