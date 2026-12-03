package services

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"music-api/internal/repository"
)

type fakeDataSaverStore struct {
	mu          sync.Mutex
	track       repository.DataSaverTrackState
	saved       []repository.DataSaverVariantUpdate
	superseded  string
	applyResult bool
}

func (f *fakeDataSaverStore) GetTrack(ctx context.Context, trackID int) (repository.DataSaverTrackState, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.track, nil
}

func (f *fakeDataSaverStore) ListCandidateTracks(ctx context.Context, trackID int, limit int, force bool) ([]repository.DataSaverTrackState, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return []repository.DataSaverTrackState{f.track}, nil
}

func (f *fakeDataSaverStore) SaveVariant(ctx context.Context, update repository.DataSaverVariantUpdate) (bool, string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.saved = append(f.saved, update)
	if !f.applyResult {
		return false, "", nil
	}
	old := f.track.DataSaverAudioPublicID
	f.track.DataSaverAudioURL = update.DataSaverAudioURL
	f.track.DataSaverAudioPublicID = update.DataSaverAudioPublicID
	f.track.DataSaverSourceAudioURL = update.SourceAudioURL
	f.track.DataSaverSourcePublicID = update.SourceAudioPublicID
	f.track.DataSaverStatus = update.Status
	if old != "" && old != update.DataSaverAudioPublicID {
		return true, old, nil
	}
	return true, f.superseded, nil
}

type fakeDataSaverStorage struct {
	mu          sync.Mutex
	objects     map[string][]byte
	deletedKeys []string
	uploadCount int
}

func newFakeDataSaverStorage() *fakeDataSaverStorage {
	return &fakeDataSaverStorage{
		objects: make(map[string][]byte),
	}
}

func (s *fakeDataSaverStorage) UploadImage(ctx context.Context, file io.Reader, filename string, folder string) (MediaUploadResult, error) {
	return MediaUploadResult{}, nil
}

func (s *fakeDataSaverStorage) UploadAudio(ctx context.Context, file io.Reader, filename string, folder string) (MediaUploadResult, error) {
	return s.UploadObject(ctx, MediaUploadInput{File: file, Filename: filename, Folder: folder, ExpectedType: "audio"})
}

func (s *fakeDataSaverStorage) UploadVideo(ctx context.Context, file io.Reader, filename string, folder string) (MediaUploadResult, error) {
	return MediaUploadResult{}, nil
}

func (s *fakeDataSaverStorage) UploadObject(ctx context.Context, input MediaUploadInput) (MediaUploadResult, error) {
	data, err := io.ReadAll(input.File)
	if err != nil {
		return MediaUploadResult{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.uploadCount++
	key := "music/data-saver/variant-" + string(rune('0'+s.uploadCount)) + ".m4a"
	s.objects[key] = data
	return MediaUploadResult{
		URL:       "https://media.salemx.com.ng/SalemX%20Public/" + key,
		PublicID:  key,
		Key:       key,
		SizeBytes: int64(len(data)),
	}, nil
}

func (s *fakeDataSaverStorage) UploadObjectAtKey(ctx context.Context, input MediaUploadInput, objectKey string) (MediaUploadResult, error) {
	return s.UploadObject(ctx, input)
}

func (s *fakeDataSaverStorage) DownloadObject(ctx context.Context, objectKey string, destination io.Writer) error {
	s.mu.Lock()
	data, ok := s.objects[objectKey]
	s.mu.Unlock()
	if !ok {
		return ErrStorageUnavailable
	}
	_, err := destination.Write(data)
	return err
}

func (s *fakeDataSaverStorage) DeleteAsset(ctx context.Context, publicID string, resourceType string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.deletedKeys = append(s.deletedKeys, publicID)
	delete(s.objects, publicID)
	return nil
}

func (s *fakeDataSaverStorage) PublicURL(objectKey string) string {
	return "https://media.salemx.com.ng/SalemX%20Public/" + strings.TrimLeft(objectKey, "/")
}

func (s *fakeDataSaverStorage) ObjectExists(ctx context.Context, objectKey string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, ok := s.objects[objectKey]
	return ok, nil
}

func (s *fakeDataSaverStorage) BucketName() string {
	return "salemx-public"
}

func TestShouldAdoptDataSaverVariant(t *testing.T) {
	cases := []struct {
		name     string
		orig     int64
		variant  int64
		wantSave bool
	}{
		{"meaningful_saving", 3_000_000, 1_500_000, true},
		{"not_smaller", 1_000_000, 1_050_000, false},
		{"equal_size", 1_000_000, 1_000_000, false},
		{"below_min_ratio", 1_000_000, 920_000, false},
		{"below_min_bytes", 50_000, 35_000, false},
		{"empty_variant", 500_000, 0, false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, _ := ShouldAdoptDataSaverVariant(tc.orig, tc.variant, DefaultDataSaverMinSaveRatio, DefaultDataSaverMinSaveBytes)
			if got != tc.wantSave {
				t.Fatalf("orig=%d variant=%d got=%v want=%v", tc.orig, tc.variant, got, tc.wantSave)
			}
		})
	}
}

func TestProcessTrackSkipsWhenNotSmallerAndIsIdempotent(t *testing.T) {
	storage := newFakeDataSaverStorage()
	storage.objects["music/audio/orig.mp3"] = bytes.Repeat([]byte{0x41}, 120_000)

	store := &fakeDataSaverStore{
		applyResult: true,
		track: repository.DataSaverTrackState{
			ID:            10,
			SongTitle:     "Low Bitrate",
			AudioURL:      "https://media.salemx.com.ng/SalemX%20Public/music/audio/orig.mp3",
			AudioPublicID: "music/audio/orig.mp3",
		},
	}

	svc := NewDataSaverAudioService(store, storage, DataSaverOptions{
		Transcoder: func(ctx context.Context, inputPath string, outputPath string) error {
			// Produce output slightly smaller than threshold (<15% saved).
			return os.WriteFile(outputPath, bytes.Repeat([]byte{0x42}, 115_000), 0o600)
		},
	})

	res := svc.ProcessTrack(context.Background(), store.track, false)
	if res.Action != "skipped" {
		t.Fatalf("expected skipped action, got %q (err=%v)", res.Action, res.Err)
	}
	if storage.uploadCount != 0 {
		t.Fatalf("expected zero uploads when variant is skipped, got %d", storage.uploadCount)
	}

	// Second run on unchanged source should be a fast no-op.
	res2 := svc.ProcessTrack(context.Background(), store.track, false)
	if res2.Action != "unchanged" {
		t.Fatalf("expected unchanged on second run, got %q", res2.Action)
	}
}

func TestProcessTrackStaleReplacementDiscardsUploadedVariant(t *testing.T) {
	storage := newFakeDataSaverStorage()
	storage.objects["music/audio/v1.mp3"] = bytes.Repeat([]byte{0x41}, 500_000)

	store := &fakeDataSaverStore{
		applyResult: false, // simulate original audio replaced mid-transcode
		track: repository.DataSaverTrackState{
			ID:            22,
			SongTitle:     "Replaced Song",
			AudioURL:      "https://media.salemx.com.ng/SalemX%20Public/music/audio/v1.mp3",
			AudioPublicID: "music/audio/v1.mp3",
		},
	}

	svc := NewDataSaverAudioService(store, storage, DataSaverOptions{
		Transcoder: func(ctx context.Context, inputPath string, outputPath string) error {
			return os.WriteFile(outputPath, bytes.Repeat([]byte{0x43}, 150_000), 0o600)
		},
	})

	res := svc.ProcessTrack(context.Background(), store.track, false)
	if res.Action != "stale_discarded" {
		t.Fatalf("expected stale_discarded, got %q (err=%v)", res.Action, res.Err)
	}
	if len(storage.deletedKeys) != 1 || storage.deletedKeys[0] != "music/data-saver/variant-1.m4a" {
		t.Fatalf("expected orphan variant to be deleted, deletedKeys=%v", storage.deletedKeys)
	}
}

func TestProcessTrackReplacesSupersededVariantAndCleansOldAsset(t *testing.T) {
	storage := newFakeDataSaverStorage()
	storage.objects["music/audio/v2.mp3"] = bytes.Repeat([]byte{0x44}, 600_000)

	store := &fakeDataSaverStore{
		applyResult: true,
		track: repository.DataSaverTrackState{
			ID:                      33,
			SongTitle:               "Updated Master",
			AudioURL:                "https://media.salemx.com.ng/SalemX%20Public/music/audio/v2.mp3",
			AudioPublicID:           "music/audio/v2.mp3",
			DataSaverAudioURL:       "https://media.salemx.com.ng/SalemX%20Public/music/data-saver/old.m4a",
			DataSaverAudioPublicID:  "music/data-saver/old.m4a",
			DataSaverSourceAudioURL: "https://media.salemx.com.ng/SalemX%20Public/music/audio/v1.mp3",
			DataSaverSourcePublicID: "music/audio/v1.mp3",
			DataSaverStatus:         "ready",
		},
	}

	svc := NewDataSaverAudioService(store, storage, DataSaverOptions{
		Transcoder: func(ctx context.Context, inputPath string, outputPath string) error {
			return os.WriteFile(outputPath, bytes.Repeat([]byte{0x45}, 180_000), 0o600)
		},
	})

	res := svc.ProcessTrack(context.Background(), store.track, false)
	if res.Action != "generated" {
		t.Fatalf("expected generated, got %q (err=%v)", res.Action, res.Err)
	}
	if len(storage.deletedKeys) != 1 || storage.deletedKeys[0] != "music/data-saver/old.m4a" {
		t.Fatalf("expected old variant to be deleted, got %v", storage.deletedKeys)
	}
}

func TestDefaultFFmpegTranscodeRealAudio(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg not installed")
	}

	tmpDir := t.TempDir()
	srcPath := filepath.Join(tmpDir, "input.mp3")
	dstPath := filepath.Join(tmpDir, "output.m4a")

	genCmd := exec.Command(
		"ffmpeg", "-y", "-v", "error",
		"-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=8",
		"-c:a", "libmp3lame", "-b:a", "192k",
		srcPath,
	)
	if out, err := genCmd.CombinedOutput(); err != nil {
		t.Fatalf("generate test mp3: %v (%s)", err, string(out))
	}

	svc := NewDataSaverAudioService(nil, nil, DataSaverOptions{})
	if err := svc.defaultFFmpegTranscode(context.Background(), srcPath, dstPath); err != nil {
		t.Fatalf("defaultFFmpegTranscode failed: %v", err)
	}

	srcInfo, _ := os.Stat(srcPath)
	dstInfo, err := os.Stat(dstPath)
	if err != nil {
		t.Fatalf("stat transcoded output: %v", err)
	}
	if dstInfo.Size() >= srcInfo.Size() {
		t.Fatalf("expected 64k M4A (%d) to be smaller than 192k MP3 (%d)", dstInfo.Size(), srcInfo.Size())
	}

	data, err := os.ReadFile(dstPath)
	if err != nil {
		t.Fatalf("read transcoded output: %v", err)
	}
	if !bytes.Contains(data[:min(len(data), 4096)], []byte("moov")) {
		t.Fatalf("expected faststart moov atom near beginning of M4A")
	}
}

func TestValidateAuthorizedMediaDownloadURL(t *testing.T) {
	if err := ValidateAuthorizedMediaDownloadURL("https://media.salemx.com.ng/SalemX%20Public/music/audio/song.mp3"); err != nil {
		t.Fatalf("expected authorized host to pass: %v", err)
	}
	if err := ValidateAuthorizedMediaDownloadURL("http://169.254.169.254/latest/meta-data"); err == nil {
		t.Fatal("expected metadata IP to be rejected")
	}

	// Ensure HTTP fallback honors allowed domain when downloading via R2 public URL.
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("audio"))
	}))
	defer srv.Close()
	orig := os.Getenv("R2_PUBLIC_URL")
	defer os.Setenv("R2_PUBLIC_URL", orig)
	_ = os.Setenv("R2_PUBLIC_URL", srv.URL)
	if err := ValidateAuthorizedMediaDownloadURL(strings.TrimSuffix(srv.URL, "/") + "/song.mp3"); err != nil {
		t.Fatalf("expected configured R2_PUBLIC_URL host to pass: %v", err)
	}
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
