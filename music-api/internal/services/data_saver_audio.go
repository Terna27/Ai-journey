package services

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"music-api/internal/repository"
)

const (
	DefaultDataSaverBitrateKbps   = 64
	DefaultDataSaverMinSaveRatio  = 0.15
	DefaultDataSaverMinSaveBytes  = 16 * 1024
	DefaultDataSaverFolder        = "music/data-saver"
	dataSaverAsyncTimeout         = 3 * time.Minute
	dataSaverMaxConcurrentWorkers = 2
)

// DataSaverTrackStore defines persistence needed by DataSaverAudioService.
type DataSaverTrackStore interface {
	GetTrack(ctx context.Context, trackID int) (repository.DataSaverTrackState, error)
	ListCandidateTracks(ctx context.Context, trackID int, limit int, force bool) ([]repository.DataSaverTrackState, error)
	SaveVariant(ctx context.Context, update repository.DataSaverVariantUpdate) (applied bool, supersededPublicID string, err error)
}

// DataSaverTranscodeFunc converts an input audio file to an M4A AAC-LC file at outputPath.
type DataSaverTranscodeFunc func(ctx context.Context, inputPath string, outputPath string) error

// DataSaverOptions configures Data Saver variant generation.
type DataSaverOptions struct {
	FFmpegPath      string
	FFprobePath     string
	MinSavingsRatio float64
	MinSavingsBytes int64
	DryRun          bool
	Force           bool
	Transcoder      DataSaverTranscodeFunc
	HTTPClient      *http.Client
}

// DataSaverTrackResult captures the outcome for a single processed track.
type DataSaverTrackResult struct {
	TrackID             int
	SongTitle           string
	Action              string // "generated", "skipped", "unchanged", "stale_discarded", "failed"
	Reason              string
	OriginalBytes       int64
	DataSaverBytes      int64
	SavedBytes          int64
	SavingsPercent      float64
	DataSaverAudioURL   string
	DataSaverPublicID   string
	Err                 error
}

// DataSaverAudioService creates, validates, stores, and cleans up Data Saver audio variants
// outside playback requests.
type DataSaverAudioService struct {
	store           DataSaverTrackStore
	storage         MediaStorage
	ffmpegPath      string
	ffprobePath     string
	minSavingsRatio float64
	minSavingsBytes int64
	dryRun          bool
	force           bool
	transcoder      DataSaverTranscodeFunc
	httpClient      *http.Client
	sem             chan struct{}
	wg              sync.WaitGroup
}

func NewDataSaverAudioService(
	store DataSaverTrackStore,
	storage MediaStorage,
	opts DataSaverOptions,
) *DataSaverAudioService {
	ffmpegPath := strings.TrimSpace(opts.FFmpegPath)
	if ffmpegPath == "" {
		ffmpegPath = "ffmpeg"
	}
	ffprobePath := strings.TrimSpace(opts.FFprobePath)
	if ffprobePath == "" {
		ffprobePath = "ffprobe"
	}
	minRatio := opts.MinSavingsRatio
	if minRatio <= 0 || minRatio >= 1 {
		minRatio = DefaultDataSaverMinSaveRatio
	}
	minBytes := opts.MinSavingsBytes
	if minBytes <= 0 {
		minBytes = DefaultDataSaverMinSaveBytes
	}
	httpClient := opts.HTTPClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 2 * time.Minute}
	}

	svc := &DataSaverAudioService{
		store:           store,
		storage:         storage,
		ffmpegPath:      ffmpegPath,
		ffprobePath:     ffprobePath,
		minSavingsRatio: minRatio,
		minSavingsBytes: minBytes,
		dryRun:          opts.DryRun,
		force:           opts.Force,
		httpClient:      httpClient,
		sem:             make(chan struct{}, dataSaverMaxConcurrentWorkers),
	}
	if opts.Transcoder != nil {
		svc.transcoder = opts.Transcoder
	} else {
		svc.transcoder = svc.defaultFFmpegTranscode
	}
	return svc
}

// ShouldAdoptDataSaverVariant reports whether the encoded variant provides enough savings to store and serve.
func ShouldAdoptDataSaverVariant(
	originalBytes int64,
	variantBytes int64,
	minSavingsRatio float64,
	minSavingsBytes int64,
) (bool, string) {
	if originalBytes <= 0 || variantBytes <= 0 {
		return false, "empty_audio"
	}
	saved := originalBytes - variantBytes
	if saved <= 0 {
		return false, "variant_not_smaller"
	}
	if saved < minSavingsBytes {
		return false, fmt.Sprintf("saved_%d_bytes_below_%d_min", saved, minSavingsBytes)
	}
	ratio := float64(saved) / float64(originalBytes)
	if ratio < minSavingsRatio {
		return false, fmt.Sprintf("saved_%.1f%%_below_%.1f%%_min", ratio*100, minSavingsRatio*100)
	}
	return true, "ok"
}

// ScheduleTrack runs Data Saver generation asynchronously after an upload or audio update
// when ffmpeg is available in the environment.
func (s *DataSaverAudioService) ScheduleTrack(trackID int) {
	if s == nil || s.store == nil || s.storage == nil || trackID <= 0 {
		return
	}
	if _, err := exec.LookPath(s.ffmpegPath); err != nil {
		return
	}
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		defer func() {
			if r := recover(); r != nil {
				log.Printf("data saver async worker panic for track %d: %v", trackID, r)
			}
		}()

		s.sem <- struct{}{}
		defer func() { <-s.sem }()

		ctx, cancel := context.WithTimeout(context.Background(), dataSaverAsyncTimeout)
		defer cancel()

		res := s.ProcessTrackID(ctx, trackID, false)
		if res.Err != nil {
			log.Printf("data saver background generation failed for track %d: %v", trackID, res.Err)
		}
	}()
}

// Wait drains any background Data Saver jobs started via ScheduleTrack.
func (s *DataSaverAudioService) Wait() {
	if s == nil {
		return
	}
	s.wg.Wait()
}

// ProcessTrackID loads one track and generates or skips its Data Saver variant idempotently.
func (s *DataSaverAudioService) ProcessTrackID(ctx context.Context, trackID int, force bool) DataSaverTrackResult {
	track, err := s.store.GetTrack(ctx, trackID)
	if err != nil {
		return DataSaverTrackResult{
			TrackID: trackID,
			Action:  "failed",
			Err:     err,
		}
	}
	return s.ProcessTrack(ctx, track, force)
}

// ProcessTrack downloads a single track's original audio, transcodes to 64 kbps AAC-LC M4A,
// checks actual byte savings, uploads if worthwhile, and commits with optimistic source checks.
func (s *DataSaverAudioService) ProcessTrack(
	ctx context.Context,
	track repository.DataSaverTrackState,
	force bool,
) DataSaverTrackResult {
	res := DataSaverTrackResult{
		TrackID:   track.ID,
		SongTitle: track.SongTitle,
	}

	if strings.TrimSpace(track.AudioURL) == "" {
		res.Action = "unchanged"
		res.Reason = "missing_audio_url"
		return res
	}
	if !track.NeedsProcessing(force || s.force) {
		res.Action = "unchanged"
		res.Reason = "already_" + track.DataSaverStatus
		return res
	}

	tmpDir, err := os.MkdirTemp("", fmt.Sprintf("salemx-ds-%d-*", track.ID))
	if err != nil {
		res.Action = "failed"
		res.Err = err
		return res
	}
	defer os.RemoveAll(tmpDir)

	srcExt := sanitizeAudioExt(track.AudioURL, track.AudioPublicID)
	srcPath := filepath.Join(tmpDir, "source"+srcExt)
	origBytes, err := s.downloadSourceAudio(ctx, track, srcPath)
	if err != nil {
		res.Action = "failed"
		res.Err = err
		return res
	}
	res.OriginalBytes = origBytes

	dstPath := filepath.Join(tmpDir, "data-saver.m4a")
	if err := s.transcoder(ctx, srcPath, dstPath); err != nil {
		res.Action = "failed"
		res.Err = fmt.Errorf("transcode track %d: %w", track.ID, err)
		return res
	}

	stat, err := os.Stat(dstPath)
	if err != nil {
		res.Action = "failed"
		res.Err = err
		return res
	}
	variantBytes := stat.Size()
	res.DataSaverBytes = variantBytes
	res.SavedBytes = origBytes - variantBytes
	if origBytes > 0 {
		res.SavingsPercent = float64(res.SavedBytes) / float64(origBytes) * 100
	}

	adopt, reason := ShouldAdoptDataSaverVariant(origBytes, variantBytes, s.minSavingsRatio, s.minSavingsBytes)
	res.Reason = reason
	if !adopt {
		res.Action = "skipped"
		if s.dryRun {
			return res
		}
		applied, supersededID, saveErr := s.store.SaveVariant(ctx, repository.DataSaverVariantUpdate{
			TrackID:                 track.ID,
			SourceAudioURL:          track.AudioURL,
			SourceAudioPublicID:     track.AudioPublicID,
			Status:                  "skipped",
			AudioSizeBytes:          origBytes,
			DataSaverAudioSizeBytes: variantBytes,
		})
		if saveErr != nil {
			res.Action = "failed"
			res.Err = saveErr
			return res
		}
		if !applied {
			res.Action = "stale_discarded"
			return res
		}
		s.deleteAssetQuietly(ctx, supersededID)
		return res
	}

	if s.dryRun {
		res.Action = "generated"
		return res
	}

	variantFile, err := os.Open(dstPath)
	if err != nil {
		res.Action = "failed"
		res.Err = err
		return res
	}
	defer variantFile.Close()

	uploadName := buildDataSaverFilename(track.SongTitle, track.ID)
	uploadResult, err := s.storage.UploadObject(ctx, MediaUploadInput{
		File:         variantFile,
		Filename:     uploadName,
		Folder:       DefaultDataSaverFolder,
		ExpectedType: "audio",
		ContentType:  "audio/mp4",
		SizeBytes:    variantBytes,
	})
	if err != nil {
		res.Action = "failed"
		res.Err = fmt.Errorf("upload data saver audio: %w", err)
		return res
	}

	applied, supersededID, err := s.store.SaveVariant(ctx, repository.DataSaverVariantUpdate{
		TrackID:                 track.ID,
		SourceAudioURL:          track.AudioURL,
		SourceAudioPublicID:     track.AudioPublicID,
		DataSaverAudioURL:       uploadResult.URL,
		DataSaverAudioPublicID:  uploadResult.PublicID,
		Status:                  "ready",
		AudioSizeBytes:          origBytes,
		DataSaverAudioSizeBytes: variantBytes,
	})
	if err != nil {
		s.deleteAssetQuietly(ctx, uploadResult.PublicID)
		res.Action = "failed"
		res.Err = err
		return res
	}
	if !applied {
		// Original audio changed while transcoding; delete orphan variant immediately.
		s.deleteAssetQuietly(ctx, uploadResult.PublicID)
		res.Action = "stale_discarded"
		return res
	}

	s.deleteAssetQuietly(ctx, supersededID)
	res.Action = "generated"
	res.DataSaverAudioURL = uploadResult.URL
	res.DataSaverPublicID = uploadResult.PublicID
	return res
}

func (s *DataSaverAudioService) defaultFFmpegTranscode(
	ctx context.Context,
	inputPath string,
	outputPath string,
) error {
	args := []string{
		"-y",
		"-v", "error",
		"-i", inputPath,
		"-vn",
		"-map", "0:a:0",
		"-c:a", "aac",
		"-profile:a", "aac_low",
		"-b:a", fmt.Sprintf("%dk", DefaultDataSaverBitrateKbps),
		"-movflags", "+faststart",
		outputPath,
	}
	cmd := exec.CommandContext(ctx, s.ffmpegPath, args...)
	output, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s failed: %w: %s", s.ffmpegPath, err, strings.TrimSpace(string(output)))
	}

	// Sanity check output audio stream when ffprobe is present.
	if _, lookupErr := exec.LookPath(s.ffprobePath); lookupErr == nil {
		probeCmd := exec.CommandContext(
			ctx,
			s.ffprobePath,
			"-v", "error",
			"-select_streams", "a:0",
			"-show_entries", "stream=codec_name,channels",
			"-of", "csv=p=0",
			outputPath,
		)
		probeOut, probeErr := probeCmd.CombinedOutput()
		if probeErr != nil {
			return fmt.Errorf("ffprobe validation failed: %w: %s", probeErr, strings.TrimSpace(string(probeOut)))
		}
		if !strings.Contains(string(probeOut), "aac") {
			return fmt.Errorf("unexpected transcoded audio codec %q", strings.TrimSpace(string(probeOut)))
		}
	}

	return nil
}

func (s *DataSaverAudioService) downloadSourceAudio(
	ctx context.Context,
	track repository.DataSaverTrackState,
	destPath string,
) (int64, error) {
	f, err := os.Create(destPath)
	if err != nil {
		return 0, err
	}

	downloadErr := errors.New("no audio source available")
	if s.storage != nil && strings.TrimSpace(track.AudioPublicID) != "" {
		downloadErr = s.storage.DownloadObject(ctx, track.AudioPublicID, f)
	}

	if downloadErr == nil {
		if closeErr := f.Close(); closeErr != nil {
			return 0, closeErr
		}
		st, statErr := os.Stat(destPath)
		if statErr != nil {
			return 0, statErr
		}
		if st.Size() > 0 {
			return st.Size(), nil
		}
		downloadErr = errors.New("downloaded empty audio file from storage")
	} else {
		_ = f.Close()
	}

	// Fallback to HTTP download from validated SalemX public media URL if object key prefix differed.
	if err := ValidateAuthorizedMediaDownloadURL(track.AudioURL); err != nil {
		return 0, fmt.Errorf("download track %d failed (%v) and url fallback rejected (%w)", track.ID, downloadErr, err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, track.AudioURL, nil)
	if err != nil {
		return 0, err
	}
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("download %q returned HTTP %d", track.AudioURL, resp.StatusCode)
	}

	outFile, err := os.Create(destPath)
	if err != nil {
		return 0, err
	}
	written, copyErr := io.Copy(outFile, resp.Body)
	closeErr := outFile.Close()
	if copyErr != nil {
		return 0, copyErr
	}
	if closeErr != nil {
		return 0, closeErr
	}
	if written <= 0 {
		return 0, errors.New("downloaded empty source audio over HTTP")
	}
	return written, nil
}

// ValidateAuthorizedMediaDownloadURL ensures fallback HTTP source downloads only hit
// trusted SalemX media hosts over HTTPS/HTTP (never arbitrary internal endpoints).
func ValidateAuthorizedMediaDownloadURL(raw string) error {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return err
	}
	if parsed.Scheme != "https" && parsed.Scheme != "http" {
		return fmt.Errorf("unsupported scheme %q", parsed.Scheme)
	}
	host := strings.ToLower(parsed.Hostname())
	if host == "" {
		return errors.New("missing hostname")
	}
	if strings.HasSuffix(host, ".salemx.com.ng") || host == "salemx.com.ng" || strings.HasSuffix(host, ".r2.dev") {
		return nil
	}
	if configured := strings.TrimSpace(os.Getenv("R2_PUBLIC_URL")); configured != "" {
		if cfgURL, err := url.Parse(configured); err == nil && strings.EqualFold(cfgURL.Hostname(), host) {
			return nil
		}
	}
	return fmt.Errorf("untrusted media download host %q", host)
}

func (s *DataSaverAudioService) deleteAssetQuietly(ctx context.Context, publicID string) {
	if s.storage == nil || strings.TrimSpace(publicID) == "" {
		return
	}
	if err := s.storage.DeleteAsset(ctx, publicID, "video"); err != nil {
		log.Printf("failed to clean up superseded data saver asset %q: %v", publicID, err)
	}
}

func buildDataSaverFilename(title string, trackID int) string {
	cleaned := strings.Map(func(r rune) rune {
		switch {
		case r >= 'a' && r <= 'z', r >= 'A' && r <= 'Z', r >= '0' && r <= '9':
			return r
		case r == ' ' || r == '-' || r == '_':
			return '-'
		default:
			return -1
		}
	}, strings.TrimSpace(title))
	cleaned = strings.Trim(cleaned, "-")
	if cleaned == "" {
		cleaned = fmt.Sprintf("track-%d", trackID)
	}
	return fmt.Sprintf("%s-64k.m4a", cleaned)
}

func sanitizeAudioExt(audioURL, publicID string) string {
	for _, candidate := range []string{publicID, audioURL} {
		clean := candidate
		if u, err := url.Parse(candidate); err == nil && u.Path != "" {
			clean = u.Path
		}
		ext := strings.ToLower(filepath.Ext(clean))
		if ext != "" && len(ext) <= 8 {
			return ext
		}
	}
	return ".audio"
}
