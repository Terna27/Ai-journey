package services

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"testing"

	"music-api/internal/models"
)

type ffprobeStream struct {
	CodecType string `json:"codec_type"`
	CodecName string `json:"codec_name"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
	PixFmt    string `json:"pix_fmt"`
	RFrameRate string `json:"r_frame_rate"`
	SampleRate string `json:"sample_rate"`
}

type ffprobeFormat struct {
	Duration string `json:"duration"`
	Size     string `json:"size"`
}

type ffprobeOutput struct {
	Streams []ffprobeStream `json:"streams"`
	Format  ffprobeFormat   `json:"format"`
}

func probeVideo(probePath string, filename string) (*ffprobeOutput, error) {
	cmd := exec.Command(
		probePath,
		"-v", "quiet",
		"-print_format", "json",
		"-show_format",
		"-show_streams",
		filename,
	)
	data, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("ffprobe failed: %w", err)
	}

	var out ffprobeOutput
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, fmt.Errorf("parse ffprobe json: %w", err)
	}

	return &out, nil
}

func TestReelRenderer_E2E_CompleteEditingWorkflowAndExport(t *testing.T) {
	ffmpegPath := "ffmpeg"
	ffprobePath := "ffprobe"

	if _, err := exec.LookPath(ffmpegPath); err != nil {
		t.Skip("ffmpeg not installed, skipping real video render test")
	}
	if _, err := exec.LookPath(ffprobePath); err != nil {
		t.Skip("ffprobe not installed, skipping real video render test")
	}

	workDir := t.TempDir()

	// 1. Generate real source clip 1 (4 seconds, blue, 440Hz tone)
	clip1Path := filepath.Join(workDir, "src_clip1.mp4")
	cmd1 := exec.Command(
		ffmpegPath, "-y",
		"-f", "lavfi", "-i", "color=c=blue:s=720x1280:r=30:d=4",
		"-f", "lavfi", "-i", "sine=f=440:d=4",
		"-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
		clip1Path,
	)
	if out, err := cmd1.CombinedOutput(); err != nil {
		t.Fatalf("failed to generate source clip 1: %v: %s", err, string(out))
	}

	// 2. Generate real source clip 2 (5 seconds, red, 880Hz tone)
	clip2Path := filepath.Join(workDir, "src_clip2.mp4")
	cmd2 := exec.Command(
		ffmpegPath, "-y",
		"-f", "lavfi", "-i", "color=c=red:s=720x1280:r=30:d=5",
		"-f", "lavfi", "-i", "sine=f=880:d=5",
		"-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
		clip2Path,
	)
	if out, err := cmd2.CombinedOutput(); err != nil {
		t.Fatalf("failed to generate source clip 2: %v: %s", err, string(out))
	}

	// 3. Generate background music file (10 seconds, 330Hz tone)
	musicFilePath := filepath.Join(workDir, "bg_music.mp3")
	cmdMusic := exec.Command(
		ffmpegPath, "-y",
		"-f", "lavfi", "-i", "sine=f=330:d=10",
		"-c:a", "libmp3lame",
		musicFilePath,
	)
	if out, err := cmdMusic.CombinedOutput(); err != nil {
		t.Fatalf("failed to generate background music: %v: %s", err, string(out))
	}

	// 4. Construct complete Reel edit sequence matching user journey:
	// - Clip 1: Trimmed from 0 to 3000ms, speed 1.5x (duration = 2000ms)
	// - Clip 2: Split into Segment A (0 to 2000ms, speed 1.0x -> 2000ms) and Segment B (2000ms to 4000ms, speed 2.0x -> 1000ms)
	// - Reordered sequence: [Segment 2A, Clip 1, Segment 2B]
	//   Total duration = 2000ms + 2000ms + 1000ms = 5000ms (5.0 seconds)
	// - Visual filter: vivid
	// - Text overlay: "SalemX Acceptance" from 0.5s to 3.5s
	// - Sticker: "🔥" from 1.0s to 4.0s
	// - Background music: volume 0.6, original audio: volume 0.8
	musicStart := int64(0)
	musicEnd := int64(5000)
	reel := models.Reel{
		ID:                  999,
		DurationMS:          5000,
		OriginalAudioVolume: 0.8,
		OriginalAudioMuted:  false,
		MusicID:             new(int64),
		MusicStartMS:        &musicStart,
		MusicEndMS:          &musicEnd,
		MusicVolume:         0.6,
	}
	*reel.MusicID = 888

	manifest := &models.ReelEditManifest{
		Clips: []models.ReelEditClip{
			{StartMS: 0, EndMS: 2000, Speed: 1.0, Volume: 1.0}, // Segment 2A
			{StartMS: 0, EndMS: 3000, Speed: 1.5, Volume: 1.0}, // Clip 1
			{StartMS: 2000, EndMS: 4000, Speed: 2.0, Volume: 1.0}, // Segment 2B
		},
		Filter: "vivid",
		TextOverlays: []models.ReelEditTextOverlay{
			{
				ID:        "txt-1",
				Text:      "SalemX Acceptance",
				FontSize:  28,
				Color:     "#A78BFA",
				PositionX: 0.25,
				PositionY: 0.35,
				StartMS:   500,
				EndMS:     3500,
			},
		},
		Stickers: []models.ReelEditSticker{
			{
				ID:        "stk-1",
				Emoji:     "🔥",
				PositionX: 0.45,
				PositionY: 0.45,
				Scale:     1.2,
				StartMS:   1000,
				EndMS:     4000,
			},
		},
	}

	clipFiles := []string{clip2Path, clip1Path, clip2Path}
	outputVideo := filepath.Join(workDir, "final_exported_reel.mp4")

	renderer := NewReelRenderer(nil, nil, nil, ffmpegPath)

	renderErr := renderer.renderFFmpegWithManifest(
		context.Background(),
		reel,
		manifest,
		clipFiles,
		outputVideo,
		true,
		&models.Music{ID: 888, SongTitle: "SalemX Track"},
		musicFilePath,
		workDir,
	)
	if renderErr != nil {
		t.Fatalf("renderFFmpegWithManifest failed: %v", renderErr)
	}

	// Copy to /tmp/salemx_exported_reel.mp4 for persistent inspection and frame verification
	_ = exec.Command("cp", outputVideo, "/tmp/salemx_exported_reel.mp4").Run()

	// 5. Inspect exported output with ffprobe
	fi, err := os.Stat(outputVideo)
	if err != nil || fi.Size() == 0 {
		t.Fatalf("output video file is missing or empty (size=%d)", fi.Size())
	}

	probe, err := probeVideo(ffprobePath, outputVideo)
	if err != nil {
		t.Fatalf("ffprobe error on rendered output: %v", err)
	}

	// Verify duration
	durationSec, err := strconv.ParseFloat(probe.Format.Duration, 64)
	if err != nil {
		t.Fatalf("parse duration %q failed: %v", probe.Format.Duration, err)
	}
	if durationSec < 4.8 || durationSec > 5.2 {
		t.Fatalf("expected output duration ~5.0s, got %.2fs", durationSec)
	}

	// Verify video stream
	var hasVideo, hasAudio bool
	for _, stream := range probe.Streams {
		if stream.CodecType == "video" {
			hasVideo = true
			if stream.CodecName != "h264" {
				t.Errorf("expected video codec h264, got %s", stream.CodecName)
			}
			if stream.Width != 720 || stream.Height != 1280 {
				t.Errorf("expected dimensions 720x1280, got %dx%d", stream.Width, stream.Height)
			}
			if stream.PixFmt != "yuv420p" {
				t.Errorf("expected pix_fmt yuv420p for broad mobile compatibility, got %s", stream.PixFmt)
			}
		}
		if stream.CodecType == "audio" {
			hasAudio = true
			if stream.CodecName != "aac" {
				t.Errorf("expected audio codec aac, got %s", stream.CodecName)
			}
			if stream.SampleRate != "48000" {
				t.Errorf("expected audio sample rate 48000, got %s", stream.SampleRate)
			}
		}
	}

	if !hasVideo {
		t.Fatal("rendered output has no video stream")
	}
	if !hasAudio {
		t.Fatal("rendered output has no audio stream")
	}

	t.Logf("SUCCESS: Exported video verified! Duration: %.2fs, 720x1280, H264+AAC, Size: %d bytes", durationSec, fi.Size())
}

func TestReelRenderer_QualityPreservation_1080pAndLandscape(t *testing.T) {
	ffmpegPath := "ffmpeg"
	ffprobePath := "ffprobe"

	if _, err := exec.LookPath(ffmpegPath); err != nil {
		t.Skip("ffmpeg not installed, skipping test")
	}
	if _, err := exec.LookPath(ffprobePath); err != nil {
		t.Skip("ffprobe not installed, skipping test")
	}

	workDir := t.TempDir()

	// 1. Generate a real 1080p source video (1080x1920, 2s)
	src1080p := filepath.Join(workDir, "src_1080p.mp4")
	cmd1080p := exec.Command(
		ffmpegPath, "-y",
		"-f", "lavfi", "-i", "color=c=green:s=1080x1920:r=30:d=2",
		"-f", "lavfi", "-i", "sine=f=500:d=2",
		"-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
		src1080p,
	)
	if out, err := cmd1080p.CombinedOutput(); err != nil {
		t.Fatalf("failed to generate 1080p source: %v: %s", err, string(out))
	}

	out1080p := filepath.Join(workDir, "out_1080p.mp4")
	reel := models.Reel{
		DurationMS:          2000,
		OriginalAudioVolume: 1.0,
	}
	manifest := &models.ReelEditManifest{
		Clips: []models.ReelEditClip{
			{StartMS: 0, EndMS: 2000, Speed: 1.0, Volume: 1.0},
		},
		Filter: "warm",
		TextOverlays: []models.ReelEditTextOverlay{
			{
				Text:      "1080p Quality Test",
				FontSize:  32,
				Color:     "#FFFFFF",
				PositionX: 0.2,
				PositionY: 0.3,
				StartMS:   0,
				EndMS:     2000,
			},
		},
	}

	renderer := NewReelRenderer(nil, nil, nil, ffmpegPath)
	err := renderer.renderFFmpegWithManifest(
		context.Background(),
		reel,
		manifest,
		[]string{src1080p},
		out1080p,
		true,
		nil,
		"",
		workDir,
	)
	if err != nil {
		t.Fatalf("render 1080p manifest failed: %v", err)
	}

	probe1080, err := probeVideo(ffprobePath, out1080p)
	if err != nil {
		t.Fatalf("ffprobe error on 1080p output: %v", err)
	}

	var found1080 bool
	for _, stream := range probe1080.Streams {
		if stream.CodecType == "video" {
			found1080 = true
			if stream.Width != 1080 || stream.Height != 1920 {
				t.Fatalf("expected preserved 1080x1920 resolution, got %dx%d (video was wrongly downscaled!)", stream.Width, stream.Height)
			}
		}
	}
	if !found1080 {
		t.Fatal("1080p output has no video stream")
	}

	// 2. Generate a landscape source video (1920x1080, 2s)
	srcLandscape := filepath.Join(workDir, "src_landscape.mp4")
	cmdLandscape := exec.Command(
		ffmpegPath, "-y",
		"-f", "lavfi", "-i", "color=c=magenta:s=1920x1080:r=30:d=2",
		"-f", "lavfi", "-i", "sine=f=600:d=2",
		"-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
		srcLandscape,
	)
	if out, err := cmdLandscape.CombinedOutput(); err != nil {
		t.Fatalf("failed to generate landscape source: %v: %s", err, string(out))
	}

	outLandscape := filepath.Join(workDir, "out_landscape.mp4")
	manifestLandscape := &models.ReelEditManifest{
		Clips: []models.ReelEditClip{
			{StartMS: 0, EndMS: 2000, Speed: 1.0, Volume: 1.0},
		},
	}

	err = renderer.renderFFmpegWithManifest(
		context.Background(),
		reel,
		manifestLandscape,
		[]string{srcLandscape},
		outLandscape,
		true,
		nil,
		"",
		workDir,
	)
	if err != nil {
		t.Fatalf("render landscape manifest failed: %v", err)
	}

	probeLandscape, err := probeVideo(ffprobePath, outLandscape)
	if err != nil {
		t.Fatalf("ffprobe error on landscape output: %v", err)
	}

	var foundLandscape bool
	for _, stream := range probeLandscape.Streams {
		if stream.CodecType == "video" {
			foundLandscape = true
			if stream.Width != 1080 || stream.Height != 1920 {
				t.Fatalf("expected 1080x1920 letterboxed portrait canvas for landscape reel, got %dx%d", stream.Width, stream.Height)
			}
		}
	}
	if !foundLandscape {
		t.Fatal("landscape output has no video stream")
	}

	t.Log("SUCCESS: 1080p resolution preservation and landscape letterbox handling verified!")
}

func measureBandMeanVolumeDB(t *testing.T, ffmpegPath string, mediaPath string, centerFreqHz int) float64 {
	t.Helper()
	cmd := exec.Command(
		ffmpegPath,
		"-i", mediaPath,
		"-af", fmt.Sprintf("bandpass=f=%d:width_type=h:w=40,volumedetect", centerFreqHz),
		"-f", "null", "-",
	)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("volumedetect failed for %s at %dHz: %v: %s", mediaPath, centerFreqHz, err, string(out))
	}
	re := regexp.MustCompile(`mean_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB`)
	matches := re.FindStringSubmatch(string(out))
	if len(matches) != 2 {
		t.Fatalf("could not parse mean_volume from ffmpeg output for %dHz: %s", centerFreqHz, string(out))
	}
	val, parseErr := strconv.ParseFloat(matches[1], 64)
	if parseErr != nil {
		t.Fatalf("invalid mean_volume %q: %v", matches[1], parseErr)
	}
	return val
}

func TestReelRenderer_E2E_AudioMixingMutedTrimOffsetAndOriginalOnly(t *testing.T) {
	ffmpegPath := "ffmpeg"
	if _, err := exec.LookPath(ffmpegPath); err != nil {
		t.Skip("ffmpeg not installed, skipping audio mixing E2E verification")
	}

	workDir := t.TempDir()
	renderer := NewReelRenderer(nil, nil, nil, ffmpegPath)

	// 1. Source video with clearly identifiable 440Hz original audio (4 seconds)
	rawVideo := filepath.Join(workDir, "raw_440hz.mp4")
	if out, err := exec.Command(
		ffmpegPath, "-y",
		"-f", "lavfi", "-i", "color=c=navy:s=720x1280:r=30:d=4",
		"-f", "lavfi", "-i", "sine=f=440:d=4",
		"-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
		rawVideo,
	).CombinedOutput(); err != nil {
		t.Fatalf("failed to generate raw video: %v: %s", err, string(out))
	}

	// 2. Catalog song (8 seconds): 0-4s = 220Hz (pre-trim), 4-8s = 880Hz (trimmed chorus)
	songPath := filepath.Join(workDir, "song_220_then_880.mp3")
	if out, err := exec.Command(
		ffmpegPath, "-y",
		"-f", "lavfi", "-i", "sine=f=220:d=4",
		"-f", "lavfi", "-i", "sine=f=880:d=4",
		"-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1[out]",
		"-map", "[out]", "-c:a", "libmp3lame",
		songPath,
	).CombinedOutput(); err != nil {
		t.Fatalf("failed to generate test song: %v: %s", err, string(out))
	}

	musicID := int64(58)
	music := &models.Music{ID: int(musicID), SongTitle: "Chorus Track"}
	musicVol := 0.8

	// Case A: Both original (440Hz) and selected song from 4000ms trim (880Hz) audible
	outMixed := filepath.Join(workDir, "out_mixed.mp4")
	manifestMixed := &models.ReelEditManifest{
		Clips: []models.ReelEditClip{{StartMS: 0, EndMS: 4000, Speed: 1.0, Volume: 1.0}},
		AudioTrack: &models.ReelEditAudioTrack{
			MusicID:  &musicID,
			StartMS:  0,
			EndMS:    4000,
			OffsetMS: 4000,
			Volume:   &musicVol,
		},
	}
	if err := renderer.renderFFmpegWithManifest(
		context.Background(),
		models.Reel{
			ID:                  1,
			DurationMS:          4000,
			MusicID:             &musicID,
			MusicVolume:         0.8,
			OriginalAudioVolume: 1.0,
			OriginalAudioMuted:  false,
		},
		manifestMixed,
		[]string{rawVideo},
		outMixed,
		true,
		music,
		songPath,
		workDir,
	); err != nil {
		t.Fatalf("mixed render failed: %v", err)
	}

	mixed440 := measureBandMeanVolumeDB(t, ffmpegPath, outMixed, 440)
	mixed880 := measureBandMeanVolumeDB(t, ffmpegPath, outMixed, 880)
	mixed220 := measureBandMeanVolumeDB(t, ffmpegPath, outMixed, 220)
	if mixed440 < -28.0 || mixed880 < -28.0 {
		t.Fatalf("expected both original (440Hz=%.2fdB) and trimmed song (880Hz=%.2fdB) audible", mixed440, mixed880)
	}
	if mixed220 > -35.0 {
		t.Fatalf("expected pre-trim song portion (220Hz=%.2fdB) to be excluded at offset 4000ms", mixed220)
	}

	// Case B: Original audio muted -> only trimmed song (880Hz) audible
	outMuted := filepath.Join(workDir, "out_muted.mp4")
	if err := renderer.renderFFmpegWithManifest(
		context.Background(),
		models.Reel{
			ID:                  2,
			DurationMS:          4000,
			MusicID:             &musicID,
			MusicVolume:         0.8,
			OriginalAudioVolume: 1.0,
			OriginalAudioMuted:  true,
		},
		manifestMixed,
		[]string{rawVideo},
		outMuted,
		true,
		music,
		songPath,
		workDir,
	); err != nil {
		t.Fatalf("muted original render failed: %v", err)
	}

	muted440 := measureBandMeanVolumeDB(t, ffmpegPath, outMuted, 440)
	muted880 := measureBandMeanVolumeDB(t, ffmpegPath, outMuted, 880)
	if muted440 > -45.0 {
		t.Fatalf("expected muted original audio (440Hz=%.2fdB) to be silent", muted440)
	}
	if muted880 < -28.0 {
		t.Fatalf("expected selected song (880Hz=%.2fdB) audible when original muted", muted880)
	}

	// Case C: No added song -> original audio preserved
	outOriginalOnly := filepath.Join(workDir, "out_original_only.mp4")
	manifestNoMusic := &models.ReelEditManifest{
		Clips: []models.ReelEditClip{{StartMS: 0, EndMS: 4000, Speed: 1.0, Volume: 1.0}},
	}
	if err := renderer.renderFFmpegWithManifest(
		context.Background(),
		models.Reel{
			ID:                  3,
			DurationMS:          4000,
			OriginalAudioVolume: 1.0,
			OriginalAudioMuted:  false,
		},
		manifestNoMusic,
		[]string{rawVideo},
		outOriginalOnly,
		true,
		nil,
		"",
		workDir,
	); err != nil {
		t.Fatalf("no-music render failed: %v", err)
	}

	origOnly440 := measureBandMeanVolumeDB(t, ffmpegPath, outOriginalOnly, 440)
	origOnly880 := measureBandMeanVolumeDB(t, ffmpegPath, outOriginalOnly, 880)
	if origOnly440 < -28.0 {
		t.Fatalf("expected original audio (440Hz=%.2fdB) preserved when no song selected", origOnly440)
	}
	if origOnly880 > -45.0 {
		t.Fatalf("expected no song frequency (880Hz=%.2fdB) when no song selected", origOnly880)
	}
}
