package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/services"
)

type mockReelRepo struct {
	createdReels []models.Reel
}

func (m *mockReelRepo) Create(ctx context.Context, reel models.Reel) (models.Reel, error) {
	reel.ID = int64(len(m.createdReels) + 1)
	m.createdReels = append(m.createdReels, reel)
	return reel, nil
}

func (m *mockReelRepo) GetByID(ctx context.Context, id int64) (models.Reel, error) {
	for _, r := range m.createdReels {
		if r.ID == id {
			return r, nil
		}
	}
	return models.Reel{}, services.ErrReelNotFound
}

func (m *mockReelRepo) GetPublicByID(ctx context.Context, id int64, viewerUserID *int) (models.ReelFeedItem, error) {
	return models.ReelFeedItem{}, nil
}

func (m *mockReelRepo) GetPublicFeed(ctx context.Context, cursorPublishedAt *time.Time, cursorID *int64, limit int, viewerUserID *int, feed string) ([]models.ReelFeedItem, error) {
	return []models.ReelFeedItem{}, nil
}

func (m *mockReelRepo) GetByCreator(ctx context.Context, creatorUserID int64, cursorCreatedAt *time.Time, cursorID *int64, limit int) ([]models.ReelFeedItem, error) {
	return []models.ReelFeedItem{}, nil
}

func (m *mockReelRepo) Update(ctx context.Context, reel models.Reel) (models.Reel, error) {
	return reel, nil
}

func (m *mockReelRepo) SoftDelete(ctx context.Context, id int64) error {
	return nil
}

type mockMusicRepoForUpload struct {
	tracks map[int]models.Music
}

func (m *mockMusicRepoForUpload) Create(ctx context.Context, artistID int, music models.Music) (models.Music, error) {
	return music, nil
}
func (m *mockMusicRepoForUpload) GetAll(ctx context.Context, search, genre, sortBy string, page, limit int) ([]models.Music, error) {
	return nil, nil
}
func (m *mockMusicRepoForUpload) GetByID(ctx context.Context, id int) (models.Music, error) {
	t, ok := m.tracks[id]
	if !ok {
		return models.Music{}, services.ErrMusicNotFound
	}
	return t, nil
}
func (m *mockMusicRepoForUpload) GetPublicByID(ctx context.Context, id int) (models.Music, error) {
	return m.GetByID(ctx, id)
}
func (m *mockMusicRepoForUpload) GetByArtistID(ctx context.Context, artistID int) ([]models.Music, error) {
	return nil, nil
}
func (m *mockMusicRepoForUpload) Update(ctx context.Context, id, artistID int, music models.Music) (models.Music, error) {
	return music, nil
}
func (m *mockMusicRepoForUpload) Delete(ctx context.Context, id, artistID int) error {
	return nil
}
func (m *mockMusicRepoForUpload) RecordLike(ctx context.Context, musicID int, likerID string) (models.Music, error) {
	return models.Music{}, nil
}
func (m *mockMusicRepoForUpload) CheckReelsSyncPermission(ctx context.Context, musicID int, artistID *int64) (bool, bool, error) {
	track, ok := m.tracks[musicID]
	if !ok {
		return false, false, services.ErrMusicNotFound
	}
	isOwner := (artistID != nil && track.ArtistID != nil && int(*artistID) == *track.ArtistID)
	allowed := isOwner || track.AllowReelsSync
	return allowed, isOwner, nil
}

func createMultipartUploadRequest(t *testing.T, fields map[string]string, videoData []byte) (*http.Request, string) {
	t.Helper()
	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)

	// Add video file
	part, err := writer.CreateFormFile("video", "test_video.mp4")
	if err != nil {
		t.Fatalf("failed to create form file: %v", err)
	}
	if _, err := io.Copy(part, bytes.NewReader(videoData)); err != nil {
		t.Fatalf("failed to copy video data: %v", err)
	}

	// Add fields
	for k, v := range fields {
		if err := writer.WriteField(k, v); err != nil {
			t.Fatalf("failed to write field %s: %v", k, err)
		}
	}

	if err := writer.Close(); err != nil {
		t.Fatalf("failed to close multipart writer: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/v1/me/reels", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	return req, writer.FormDataContentType()
}

func TestReelUpload_DirectUpload_MarksReady(t *testing.T) {
	reelRepo := &mockReelRepo{}
	reelService := services.NewReelService(reelRepo)
	musicService := services.NewMusicService(&mockMusicRepoForUpload{})
	storage := services.NewTestR2StorageService("https://media.salemx.com.ng", "salemx-test")

	handler := NewReelHandler(reelService, nil, musicService, storage)

	fields := map[string]string{
		"duration_ms": "12000",
		"caption":     "Direct upload reel",
		"visibility":  "PUBLIC",
	}
	videoBytes := append([]byte("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"), bytes.Repeat([]byte{0}, 100)...)

	req, _ := createMultipartUploadRequest(t, fields, videoBytes)
	req = req.WithContext(middleware.WithUserID(req.Context(), 100))

	rec := httptest.NewRecorder()
	handler.CreateMyReel(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 Created, got %d: %s", rec.Code, rec.Body.String())
	}

	if len(reelRepo.createdReels) != 1 {
		t.Fatalf("expected 1 reel created, got %d", len(reelRepo.createdReels))
	}

	created := reelRepo.createdReels[0]
	if created.ProcessingStatus != models.ReelProcessingReady {
		t.Fatalf("expected processing_status READY for direct upload, got %s", created.ProcessingStatus)
	}
	if created.PublishedAt == nil {
		t.Fatalf("expected published_at to be non-nil for direct upload")
	}
}

func TestReelUpload_WithMusic_MarksPending(t *testing.T) {
	artistID := 55
	reelRepo := &mockReelRepo{}
	reelService := services.NewReelService(reelRepo)
	musicRepo := &mockMusicRepoForUpload{
		tracks: map[int]models.Music{
			200: {
				ID:             200,
				SongTitle:      "Sync Enabled Track",
				ArtistID:       &artistID,
				AllowReelsSync: true, // Rights granted
			},
		},
	}
	musicService := services.NewMusicService(musicRepo)
	storage := services.NewTestR2StorageService("https://media.salemx.com.ng", "salemx-test")

	handler := NewReelHandler(reelService, nil, musicService, storage)

	fields := map[string]string{
		"duration_ms":    "15000",
		"caption":        "Reel with background music",
		"music_id":       "200",
		"music_start_ms": "0",
		"music_end_ms":   "15000",
		"music_volume":   "0.8",
	}
	videoBytes := append([]byte("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"), bytes.Repeat([]byte{0}, 100)...)

	req, _ := createMultipartUploadRequest(t, fields, videoBytes)
	req = req.WithContext(middleware.WithUserID(req.Context(), 100))

	rec := httptest.NewRecorder()
	handler.CreateMyReel(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 Created, got %d: %s", rec.Code, rec.Body.String())
	}

	if len(reelRepo.createdReels) != 1 {
		t.Fatalf("expected 1 reel created, got %d", len(reelRepo.createdReels))
	}

	created := reelRepo.createdReels[0]
	if created.ProcessingStatus != models.ReelProcessingPending {
		t.Fatalf("expected processing_status PENDING for reel with music, got %s", created.ProcessingStatus)
	}
	if created.PublishedAt != nil {
		t.Fatalf("expected published_at to be nil while processing, got %v", created.PublishedAt)
	}
}

func TestReelUpload_OriginalAudioMuted_MarksPending(t *testing.T) {
	reelRepo := &mockReelRepo{}
	reelService := services.NewReelService(reelRepo)
	musicService := services.NewMusicService(&mockMusicRepoForUpload{})
	storage := services.NewTestR2StorageService("https://media.salemx.com.ng", "salemx-test")

	handler := NewReelHandler(reelService, nil, musicService, storage)

	fields := map[string]string{
		"duration_ms":          "10000",
		"original_audio_muted": "true",
	}
	videoBytes := append([]byte("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"), bytes.Repeat([]byte{0}, 100)...)

	req, _ := createMultipartUploadRequest(t, fields, videoBytes)
	req = req.WithContext(middleware.WithUserID(req.Context(), 100))

	rec := httptest.NewRecorder()
	handler.CreateMyReel(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 Created, got %d: %s", rec.Code, rec.Body.String())
	}

	created := reelRepo.createdReels[0]
	if created.ProcessingStatus != models.ReelProcessingPending {
		t.Fatalf("expected processing_status PENDING when muted, got %s", created.ProcessingStatus)
	}
	if created.PublishedAt != nil {
		t.Fatalf("expected published_at to be nil while processing, got %v", created.PublishedAt)
	}
}

func TestReelUpload_MusicSyncPermission_ThirdPartyUnlicensed(t *testing.T) {
	otherArtistID := 88
	reelRepo := &mockReelRepo{}
	reelService := services.NewReelService(reelRepo)
	musicRepo := &mockMusicRepoForUpload{
		tracks: map[int]models.Music{
			300: {
				ID:             300,
				SongTitle:      "Unlicensed Third-Party Track",
				ArtistID:       &otherArtistID,
				AllowReelsSync: false, // NO sync rights
			},
		},
	}
	musicService := services.NewMusicService(musicRepo)
	storage := services.NewTestR2StorageService("https://media.salemx.com.ng", "salemx-test")

	handler := NewReelHandler(reelService, nil, musicService, storage)

	fields := map[string]string{
		"duration_ms": "15000",
		"music_id":    "300",
	}
	videoBytes := append([]byte("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"), bytes.Repeat([]byte{0}, 100)...)

	req, _ := createMultipartUploadRequest(t, fields, videoBytes)
	req = req.WithContext(middleware.WithUserID(req.Context(), 100))

	rec := httptest.NewRecorder()
	handler.CreateMyReel(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for unlicensed sync, got %d: %s", rec.Code, rec.Body.String())
	}

	var errResp struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("failed to decode error response: %v", err)
	}
	if errResp.Error.Code != "MUSIC_SYNC_UNLICENSED" {
		t.Fatalf("expected error code MUSIC_SYNC_UNLICENSED, got %q", errResp.Error.Code)
	}

	// Verify no reel was saved
	if len(reelRepo.createdReels) != 0 {
		t.Fatalf("expected 0 reels created, got %d", len(reelRepo.createdReels))
	}
}

func TestReelUpload_MusicNotFound(t *testing.T) {
	reelRepo := &mockReelRepo{}
	reelService := services.NewReelService(reelRepo)
	musicRepo := &mockMusicRepoForUpload{
		tracks: map[int]models.Music{},
	}
	musicService := services.NewMusicService(musicRepo)
	storage := services.NewTestR2StorageService("https://media.salemx.com.ng", "salemx-test")

	handler := NewReelHandler(reelService, nil, musicService, storage)

	fields := map[string]string{
		"duration_ms": "15000",
		"music_id":    "99999",
	}
	videoBytes := []byte("fake-mp4-video-content-stream")

	req, _ := createMultipartUploadRequest(t, fields, videoBytes)
	req = req.WithContext(middleware.WithUserID(req.Context(), 100))

	rec := httptest.NewRecorder()
	handler.CreateMyReel(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 Bad Request for nonexistent music, got %d: %s", rec.Code, rec.Body.String())
	}
	_ = fmt.Sprintf("")
}
