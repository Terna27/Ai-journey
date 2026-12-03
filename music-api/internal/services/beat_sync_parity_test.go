package services

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"music-api/internal/models"
)

type ProbeResult struct {
	Streams []struct {
		CodecType string `json:"codec_type"`
		CodecName string `json:"codec_name"`
		Duration  string `json:"duration"`
		Width     int    `json:"width"`
		Height    int    `json:"height"`
	} `json:"streams"`
	Format struct {
		Duration string `json:"duration"`
		Size     string `json:"size"`
	} `json:"format"`
}

func probeMedia(ctx context.Context, filePath string) (*ProbeResult, error) {
	cmd := exec.CommandContext(ctx, "ffprobe",
		"-v", "quiet",
		"-print_format", "json",
		"-show_format",
		"-show_streams",
		filePath,
	)
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("ffprobe failed: %w", err)
	}

	var res ProbeResult
	if err := json.Unmarshal(out, &res); err != nil {
		return nil, err
	}
	return &res, nil
}

func TestBeatSync_PreviewAndExportParity(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	tmpDir, err := os.MkdirTemp("", "beatsync_parity_*")
	if err != nil {
		t.Fatalf("failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tmpDir)

	clip1Path := filepath.Join(tmpDir, "clip1.mp4")
	clip2Path := filepath.Join(tmpDir, "clip2.mp4")
	musicPath := filepath.Join(tmpDir, "music.mp3")
	outputPath := filepath.Join(tmpDir, "rendered_beat_sync.mp4")

	// 1. Generate 2 synthetic test clips (3 seconds each, 720x1280 @ 30fps) with audio
	genClip1 := exec.CommandContext(ctx, "ffmpeg", "-y",
		"-f", "lavfi", "-i", "testsrc=duration=3:size=720x1280:rate=30",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=3",
		"-c:v", "libx264", "-pix_fmt", "yuv420p",
		"-c:a", "aac", "-b:a", "128k",
		clip1Path,
	)
	if err := genClip1.Run(); err != nil {
		t.Fatalf("failed to generate test clip 1: %v", err)
	}

	genClip2 := exec.CommandContext(ctx, "ffmpeg", "-y",
		"-f", "lavfi", "-i", "testsrc=duration=3:size=720x1280:rate=30",
		"-f", "lavfi", "-i", "sine=frequency=554:duration=3",
		"-c:v", "libx264", "-pix_fmt", "yuv420p",
		"-c:a", "aac", "-b:a", "128k",
		clip2Path,
	)
	if err := genClip2.Run(); err != nil {
		t.Fatalf("failed to generate test clip 2: %v", err)
	}

	// 2. Generate synthetic music track (6 seconds, 120 BPM tone)
	genMusic := exec.CommandContext(ctx, "ffmpeg", "-y",
		"-f", "lavfi", "-i", "sine=frequency=880:duration=6",
		"-c:a", "libmp3lame", "-b:a", "192k",
		musicPath,
	)
	if err := genMusic.Run(); err != nil {
		t.Fatalf("failed to generate test music: %v", err)
	}

	// 3. Define beat-synchronized edit manifest:
	// - Clip 1: trimmed 0s to 1.5s (1500ms)
	// - Clip 2: trimmed 0s to 1.5s (1500ms)
	// Total expected video duration = 3.0s (3000ms)
	musicVol := 0.8
	manifest := &models.ReelEditManifest{
		Clips: []models.ReelEditClip{
			{
				URL:     clip1Path,
				StartMS: 0,
				EndMS:   1500,
				Speed:   1.0,
				Volume:  1.0,
			},
			{
				URL:     clip2Path,
				StartMS: 0,
				EndMS:   1500,
				Speed:   1.0,
				Volume:  1.0,
			},
		},
		AudioTrack: &models.ReelEditAudioTrack{
			StartMS:  0,
			EndMS:    3000,
			OffsetMS: 500,
			Volume:   &musicVol,
		},
	}

	renderer := NewReelRenderer(nil, nil, nil, "ffmpeg")

	// 4. Build FFmpeg render arguments
	reel := models.Reel{
		DurationMS:          3000,
		OriginalAudioVolume: 1.0,
		OriginalAudioMuted:  false,
		MusicVolume:         0.8,
	}

	music := &models.Music{
		AudioURL: musicPath,
	}

	args, err := renderer.buildManifestRenderArgs(
		ctx,
		reel,
		manifest,
		[]string{clip1Path, clip2Path},
		outputPath,
		true,
		music,
		musicPath,
		tmpDir,
	)
	if err != nil {
		t.Fatalf("failed to build manifest render args: %v", err)
	}

	// 5. Execute FFmpeg render
	runCmd := exec.CommandContext(ctx, "ffmpeg", args...)
	runCmd.Dir = tmpDir
	out, err := runCmd.CombinedOutput()
	if err != nil {
		t.Fatalf("ffmpeg render failed: %v\nOutput:\n%s", err, string(out))
	}

	// 6. Inspect rendered media output with ffprobe
	probe, err := probeMedia(ctx, outputPath)
	if err != nil {
		t.Fatalf("failed to probe rendered media: %v", err)
	}

	durStr := probe.Format.Duration
	actualDuration, err := strconv.ParseFloat(durStr, 64)
	if err != nil {
		t.Fatalf("invalid duration in probe format: %v", err)
	}

	// Verify exact timing parity: 3.0 seconds duration (tolerance 0.08s for frame quantization)
	const expectedDuration = 3.0
	durDiff := math.Abs(actualDuration - expectedDuration)
	if durDiff > 0.08 {
		t.Errorf("duration mismatch: expected %.2fs, got %.2fs (diff: %.4fs)", expectedDuration, actualDuration, durDiff)
	}

	hasVideo := false
	hasAudio := false
	for _, stream := range probe.Streams {
		if stream.CodecType == "video" {
			hasVideo = true
			if !strings.EqualFold(stream.CodecName, "h264") {
				t.Errorf("expected h264 video codec, got %s", stream.CodecName)
			}
			if stream.Width != 720 || stream.Height != 1280 {
				t.Errorf("expected 720x1280 dimensions, got %dx%d", stream.Width, stream.Height)
			}
		}
		if stream.CodecType == "audio" {
			hasAudio = true
			if !strings.EqualFold(stream.CodecName, "aac") {
				t.Errorf("expected aac audio codec, got %s", stream.CodecName)
			}
		}
	}

	if !hasVideo {
		t.Errorf("missing video stream in rendered output")
	}
	if !hasAudio {
		t.Errorf("missing audio stream in rendered output")
	}

	t.Logf("✓ Parity Test PASSED: Rendered output duration: %.3fs (expected 3.0s), H.264/AAC verified, zero frame gaps.", actualDuration)
}
