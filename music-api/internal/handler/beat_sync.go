package handler

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"

	"music-api/internal/repository"
	"music-api/internal/services"
)

type BeatSyncHandler struct {
	beatDetector *services.BeatDetectorService
	musicRepo    *repository.MusicRepository
	storage      services.MediaStorage
}

func NewBeatSyncHandler(
	beatDetector *services.BeatDetectorService,
	musicRepo *repository.MusicRepository,
	storage services.MediaStorage,
) *BeatSyncHandler {
	return &BeatSyncHandler{
		beatDetector: beatDetector,
		musicRepo:    musicRepo,
		storage:      storage,
	}
}

type BeatDetectRequest struct {
	AudioURL   string `json:"audio_url"`
	StartMS    int64  `json:"start_ms"`
	DurationMS int64  `json:"duration_ms"`
	MusicID    *int64 `json:"music_id"`
}

func (h *BeatSyncHandler) DetectBeats(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req BeatDetectRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":        "failed",
			"error_message": "Invalid request body: " + err.Error(),
		})
		return
	}

	var localAudioFile string
	var cleanupLocalFile bool
	defer func() {
		if cleanupLocalFile && localAudioFile != "" {
			_ = os.Remove(localAudioFile)
		}
	}()

	audioURL := strings.TrimSpace(req.AudioURL)

	// Primary Secure Path: Authorized Music Asset directly from R2 Storage via MusicID
	if req.MusicID != nil && h.musicRepo != nil {
		music, err := h.musicRepo.GetByID(r.Context(), int(*req.MusicID))
		if err == nil {
			if strings.TrimSpace(music.AudioKey) != "" && h.storage != nil {
				tmpFile, createErr := os.CreateTemp("", "salemx_beat_r2_*.audio")
				if createErr == nil {
					downloadErr := h.storage.DownloadObject(r.Context(), strings.TrimSpace(music.AudioKey), tmpFile)
					_ = tmpFile.Close()
					if downloadErr == nil {
						localAudioFile = tmpFile.Name()
						cleanupLocalFile = true
					} else {
						_ = os.Remove(tmpFile.Name())
					}
				}
			}
			if localAudioFile == "" && audioURL == "" {
				audioURL = strings.TrimSpace(music.AudioURL)
			}
		}
	}

	var result *services.BeatDetectResult
	var err error

	if localAudioFile != "" {
		result, err = h.beatDetector.DetectBeatsLocalFile(r.Context(), localAudioFile, req.StartMS, req.DurationMS)
	} else if audioURL != "" {
		result, err = h.beatDetector.DetectBeats(r.Context(), audioURL, req.StartMS, req.DurationMS)
	} else {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":        "failed",
			"error_message": "Audio URL or valid Music ID is required",
		})
		return
	}

	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":        "failed",
			"error_message": "Failed to analyze beats: " + err.Error(),
		})
		return
	}

	w.Header().Set("Content-Type", "application/json")
	if result.Status == "failed" {
		w.WriteHeader(http.StatusBadRequest)
	} else {
		w.WriteHeader(http.StatusOK)
	}
	_ = json.NewEncoder(w).Encode(result)
}
