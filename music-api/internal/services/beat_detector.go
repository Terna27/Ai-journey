package services

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// BeatDetectResult represents the analyzed beat information.
type BeatDetectResult struct {
	BPM          float64   `json:"bpm"`
	Beats        []float64 `json:"beats"`
	Confidence   float64   `json:"confidence"`
	Status       string    `json:"status"`
	ErrorMessage string    `json:"error_message,omitempty"`
}

// BeatDetectorService analyzes audio streams for musical beats and tempo.
type BeatDetectorService struct {
	ffmpegPath string
	storage    MediaStorage
	semaphore  chan struct{}
	httpClient *http.Client
}

func NewBeatDetectorService(ffmpegPath string, storage MediaStorage) *BeatDetectorService {
	ffmpegPath = strings.TrimSpace(ffmpegPath)
	if ffmpegPath == "" {
		ffmpegPath = "ffmpeg"
	}

	transport := &http.Transport{
		DialContext:         SafeDialContext,
		TLSHandshakeTimeout: 10 * time.Second,
		DisableKeepAlives:   true,
	}

	client := &http.Client{
		Transport: transport,
		Timeout:   25 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			// Strictly disallow redirects to prevent redirect-based SSRF
			return errors.New("redirects are not permitted for media downloads")
		},
	}

	// Cap concurrent FFmpeg beat detection workers at 4 to protect system resources
	return &BeatDetectorService{
		ffmpegPath: ffmpegPath,
		storage:    storage,
		semaphore:  make(chan struct{}, 4),
		httpClient: client,
	}
}

// IsPrivateOrLocalIP returns true if the IP address belongs to loopback, link-local,
// private, carrier-grade NAT, multicast, or reserved ranges (both IPv4 and IPv6).
func IsPrivateOrLocalIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	// Normalize IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 -> 127.0.0.1)
	if ip4 := ip.To4(); ip4 != nil {
		ip = ip4
	}

	if ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() ||
		ip.IsInterfaceLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return true
	}

	if ip.IsPrivate() {
		return true
	}

	// Additional IPv4 special ranges:
	// 0.0.0.0/8 (Current network)
	// 100.64.0.0/10 (Shared Address Space / CGN)
	// 192.0.0.0/24 (IETF Protocol Assignments)
	// 192.0.2.0/24 (TEST-NET-1)
	// 198.18.0.0/15 (Benchmarking)
	// 198.51.100.0/24 (TEST-NET-2)
	// 203.0.113.0/24 (TEST-NET-3)
	// 240.0.0.0/4 (Reserved / Future Use)
	// 255.255.255.255 (Broadcast)
	if ip4 := ip.To4(); ip4 != nil {
		if ip4[0] == 0 || ip4[0] == 127 || ip4[0] >= 240 {
			return true
		}
		if ip4[0] == 100 && (ip4[1]&0xc0) == 64 {
			return true
		}
		if ip4[0] == 192 && ip4[1] == 0 && (ip4[2] == 0 || ip4[2] == 2) {
			return true
		}
		if ip4[0] == 198 && (ip4[1] == 18 || ip4[1] == 19 || ip4[1] == 51) {
			return true
		}
		if ip4[0] == 203 && ip4[1] == 0 && ip4[2] == 113 {
			return true
		}
	}

	return false
}

// SafeDialContext resolves DNS and inspects all resolved IP addresses, dialing only
// if every IP is verified to be public, and enforces a socket-level connection filter.
func SafeDialContext(ctx context.Context, network, addr string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, err
	}

	ips, err := net.DefaultResolver.LookupIP(ctx, "ip", host)
	if err != nil {
		return nil, fmt.Errorf("DNS lookup failed: %w", err)
	}
	if len(ips) == 0 {
		return nil, errors.New("no IP addresses found for host")
	}

	for _, ip := range ips {
		if IsPrivateOrLocalIP(ip) {
			return nil, fmt.Errorf("host %s resolves to forbidden IP %s", host, ip.String())
		}
	}

	dialer := &net.Dialer{
		Timeout:   10 * time.Second,
		KeepAlive: 30 * time.Second,
		Control: func(network, address string, c syscall.RawConn) error {
			addrIP, _, splitErr := net.SplitHostPort(address)
			if splitErr == nil {
				ip := net.ParseIP(addrIP)
				if IsPrivateOrLocalIP(ip) {
					return fmt.Errorf("connection to forbidden IP %s blocked at socket level", addrIP)
				}
			}
			return nil
		},
	}

	targetAddr := net.JoinHostPort(ips[0].String(), port)
	return dialer.DialContext(ctx, network, targetAddr)
}

// ValidateAudioURL enforces strict HTTPS and host validation against SSRF.
func ValidateAudioURL(rawURL string) error {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return errors.New("audio URL is required")
	}

	// Allow safe test fixtures if explicitly a local temp test file
	if strings.HasPrefix(trimmed, "/tmp/") || strings.HasPrefix(trimmed, "file:///tmp/") {
		return nil
	}

	parsed, err := url.Parse(trimmed)
	if err != nil {
		return fmt.Errorf("invalid audio URL format: %w", err)
	}

	if parsed.Scheme != "https" {
		return errors.New("insecure audio URL scheme: only https is permitted")
	}

	hostname := strings.ToLower(parsed.Hostname())
	if hostname == "" {
		return errors.New("missing hostname in audio URL")
	}

	// Forbid raw IP addresses in the URL to prevent obfuscated IP representations
	if ip := net.ParseIP(hostname); ip != nil {
		return errors.New("direct IP access is forbidden")
	}

	// Strict domain check: NO insecure suffix matching like strings.HasSuffix(h, "r2.dev")
	isAllowedHost := false
	allowedDomains := []string{
		"r2.cloudflarestorage.com",
		"r2.dev",
		"salemx.onrender.com",
		"res.cloudinary.com",
		"salemx.com",
	}

	for _, d := range allowedDomains {
		if hostname == d || strings.HasSuffix(hostname, "."+d) {
			isAllowedHost = true
			break
		}
	}

	if !isAllowedHost {
		return fmt.Errorf("untrusted media host %q: audio must be hosted on SalemX authorized storage", hostname)
	}

	return nil
}

// DownloadAudioToTempFile securely fetches audio into a temporary file with strict limits.
func (s *BeatDetectorService) DownloadAudioToTempFile(ctx context.Context, audioURL string) (string, error) {
	if err := ValidateAudioURL(audioURL); err != nil {
		return "", err
	}

	// If it's already a safe local temp file (test fixture), return directly
	if strings.HasPrefix(audioURL, "/tmp/") {
		return audioURL, nil
	}
	if strings.HasPrefix(audioURL, "file:///tmp/") {
		return strings.TrimPrefix(audioURL, "file://"), nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, audioURL, nil)
	if err != nil {
		return "", fmt.Errorf("failed to create download request: %w", err)
	}
	req.Header.Set("User-Agent", "SalemX-BeatSync/1.0")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("media download failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("media server returned status %d", resp.StatusCode)
	}

	tmpFile, err := os.CreateTemp("", "salemx_beat_*.audio")
	if err != nil {
		return "", fmt.Errorf("failed to create temp file: %w", err)
	}
	defer tmpFile.Close()

	// Enforce 50 MB maximum audio size limit to prevent memory/disk exhaustion
	const maxAudioBytes = int64(50 << 20)
	limitedReader := io.LimitReader(resp.Body, maxAudioBytes+1)

	n, err := io.Copy(tmpFile, limitedReader)
	if err != nil {
		_ = os.Remove(tmpFile.Name())
		return "", fmt.Errorf("failed to save audio stream: %w", err)
	}
	if n > maxAudioBytes {
		_ = os.Remove(tmpFile.Name())
		return "", errors.New("audio file exceeds maximum size limit of 50 MB")
	}

	return tmpFile.Name(), nil
}

// DetectBeats analyzes an audio segment from startMS for durationMS.
func (s *BeatDetectorService) DetectBeats(
	ctx context.Context,
	audioSource string,
	startMS int64,
	durationMS int64,
) (*BeatDetectResult, error) {
	cleanSource := strings.TrimSpace(audioSource)
	if cleanSource == "" {
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0,
			Status:       "failed",
			ErrorMessage: "Audio source URL or path is required",
		}, nil
	}

	// Guard against resource exhaustion via duration capping
	if durationMS <= 0 {
		durationMS = 15000 // default 15s if unspecified
	}
	if durationMS > 180000 {
		durationMS = 180000 // cap at 3 minutes (max Reel length)
	}
	if startMS < 0 {
		startMS = 0
	}

	// 1. Download to validated local temp file (or use local test fixture)
	localPath, err := s.DownloadAudioToTempFile(ctx, cleanSource)
	if err != nil {
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0,
			Status:       "failed",
			ErrorMessage: err.Error(),
		}, nil
	}

	// Clean up temp file after analysis if it was created dynamically
	if !strings.HasPrefix(cleanSource, "/tmp/") && !strings.HasPrefix(cleanSource, "file:///tmp/") {
		defer func() {
			_ = os.Remove(localPath)
		}()
	}

	return s.DetectBeatsLocalFile(ctx, localPath, startMS, durationMS)
}

// DetectBeatsLocalFile runs FFmpeg strictly with -protocol_whitelist "file" on a local audio file.
func (s *BeatDetectorService) DetectBeatsLocalFile(
	ctx context.Context,
	localFilePath string,
	startMS int64,
	durationMS int64,
) (*BeatDetectResult, error) {
	// Acquire concurrency semaphore to throttle concurrent extractions
	select {
	case s.semaphore <- struct{}{}:
		defer func() { <-s.semaphore }()
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-time.After(5 * time.Second):
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0,
			Status:       "failed",
			ErrorMessage: "Beat analysis service is currently busy. Please retry shortly.",
		}, nil
	}

	startSec := float64(startMS) / 1000.0
	durationSec := float64(durationMS) / 1000.0

	// 22050 Hz 16-bit mono PCM stream
	// Note: protocol_whitelist "file" restricts FFmpeg strictly to local files only
	const sampleRate = 22050
	cleanLocalPath, err := filepath.Abs(localFilePath)
	if err != nil {
		cleanLocalPath = localFilePath
	}

	args := []string{
		"-hide_banner",
		"-loglevel", "error",
		"-protocol_whitelist", "file",
		"-ss", strconv.FormatFloat(startSec, 'f', 3, 64),
		"-t", strconv.FormatFloat(durationSec, 'f', 3, 64),
		"-i", cleanLocalPath,
		"-f", "s16le",
		"-ac", "1",
		"-ar", strconv.Itoa(sampleRate),
		"-",
	}

	timeoutCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()

	cmd := exec.CommandContext(timeoutCtx, s.ffmpegPath, args...)
	var stdoutBuf, stderrBuf bytes.Buffer
	cmd.Stdout = &stdoutBuf
	cmd.Stderr = &stderrBuf

	if err := cmd.Run(); err != nil {
		log.Printf("beat detector: ffmpeg extraction failed for file %s: %v (err: %s)", cleanLocalPath, err, stderrBuf.String())
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0,
			Status:       "failed",
			ErrorMessage: "Unable to decode audio stream from source",
		}, nil
	}

	pcmData := stdoutBuf.Bytes()
	if len(pcmData) < 2 {
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0,
			Status:       "low_energy",
			ErrorMessage: "No audio stream data decoded",
		}, nil
	}

	numSamples := len(pcmData) / 2
	samples := make([]float64, numSamples)
	r := bytes.NewReader(pcmData)
	for i := 0; i < numSamples; i++ {
		var val int16
		if err := binary.Read(r, binary.LittleEndian, &val); err != nil {
			if errorsIsEOF(err) {
				break
			}
			return nil, err
		}
		samples[i] = float64(val) / 32768.0
	}

	return s.AnalyzePCM(samples, sampleRate, durationMS)
}

func errorsIsEOF(err error) bool {
	return err == io.EOF || err == io.ErrUnexpectedEOF
}

// AnalyzePCM performs RMS frame calculation, novelty curve generation, and peak-picking.
func (s *BeatDetectorService) AnalyzePCM(
	samples []float64,
	sampleRate int,
	durationMS int64,
) (*BeatDetectResult, error) {
	if len(samples) == 0 {
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0,
			Status:       "low_energy",
			ErrorMessage: "Empty audio samples",
		}, nil
	}

	// 50ms frame window
	const frameDurationMS = 50.0
	frameSamples := int(float64(sampleRate) * (frameDurationMS / 1000.0))
	if frameSamples <= 0 {
		frameSamples = 1024
	}

	numFrames := len(samples) / frameSamples
	if numFrames < 4 {
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0,
			Status:       "failed",
			ErrorMessage: "Audio duration too short for beat detection",
		}, nil
	}

	// Calculate RMS energy per frame
	frameEnergies := make([]float64, numFrames)
	maxEnergy := 0.0
	for f := 0; f < numFrames; f++ {
		var sumSq float64
		startIdx := f * frameSamples
		endIdx := startIdx + frameSamples
		if endIdx > len(samples) {
			endIdx = len(samples)
		}
		for i := startIdx; i < endIdx; i++ {
			sumSq += samples[i] * samples[i]
		}
		rms := math.Sqrt(sumSq / float64(endIdx-startIdx))
		frameEnergies[f] = rms
		if rms > maxEnergy {
			maxEnergy = rms
		}
	}

	// Low energy / silence check (< -45 dB)
	if maxEnergy < 0.005 {
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0,
			Status:       "low_energy",
			ErrorMessage: "Audio has insufficient energy or is silent",
		}, nil
	}

	// Half-wave rectified spectral energy flux / novelty curve
	novelty := make([]float64, numFrames)
	for f := 1; f < numFrames; f++ {
		diff := frameEnergies[f] - frameEnergies[f-1]
		if diff > 0 {
			novelty[f] = diff
		}
	}

	// Adaptive thresholding: mean + 0.8 * std
	var meanNov float64
	for _, v := range novelty {
		meanNov += v
	}
	meanNov /= float64(numFrames)

	var varNov float64
	for _, v := range novelty {
		varNov += (v - meanNov) * (v - meanNov)
	}
	stdNov := math.Sqrt(varNov / float64(numFrames))
	threshold := meanNov + 0.8*stdNov

	// Require meaningful onset magnitude relative to max energy to reject smooth ambient drones
	minOnsetThreshold := maxEnergy * 0.15
	if threshold < minOnsetThreshold {
		threshold = minOnsetThreshold
	}

	// Peak picking
	minIntervalFrames := int(300.0 / frameDurationMS) // max ~200 BPM
	lastPeakFrame := -minIntervalFrames
	var beats []float64

	for f := 1; f < numFrames-1; f++ {
		if novelty[f] > threshold && novelty[f] >= novelty[f-1] && novelty[f] >= novelty[f+1] {
			if f-lastPeakFrame >= minIntervalFrames {
				beatTS := float64(f) * frameDurationMS
				beats = append(beats, beatTS)
				lastPeakFrame = f
			}
		}
	}

	// If fewer than 2 peaks detected across sufficient duration, audio is ambiguous / non-rhythmic
	if len(beats) < 2 {
		return &BeatDetectResult{
			BPM:          0,
			Beats:        []float64{},
			Confidence:   0.1,
			Status:       "ambiguous",
			ErrorMessage: "Audio rhythm is ambiguous or non-periodic",
		}, nil
	}

	// Tempo estimation from inter-onset intervals
	bpm := 120.0
	confidence := 0.70

	if len(beats) >= 3 {
		intervals := make([]float64, len(beats)-1)
		for i := 1; i < len(beats); i++ {
			intervals[i-1] = beats[i] - beats[i-1]
		}
		sort.Float64s(intervals)
		medianInterval := intervals[len(intervals)/2]

		if medianInterval > 0 {
			rawBpm := 60000.0 / medianInterval
			for rawBpm < 70.0 {
				rawBpm *= 2.0
			}
			for rawBpm > 180.0 {
				rawBpm /= 2.0
			}
			bpm = math.Round(rawBpm*10) / 10
			confidence = 0.85
		}
	}

	return &BeatDetectResult{
		BPM:        bpm,
		Beats:      beats,
		Confidence: confidence,
		Status:     "success",
	}, nil
}
