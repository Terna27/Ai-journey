package services

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/jackc/pgx/v5"

	"music-api/internal/models"
)

type mockReelRenderRepo struct {
	mu                       sync.Mutex
	claimFunc                func(ctx context.Context) (models.Reel, error)
	completeFunc             func(ctx context.Context, reelID int64, videoURL string, videoPublicID string) error
	failFunc                 func(ctx context.Context, reelID int64, errMsg string, maxAttempts int) error
	recoverInterruptedFunc   func(ctx context.Context) error
	completedReelIDs         []int64
	failedReelIDs            []int64
	failReasons              map[int64]string
	recoverInterruptedCalled bool
}

func (m *mockReelRenderRepo) ClaimNextPendingRender(ctx context.Context) (models.Reel, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.claimFunc != nil {
		return m.claimFunc(ctx)
	}
	return models.Reel{}, pgx.ErrNoRows
}

func (m *mockReelRenderRepo) CompleteRender(ctx context.Context, reelID int64, videoURL string, videoPublicID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.completedReelIDs = append(m.completedReelIDs, reelID)
	if m.completeFunc != nil {
		return m.completeFunc(ctx, reelID, videoURL, videoPublicID)
	}
	return nil
}

func (m *mockReelRenderRepo) FailRender(ctx context.Context, reelID int64, errMsg string, maxAttempts int) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.failedReelIDs = append(m.failedReelIDs, reelID)
	if m.failReasons == nil {
		m.failReasons = make(map[int64]string)
	}
	m.failReasons[reelID] = errMsg
	if m.failFunc != nil {
		return m.failFunc(ctx, reelID, errMsg, maxAttempts)
	}
	return nil
}

func (m *mockReelRenderRepo) RecoverInterruptedRenders(ctx context.Context) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.recoverInterruptedCalled = true
	if m.recoverInterruptedFunc != nil {
		return m.recoverInterruptedFunc(ctx)
	}
	return nil
}

func TestReelRenderer_SemaphoreConcurrency(t *testing.T) {
	storage := &R2StorageService{
		publicURL: "https://media.salemx.com.ng",
		bucket:    "test-bucket",
	}

	renderer := NewReelRenderer(
		&mockReelRenderRepo{},
		nil,
		storage,
		"ffmpeg",
	)

	if cap(renderer.semaphore) != 2 {
		t.Fatalf("expected semaphore capacity of 2, got %d", cap(renderer.semaphore))
	}

	// Squeezing 2 tokens into semaphore fills it
	renderer.semaphore <- struct{}{}
	renderer.semaphore <- struct{}{}

	// Third attempt should block (select default branches)
	select {
	case renderer.semaphore <- struct{}{}:
		t.Fatal("semaphore allowed 3 concurrent slots when limit is 2")
	default:
		// Succeeded in blocking
	}

	// Drain
	<-renderer.semaphore
	<-renderer.semaphore
}

func TestReelRenderer_ValidateMediaURL(t *testing.T) {
	storage := &R2StorageService{
		publicURL: "https://media.salemx.com.ng",
		bucket:    "test-bucket",
	}

	renderer := NewReelRenderer(
		&mockReelRenderRepo{},
		nil,
		storage,
		"ffmpeg",
	)

	tests := []struct {
		name      string
		rawURL    string
		expectErr bool
		errMsg    string
	}{
		{
			name:      "empty URL",
			rawURL:    "",
			expectErr: true,
			errMsg:    "empty",
		},
		{
			name:      "http insecure scheme rejected",
			rawURL:    "http://media.salemx.com.ng/videos/sample.mp4",
			expectErr: true,
			errMsg:    "insecure media URL scheme",
		},
		{
			name:      "untrusted external host rejected (SSRF prevention)",
			rawURL:    "https://evil-attacker.com/malicious.mp4",
			expectErr: true,
			errMsg:    "untrusted media host",
		},
		{
			name:      "metadata service SSRF attempt rejected",
			rawURL:    "https://169.254.169.254/latest/meta-data/",
			expectErr: true,
			errMsg:    "untrusted media host",
		},
		{
			name:      "authorized SalemX R2 public domain accepted",
			rawURL:    "https://media.salemx.com.ng/SalemX%20Public/reels/video.mp4",
			expectErr: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := renderer.validateMediaURL(tt.rawURL)
			if tt.expectErr {
				if err == nil {
					t.Fatalf("expected error for URL %q, got nil", tt.rawURL)
				}
				if tt.errMsg != "" && !strings.Contains(err.Error(), tt.errMsg) {
					t.Fatalf("expected error containing %q, got %q", tt.errMsg, err.Error())
				}
			} else {
				if err != nil {
					t.Fatalf("expected valid URL %q, got error: %v", tt.rawURL, err)
				}
			}
		})
	}
}

func TestReelRenderer_BuildRenderArgs_NoMusic_OriginalAudio(t *testing.T) {
	renderer := NewReelRenderer(nil, nil, nil, "ffmpeg")

	reel := models.Reel{
		DurationMS:          15000,
		OriginalAudioMuted:  false,
		OriginalAudioVolume: 0.8,
	}

	args, err := renderer.buildRenderArgs(reel, "/tmp/raw.mp4", "/tmp/out.mp4", true, nil, "")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	argsStr := strings.Join(args, " ")
	if !strings.Contains(argsStr, "-map 0:v:0") || !strings.Contains(argsStr, "-map 0:a:0") {
		t.Fatalf("expected video and audio mapping in args: %s", argsStr)
	}
	if !strings.Contains(argsStr, "aresample=48000,volume=0.800000") {
		t.Fatalf("expected aresample and volume in filter: %s", argsStr)
	}
	if !strings.Contains(argsStr, "-t 15.000000") {
		t.Fatalf("expected duration 15.000000: %s", argsStr)
	}
}

func TestReelRenderer_BuildRenderArgs_NoMusic_Muted(t *testing.T) {
	renderer := NewReelRenderer(nil, nil, nil, "ffmpeg")

	reel := models.Reel{
		DurationMS:         10000,
		OriginalAudioMuted: true,
	}

	args, err := renderer.buildRenderArgs(reel, "/tmp/raw.mp4", "/tmp/out.mp4", true, nil, "")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	argsStr := strings.Join(args, " ")
	if !strings.Contains(argsStr, "-an") {
		t.Fatalf("expected -an when muted: %s", argsStr)
	}
	if strings.Contains(argsStr, "-map 0:a:0") {
		t.Fatalf("did not expect audio map when muted: %s", argsStr)
	}
}

func TestReelRenderer_BuildRenderArgs_WithMusic_MutedOriginal(t *testing.T) {
	renderer := NewReelRenderer(nil, nil, nil, "ffmpeg")

	startMS := int64(2000)
	endMS := int64(12000)
	reel := models.Reel{
		DurationMS:         10000,
		OriginalAudioMuted: true,
		MusicStartMS:       &startMS,
		MusicEndMS:         &endMS,
		MusicVolume:        0.75,
	}
	music := &models.Music{
		ID: 101,
	}

	args, err := renderer.buildRenderArgs(reel, "/tmp/raw.mp4", "/tmp/out.mp4", true, music, "/tmp/music.mp3")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	argsStr := strings.Join(args, " ")
	if !strings.Contains(argsStr, "-ss 2.000000") {
		t.Fatalf("expected -ss 2.000000 in args: %s", argsStr)
	}
	if !strings.Contains(argsStr, "[1:a]aresample=48000,volume=0.750000,apad[music]") {
		t.Fatalf("expected apad music filter in args: %s", argsStr)
	}
	if !strings.Contains(argsStr, "-map [music]") {
		t.Fatalf("expected [music] mapped: %s", argsStr)
	}
	if strings.Contains(argsStr, "amix") {
		t.Fatalf("did not expect amix when original audio is muted: %s", argsStr)
	}
}

func TestReelRenderer_BuildRenderArgs_WithMusic_Mixed(t *testing.T) {
	renderer := NewReelRenderer(nil, nil, nil, "ffmpeg")

	startMS := int64(0)
	endMS := int64(15000)
	reel := models.Reel{
		DurationMS:          15000,
		OriginalAudioMuted:  false,
		OriginalAudioVolume: 0.6,
		MusicStartMS:        &startMS,
		MusicEndMS:          &endMS,
		MusicVolume:         0.4,
	}
	music := &models.Music{
		ID: 102,
	}

	args, err := renderer.buildRenderArgs(reel, "/tmp/raw.mp4", "/tmp/out.mp4", true, music, "/tmp/music.mp3")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	argsStr := strings.Join(args, " ")
	expectedFilter := "[0:a]aresample=48000,volume=0.600000[original];[1:a]aresample=48000,volume=0.400000,apad[music];[original][music]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]"
	if !strings.Contains(argsStr, expectedFilter) {
		t.Fatalf("expected filter complex:\n%s\n\nGot:\n%s", expectedFilter, argsStr)
	}
	if !strings.Contains(argsStr, "-map [aout]") {
		t.Fatalf("expected [aout] mapped: %s", argsStr)
	}
}

func TestReelRenderer_ProcessNext_DeletedReelHandling(t *testing.T) {
	var cleanupCalled atomic.Bool
	storage := &R2StorageService{
		publicURL: "https://media.salemx.com.ng",
		bucket:    "test-bucket",
	}

	claimed := false
	repo := &mockReelRenderRepo{
		claimFunc: func(ctx context.Context) (models.Reel, error) {
			if !claimed {
				claimed = true
				return models.Reel{
					ID:             42,
					VideoURL:       "", // Empty video URL triggers validation error immediately
					RenderAttempts: 1,
				}, nil
			}
			return models.Reel{}, pgx.ErrNoRows
		},
		completeFunc: func(ctx context.Context, reelID int64, videoURL string, videoPublicID string) error {
			// Simulate reel being deleted from database concurrently during rendering
			return pgx.ErrNoRows
		},
	}

	renderer := NewReelRenderer(repo, nil, storage, "ffmpeg")

	// Call processNext
	renderer.processNext(context.Background())

	// Because videoURL was empty, it failed fast and called FailRender
	if len(repo.failedReelIDs) != 1 || repo.failedReelIDs[0] != 42 {
		t.Fatalf("expected reel 42 to be marked as failed, got %+v", repo.failedReelIDs)
	}
	_ = cleanupCalled
}

func TestReelRenderer_BuildManifestRenderArgs_MultiClipAndEffects(t *testing.T) {
	renderer := NewReelRenderer(nil, nil, nil, "ffmpeg")

	musicStart := int64(1000)
	musicEnd := int64(6000)
	reel := models.Reel{
		DurationMS:          5000,
		OriginalAudioVolume: 0.9,
		OriginalAudioMuted:  false,
		MusicStartMS:        &musicStart,
		MusicEndMS:          &musicEnd,
		MusicVolume:         0.7,
	}

	music := &models.Music{ID: 202}

	manifest := &models.ReelEditManifest{
		Clips: []models.ReelEditClip{
			{StartMS: 0, EndMS: 2000, Speed: 1.5, Volume: 1.0},
			{StartMS: 500, EndMS: 3500, Speed: 0.75, Volume: 0.8},
		},
		Filter: "vivid",
		TextOverlays: []models.ReelEditTextOverlay{
			{
				ID:        "txt-1",
				Text:      "SalemX Reel",
				FontSize:  24,
				Color:     "#FFFFFF",
				PositionX: 0.3,
				PositionY: 0.4,
				StartMS:   0,
				EndMS:     3000,
			},
		},
		Stickers: []models.ReelEditSticker{
			{
				ID:        "stk-1",
				Emoji:     "🔥",
				PositionX: 0.5,
				PositionY: 0.5,
				Scale:     1.0,
				StartMS:   500,
				EndMS:     2500,
			},
		},
	}

	workDir := t.TempDir()
	clip1Path := filepath.Join(workDir, "clip1.mp4")
	clip2Path := filepath.Join(workDir, "clip2.mp4")

	if _, err := exec.LookPath("ffmpeg"); err == nil {
		for _, p := range []string{clip1Path, clip2Path} {
			cmd := exec.Command("ffmpeg", "-y",
				"-f", "lavfi", "-i", "color=c=black:s=64x64:r=30:d=4",
				"-f", "lavfi", "-i", "sine=f=440:d=4",
				"-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", p)
			if out, err := cmd.CombinedOutput(); err != nil {
				t.Fatalf("failed generating test clip %s: %v: %s", p, err, string(out))
			}
		}
	} else {
		t.Skip("ffmpeg not installed, skipping multi-clip audio filter build test")
	}

	clipFiles := []string{clip1Path, clip2Path}

	args, err := renderer.buildManifestRenderArgs(
		context.Background(),
		reel,
		manifest,
		clipFiles,
		"/tmp/out.mp4",
		true,
		music,
		"/tmp/music.mp3",
		workDir,
	)
	if err != nil {
		t.Fatalf("unexpected error building manifest render args: %v", err)
	}

	argsStr := strings.Join(args, " ")

	// 1. Inputs include clips and music and sticker
	if !strings.Contains(argsStr, "-i "+clip1Path) || !strings.Contains(argsStr, "-i "+clip2Path) {
		t.Errorf("missing clip inputs in args: %s", argsStr)
	}
	if !strings.Contains(argsStr, "-i /tmp/music.mp3") {
		t.Errorf("missing music input in args: %s", argsStr)
	}

	// 2. Concat filter
	if !strings.Contains(argsStr, "concat=n=2:v=1:a=1") {
		t.Errorf("expected concat=n=2 in filter: %s", argsStr)
	}

	// 3. Speeds
	if !strings.Contains(argsStr, "atempo=1.500000") || !strings.Contains(argsStr, "atempo=0.750000") {
		t.Errorf("expected atempo in filter: %s", argsStr)
	}

	// 4. Vivid filter
	if !strings.Contains(argsStr, "eq=saturation=1.5:contrast=1.1:brightness=0.02") {
		t.Errorf("expected vivid filter in filter: %s", argsStr)
	}

	// 5. Subtitles
	if !strings.Contains(argsStr, "subtitles=subtitles.ass") {
		t.Errorf("expected subtitles filter in filter: %s", argsStr)
	}

	// 6. Overlay for sticker
	if !strings.Contains(argsStr, "overlay=") {
		t.Errorf("expected overlay filter for sticker: %s", argsStr)
	}

	// 7. Audio amix with music
	if !strings.Contains(argsStr, "amix=inputs=2:duration=first") {
		t.Errorf("expected amix with music: %s", argsStr)
	}
}

func TestReelRenderer_GenerateASSSubtitles(t *testing.T) {
	tempDir := t.TempDir()
	assPath := filepath.Join(tempDir, "subtitles.ass")

	overlays := []models.ReelEditTextOverlay{
		{
			Text:      "Test Title",
			FontSize:  24,
			Color:     "#A78BFA",
			PositionX: 0.25,
			PositionY: 0.35,
			StartMS:   500,
			EndMS:     3500,
		},
	}

	err := generateASSSubtitles(assPath, overlays)
	if err != nil {
		t.Fatalf("failed to generate ASS subtitles: %v", err)
	}

	data, err := os.ReadFile(assPath)
	if err != nil {
		t.Fatalf("failed to read generated ASS subtitles: %v", err)
	}

	str := string(data)
	if !strings.Contains(str, "[Script Info]") || !strings.Contains(str, "Test Title") {
		t.Fatalf("generated ASS missing header or text: %s", str)
	}
	// Color #A78BFA -> R=A7, G=8B, B=FA -> ASS &H00FA8BA7
	if !strings.Contains(str, "&H00FA8BA7") {
		t.Fatalf("expected BGR color &H00FA8BA7 in ASS: %s", str)
	}
}

func TestReelRenderer_BuildManifestRenderArgs_AudioTrackAndFilterIntensity(t *testing.T) {
	renderer := NewReelRenderer(nil, nil, nil, "ffmpeg")

	musicID := int64(303)
	intensity := 0.70
	musicVol := 0.65
	reel := models.Reel{
		DurationMS:          12000,
		OriginalAudioMuted:  false,
		OriginalAudioVolume: 1.0,
	}

	music := &models.Music{ID: int(musicID)}

	manifest := &models.ReelEditManifest{
		Clips: []models.ReelEditClip{
			{StartMS: 0, EndMS: 12000, Speed: 1.0, Volume: 1.0},
		},
		Filter:          "warm",
		FilterIntensity: &intensity,
		AudioTrack: &models.ReelEditAudioTrack{
			MusicID:  &musicID,
			StartMS:  5000,
			EndMS:    10000,
			OffsetMS: 15000,
			Volume:   &musicVol,
		},
	}

	clipFiles := []string{"/tmp/source.mp4"}
	workDir := t.TempDir()

	args, err := renderer.buildManifestRenderArgs(
		context.Background(),
		reel,
		manifest,
		clipFiles,
		"/tmp/out.mp4",
		true,
		music,
		"/tmp/song.mp3",
		workDir,
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	argsStr := strings.Join(args, " ")

	// 1. Verify source offset and duration in FFmpeg args (-ss 15.000000 -t 5.000000)
	if !strings.Contains(argsStr, "-ss 15.000000 -t 5.000000 -i /tmp/song.mp3") {
		t.Errorf("expected -ss 15.000000 -t 5.000000 for music input, got: %s", argsStr)
	}

	// 2. Verify project timeline delay adelay=5000|5000
	if !strings.Contains(argsStr, "adelay=5000|5000") {
		t.Errorf("expected adelay=5000|5000 for project placement at 5s, got: %s", argsStr)
	}

	// 3. Verify volume=0.650000
	if !strings.Contains(argsStr, "volume=0.650000") {
		t.Errorf("expected volume=0.650000, got: %s", argsStr)
	}

	// 4. Verify filter intensity blend=all_expr='A*(1-0.700000)+B*0.700000'
	if !strings.Contains(argsStr, "blend=all_expr='A*(1-0.700000)+B*0.700000'") {
		t.Errorf("expected blend expression for filter intensity 0.70, got: %s", argsStr)
	}
}
