package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"music-api/internal/models"
)

type ReelRenderRepository interface {
	ClaimNextPendingRender(
		ctx context.Context,
	) (models.Reel, error)

	CompleteRender(
		ctx context.Context,
		reelID int64,
		videoURL string,
		videoPublicID string,
	) error

	FailRender(
		ctx context.Context,
		reelID int64,
		errMsg string,
		maxAttempts int,
	) error

	RecoverInterruptedRenders(
		ctx context.Context,
	) error
}

type ReelRenderer struct {
	repo       ReelRenderRepository
	music      *MusicService
	cloudinary *CloudinaryService

	ffmpegPath string
	httpClient *http.Client
	semaphore  chan struct{}
}

func NewReelRenderer(
	repo ReelRenderRepository,
	music *MusicService,
	cloudinary *CloudinaryService,
	ffmpegPath string,
) *ReelRenderer {
	ffmpegPath = strings.TrimSpace(ffmpegPath)

	if ffmpegPath == "" {
		ffmpegPath = "ffmpeg"
	}

	maxWorkers := 2

	return &ReelRenderer{
		repo:       repo,
		music:      music,
		cloudinary: cloudinary,

		ffmpegPath: ffmpegPath,

		httpClient: &http.Client{
			Timeout: 2 * time.Minute,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				return errors.New("redirects are not permitted for media downloads")
			},
		},
		semaphore: make(chan struct{}, maxWorkers),
	}
}

func (r *ReelRenderer) Run(
	ctx context.Context,
) {
	if err := r.repo.RecoverInterruptedRenders(ctx); err != nil {
		log.Printf(
			"reel renderer: recover interrupted renders: %v",
			err,
		)
	}

	ticker := time.NewTicker(
		2 * time.Second,
	)
	defer ticker.Stop()

	log.Printf(
		"reel renderer started ffmpeg=%s (workers=%d)",
		r.ffmpegPath,
		cap(r.semaphore),
	)

	for {
		select {
		case <-ctx.Done():
			log.Printf(
				"reel renderer stopped",
			)
			return

		case <-ticker.C:
			select {
			case r.semaphore <- struct{}{}:
				go func() {
					defer func() { <-r.semaphore }()
					r.processNext(ctx)
				}()
			default:
				// Worker pool is currently saturated; skip tick.
			}
		}
	}
}

func (r *ReelRenderer) processNext(
	ctx context.Context,
) {
	reel, err :=
		r.repo.ClaimNextPendingRender(
			ctx,
		)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return
	}

	if err != nil {
		log.Printf(
			"reel renderer: claim render: %v",
			err,
		)
		return
	}

	log.Printf(
		"reel renderer: processing reel=%d (attempt=%d)",
		reel.ID,
		reel.RenderAttempts,
	)

	jobCtx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()

	if err := r.render(
		jobCtx,
		reel,
	); err != nil {
		log.Printf(
			"reel renderer: reel=%d failed: %v",
			reel.ID,
			err,
		)

		if failErr :=
			r.repo.FailRender(
				context.Background(),
				reel.ID,
				err.Error(),
				3,
			); failErr != nil {
			log.Printf(
				"reel renderer: reel=%d mark FAILED: %v",
				reel.ID,
				failErr,
			)
		}

		return
	}

	log.Printf(
		"reel renderer: reel=%d READY",
		reel.ID,
	)
}

func (r *ReelRenderer) render(
	ctx context.Context,
	reel models.Reel,
) error {
	if strings.TrimSpace(
		reel.VideoURL,
	) == "" {
		return errors.New(
			"raw video URL is empty",
		)
	}

	workDir, err :=
		os.MkdirTemp(
			"",
			fmt.Sprintf(
				"salemx-reel-%d-*",
				reel.ID,
			),
		)
	if err != nil {
		return fmt.Errorf(
			"create work directory: %w",
			err,
		)
	}
	defer os.RemoveAll(workDir)

	var manifest *models.ReelEditManifest
	if reel.EditManifest != nil && strings.TrimSpace(*reel.EditManifest) != "" {
		var m models.ReelEditManifest
		if err := json.Unmarshal([]byte(*reel.EditManifest), &m); err == nil {
			manifest = &m
		} else {
			log.Printf("reel renderer: reel=%d parse edit_manifest error: %v", reel.ID, err)
		}
	}

	var clipFiles []string
	if manifest != nil && len(manifest.Clips) > 1 && strings.TrimSpace(manifest.Clips[1].URL) != "" {
		for i, c := range manifest.Clips {
			clipDst := filepath.Join(workDir, fmt.Sprintf("clip-%d.mp4", i))
			pubID := c.PublicID
			clipURL := c.URL
			if i == 0 && (clipURL == "" || pubID == nil) {
				pubID = reel.VideoPublicID
				clipURL = reel.VideoURL
			}
			if err := r.downloadMedia(ctx, pubID, clipURL, clipDst); err != nil {
				return fmt.Errorf("download clip %d: %w", i, err)
			}
			if !r.hasVideoStream(ctx, clipDst) {
				return fmt.Errorf("clip %d has no valid video stream", i)
			}
			clipFiles = append(clipFiles, clipDst)
		}
	} else {
		rawVideo := filepath.Join(workDir, "input-video.mp4")
		if err := r.downloadMedia(ctx, reel.VideoPublicID, reel.VideoURL, rawVideo); err != nil {
			return fmt.Errorf("download raw video: %w", err)
		}
		if !r.hasVideoStream(ctx, rawVideo) {
			return errors.New("raw input video has no valid video stream")
		}
		clipFiles = []string{rawVideo}
	}

	outputVideo := filepath.Join(workDir, "rendered.mp4")

	hasOriginalAudio := false
	for _, cf := range clipFiles {
		if r.hasAudioStream(ctx, cf) {
			hasOriginalAudio = true
			break
		}
	}

	var music *models.Music

	if reel.MusicID != nil {
		loaded, musicErr :=
			r.music.GetMusic(
				ctx,
				int(*reel.MusicID),
			)
		if musicErr != nil {
			return fmt.Errorf(
				"load attached music: %w",
				musicErr,
			)
		}

		if strings.TrimSpace(
			loaded.AudioURL,
		) == "" {
			return errors.New(
				"attached music has no audio URL",
			)
		}

		music = &loaded
	}

	var musicFile string
	if music != nil {
		musicFile = filepath.Join(workDir, "music-source")
		if err := r.downloadMedia(ctx, &music.AudioPublicID, music.AudioURL, musicFile); err != nil {
			return fmt.Errorf("download selected music: %w", err)
		}

		if !r.hasAudioStream(ctx, musicFile) {
			return fmt.Errorf("selected music file %q has no valid audio stream", music.SongTitle)
		}
	}

	if err := r.renderFFmpegWithManifest(
		ctx,
		reel,
		manifest,
		clipFiles,
		outputVideo,
		hasOriginalAudio,
		music,
		musicFile,
		workDir,
	); err != nil {
		return err
	}

	renderedFile, err :=
		os.Open(outputVideo)
	if err != nil {
		return fmt.Errorf(
			"open rendered video: %w",
			err,
		)
	}
	defer renderedFile.Close()

	uploaded, err :=
		r.cloudinary.UploadVideo(
			ctx,
			renderedFile,
			fmt.Sprintf(
				"reel-%d-rendered.mp4",
				reel.ID,
			),
			"reels/rendered",
		)
	if err != nil {
		return fmt.Errorf(
			"upload rendered video: %w",
			err,
		)
	}

	/*
	 * If the database update fails after R2 succeeds (e.g. connection drop
	 * or reel deletion), delete the newly uploaded rendered file before returning.
	 */
	if err :=
		r.repo.CompleteRender(
			ctx,
			reel.ID,
			uploaded.URL,
			uploaded.PublicID,
		); err != nil {
		_ = r.cloudinary.DeleteAsset(
			context.Background(),
			uploaded.PublicID,
			"video",
		)

		if errors.Is(err, pgx.ErrNoRows) {
			log.Printf(
				"reel renderer: reel=%d was deleted or cancelled during rendering",
				reel.ID,
			)
			return nil
		}

		return fmt.Errorf(
			"persist rendered video: %w",
			err,
		)
	}

	/*
	 * Original source media is preserved in R2 for moderation, audit,
	 * recovery, and reprocessing workflows.
	 */

	return nil
}

func (r *ReelRenderer) renderFFmpeg(
	ctx context.Context,
	reel models.Reel,
	rawVideo string,
	outputVideo string,
	hasOriginalAudio bool,
	music *models.Music,
	musicFile string,
) error {
	args, err := r.buildRenderArgs(
		reel,
		rawVideo,
		outputVideo,
		hasOriginalAudio,
		music,
		musicFile,
	)
	if err != nil {
		return err
	}

	return r.runFFmpeg(
		ctx,
		args...,
	)
}

func (r *ReelRenderer) buildRenderArgs(
	reel models.Reel,
	rawVideo string,
	outputVideo string,
	hasOriginalAudio bool,
	music *models.Music,
	musicFile string,
) ([]string, error) {
	finalDurationSeconds :=
		float64(reel.DurationMS) /
			1000

	if finalDurationSeconds <= 0 {
		return nil, errors.New(
			"invalid reel duration",
		)
	}

	/*
	 * No selected Salem-X music.
	 */
	if music == nil || musicFile == "" {
		args := []string{
			"-y",
			"-i", rawVideo,
		}

		if reel.OriginalAudioMuted ||
			!hasOriginalAudio {
			args = append(
				args,
				"-map", "0:v:0",
				"-an",
			)
		} else {
			args = append(
				args,
				"-map", "0:v:0",
				"-map", "0:a:0",
				"-af",
				fmt.Sprintf(
					"aresample=48000,volume=%s",
					ffmpegFloat(
						reel.OriginalAudioVolume,
					),
				),
			)
		}

		args = append(
			args,
			"-c:v", "libx264",
			"-preset", "veryfast",
			"-crf", "22",
			"-pix_fmt", "yuv420p",
			"-movflags", "+faststart",
			"-t",
			ffmpegFloat(
				finalDurationSeconds,
			),
		)

		if !reel.OriginalAudioMuted &&
			hasOriginalAudio {
			args = append(
				args,
				"-c:a", "aac",
				"-b:a", "192k",
				"-ar", "48000",
			)
		}

		args = append(
			args,
			outputVideo,
		)

		return args, nil
	}

	startMS := int64(0)

	if reel.MusicStartMS != nil {
		startMS =
			*reel.MusicStartMS
	}

	endMS :=
		startMS +
			reel.DurationMS

	if reel.MusicEndMS != nil &&
		*reel.MusicEndMS <
			endMS {
		endMS =
			*reel.MusicEndMS
	}

	if endMS <= startMS {
		return nil, errors.New(
			"invalid selected music range",
		)
	}

	musicStart :=
		float64(startMS) /
			1000

	musicDuration :=
		float64(
			endMS-
				startMS,
		) / 1000

	musicVolume :=
		reel.MusicVolume

	if musicVolume < 0 {
		musicVolume = 0
	}

	if musicVolume > 1 {
		musicVolume = 1
	}

	args := []string{
		"-y",

		"-i", rawVideo,

		"-ss",
		ffmpegFloat(
			musicStart,
		),

		"-t",
		ffmpegFloat(
			musicDuration,
		),

		"-i", musicFile,
	}

	switch {
	case reel.OriginalAudioMuted ||
		!hasOriginalAudio:

		/*
		 * Selected song only.
		 *
		 * aresample=48000 standardizes sample rate.
		 * apad lets a short selected music range end naturally while
		 * preserving the full video duration with silence afterwards.
		 */
		filter :=
			fmt.Sprintf(
				"[1:a]aresample=48000,volume=%s,apad[music]",
				ffmpegFloat(
					musicVolume,
				),
			)

		args = append(
			args,
			"-filter_complex",
			filter,

			"-map", "0:v:0",
			"-map", "[music]",
		)

	default:
		/*
		 * Mix original video audio and selected background music.
		 * normalize=0 preserves creator-specified volume balances without
		 * automatic halving of input amplitude.
		 */
		filter :=
			fmt.Sprintf(
				"[0:a]aresample=48000,volume=%s[original];"+
					"[1:a]aresample=48000,volume=%s,apad[music];"+
					"[original][music]amix="+
					"inputs=2:duration=first:"+
					"dropout_transition=0:normalize=0[aout]",
				ffmpegFloat(
					reel.OriginalAudioVolume,
				),
				ffmpegFloat(
					musicVolume,
				),
			)

		args = append(
			args,
			"-filter_complex",
			filter,

			"-map", "0:v:0",
			"-map", "[aout]",
		)
	}

	args = append(
		args,
		"-c:v", "libx264",
		"-preset", "veryfast",
		"-crf", "22",
		"-pix_fmt", "yuv420p",

		"-c:a", "aac",
		"-b:a", "192k",
		"-ar", "48000",

		"-movflags", "+faststart",

		"-t",
		ffmpegFloat(
			finalDurationSeconds,
		),

		outputVideo,
	)

	return args, nil
}

func (r *ReelRenderer) runFFmpeg(
	ctx context.Context,
	args ...string,
) error {
	command :=
		exec.CommandContext(
			ctx,
			r.ffmpegPath,
			args...,
		)

	output, err :=
		command.CombinedOutput()

	if err != nil {
		return fmt.Errorf(
			"ffmpeg failed: %w: %s",
			err,
			truncateFFmpegOutput(
				string(output),
			),
		)
	}

	return nil
}

func (r *ReelRenderer) runFFmpegInDir(
	ctx context.Context,
	dir string,
	args ...string,
) error {
	command := exec.CommandContext(ctx, r.ffmpegPath, args...)
	if dir != "" {
		command.Dir = dir
	}
	output, err := command.CombinedOutput()
	if err != nil {
		return fmt.Errorf(
			"ffmpeg failed: %w: %s",
			err,
			truncateFFmpegOutput(string(output)),
		)
	}
	return nil
}

func (r *ReelRenderer) renderFFmpegWithManifest(
	ctx context.Context,
	reel models.Reel,
	manifest *models.ReelEditManifest,
	clipFiles []string,
	outputVideo string,
	hasOriginalAudio bool,
	music *models.Music,
	musicFile string,
	workDir string,
) error {
	var args []string
	var err error

	isManifestComplex := manifest != nil && (
		len(clipFiles) > 1 ||
		manifest.AudioTrack != nil ||
		(manifest.Filter != "" && manifest.Filter != "normal") ||
		len(manifest.TextOverlays) > 0 ||
		len(manifest.Stickers) > 0 ||
		(len(manifest.Clips) > 0 && (
			(manifest.Clips[0].Speed != 0 && math.Abs(manifest.Clips[0].Speed-1.0) > 0.01) ||
			(manifest.Clips[0].EndMS > manifest.Clips[0].StartMS && manifest.Clips[0].EndMS > 0) ||
			manifest.Clips[0].IsMuted ||
			(manifest.Clips[0].Volume != 0 && math.Abs(manifest.Clips[0].Volume-1.0) > 0.01) ||
			manifest.Clips[0].StartMS > 0)))

	if isManifestComplex {
		args, err = r.buildManifestRenderArgs(ctx, reel, manifest, clipFiles, outputVideo, hasOriginalAudio, music, musicFile, workDir)
	} else {
		args, err = r.buildRenderArgs(reel, clipFiles[0], outputVideo, hasOriginalAudio, music, musicFile)
	}
	if err != nil {
		return err
	}

	return r.runFFmpegInDir(ctx, workDir, args...)
}

func (r *ReelRenderer) buildManifestRenderArgs(
	ctx context.Context,
	reel models.Reel,
	manifest *models.ReelEditManifest,
	clipFiles []string,
	outputVideo string,
	hasOriginalAudio bool,
	music *models.Music,
	musicFile string,
	workDir string,
) ([]string, error) {
	finalDurationSeconds := float64(reel.DurationMS) / 1000.0
	if finalDurationSeconds <= 0 {
		return nil, errors.New("invalid reel duration")
	}

	targetW, targetH, targetFPS := r.probeMaxDimensions(ctx, clipFiles)

	args := []string{"-y"}

	for _, clipPath := range clipFiles {
		args = append(args, "-i", clipPath)
	}
	inputCount := len(clipFiles)

	var musicInputIdx int = -1
	var musicProjectStartMS int64 = 0
	if music != nil && musicFile != "" {
		sourceOffsetSec := 0.0
		durationSec := 0.0

		if manifest != nil && manifest.AudioTrack != nil {
			at := manifest.AudioTrack
			musicProjectStartMS = at.StartMS
			sourceOffsetSec = float64(at.OffsetMS) / 1000.0
			dur := at.EndMS - at.StartMS
			if dur <= 0 {
				dur = reel.DurationMS
			}
			durationSec = float64(dur) / 1000.0
		} else {
			startMS := int64(0)
			if reel.MusicStartMS != nil {
				startMS = *reel.MusicStartMS
			}
			endMS := startMS + reel.DurationMS
			if reel.MusicEndMS != nil && *reel.MusicEndMS < endMS {
				endMS = *reel.MusicEndMS
			}
			if endMS <= startMS {
				return nil, errors.New("invalid selected music range")
			}
			sourceOffsetSec = float64(startMS) / 1000.0
			durationSec = float64(endMS-startMS) / 1000.0
		}

		musicInputIdx = inputCount
		inputCount++
		args = append(args, "-ss", ffmpegFloat(sourceOffsetSec), "-t", ffmpegFloat(durationSec), "-i", musicFile)
	}

	var stickerInputIndices []int
	if manifest != nil && len(manifest.Stickers) > 0 {
		for sIdx, sticker := range manifest.Stickers {
			stickerName := fmt.Sprintf("sticker-%d.png", sIdx)
			stickerPath := filepath.Join(workDir, stickerName)
			if err := generateStickerImage(ctx, sticker.Emoji, sticker.Scale, stickerPath, targetW); err == nil {
				stickerInputIndices = append(stickerInputIndices, inputCount)
				inputCount++
				args = append(args, "-i", stickerPath)
			} else {
				log.Printf("reel renderer: generate sticker error for %q: %v", sticker.Emoji, err)
			}
		}
	}

	var filterParts []string
	var currentVStream string
	var currentAStream string

	skipOriginalAudioStream := reel.OriginalAudioMuted && musicInputIdx >= 0

	if len(clipFiles) > 1 {
		// Multi-clip concatenation
		for i, cf := range clipFiles {
			var clipMeta models.ReelEditClip
			if manifest != nil && i < len(manifest.Clips) {
				clipMeta = manifest.Clips[i]
			}
			speed := clipMeta.Speed
			if speed <= 0 {
				speed = 1.0
			}
			setptsRatio := 1.0 / speed

			startSec := float64(clipMeta.StartMS) / 1000.0
			endSec := float64(clipMeta.EndMS) / 1000.0
			hasTrim := endSec > startSec

			vTrim := ""
			if hasTrim {
				vTrim = fmt.Sprintf("trim=start=%s:end=%s,setpts=PTS-STARTPTS,", ffmpegFloat(startSec), ffmpegFloat(endSec))
			}
			vSpeed := fmt.Sprintf("setpts=%s*PTS,", ffmpegFloat(setptsRatio))
			vScale := fmt.Sprintf("scale=%d:%d:force_original_aspect_ratio=decrease,pad=%d:%d:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=%s", targetW, targetH, targetW, targetH, ffmpegFloat(targetFPS))
			filterParts = append(filterParts, fmt.Sprintf("[%d:v]%s%s%s[v%d]", i, vTrim, vSpeed, vScale, i))

			if skipOriginalAudioStream {
				continue
			}

			clipHasAudio := r.hasAudioStream(ctx, cf)
			isMuted := clipMeta.IsMuted || reel.OriginalAudioMuted
			clipVol := clipMeta.Volume
			if clipVol <= 0 {
				clipVol = 1.0
			}
			effVol := clipVol * reel.OriginalAudioVolume

			if clipHasAudio && !isMuted {
				aTrim := ""
				if hasTrim {
					aTrim = fmt.Sprintf("atrim=start=%s:end=%s,asetpts=PTS-STARTPTS,", ffmpegFloat(startSec), ffmpegFloat(endSec))
				}
				aSpeed := fmt.Sprintf("atempo=%s,", ffmpegFloat(speed))
				filterParts = append(filterParts, fmt.Sprintf("[%d:a]%s%saresample=48000,volume=%s[a%d]", i, aTrim, aSpeed, ffmpegFloat(effVol), i))
			} else {
				clipDur := (endSec - startSec) / speed
				if !hasTrim || clipDur <= 0 {
					probedDur := r.probeClipDurationSeconds(ctx, cf)
					if probedDur > 0 {
						clipDur = probedDur / speed
					} else {
						clipDur = 3.0
					}
				}
				filterParts = append(filterParts, fmt.Sprintf("aevalsrc=0:channel_layout=stereo:d=%s:s=48000[a%d]", ffmpegFloat(clipDur), i))
			}
		}

		concatInputs := ""
		if skipOriginalAudioStream {
			for i := 0; i < len(clipFiles); i++ {
				concatInputs += fmt.Sprintf("[v%d]", i)
			}
			filterParts = append(filterParts, fmt.Sprintf("%sconcat=n=%d:v=1:a=0[basev]", concatInputs, len(clipFiles)))
			currentVStream = "basev"
		} else {
			for i := 0; i < len(clipFiles); i++ {
				concatInputs += fmt.Sprintf("[v%d][a%d]", i, i)
			}
			filterParts = append(filterParts, fmt.Sprintf("%sconcat=n=%d:v=1:a=1[basev][basea]", concatInputs, len(clipFiles)))
			currentVStream = "basev"
			currentAStream = "basea"
		}
	} else {
		// Single clip
		cf := clipFiles[0]
		var clipMeta models.ReelEditClip
		if manifest != nil && len(manifest.Clips) > 0 {
			clipMeta = manifest.Clips[0]
		}
		speed := clipMeta.Speed
		if speed <= 0 {
			speed = 1.0
		}
		setptsRatio := 1.0 / speed

		startSec := float64(clipMeta.StartMS) / 1000.0
		endSec := float64(clipMeta.EndMS) / 1000.0
		hasTrim := endSec > startSec

		vTrim := ""
		if hasTrim {
			vTrim = fmt.Sprintf("trim=start=%s:end=%s,setpts=PTS-STARTPTS,", ffmpegFloat(startSec), ffmpegFloat(endSec))
		}
		vSpeed := ""
		if math.Abs(speed-1.0) > 0.01 {
			vSpeed = fmt.Sprintf("setpts=%s*PTS,", ffmpegFloat(setptsRatio))
		}
		vScale := fmt.Sprintf("scale=%d:%d:force_original_aspect_ratio=decrease,pad=%d:%d:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=%s", targetW, targetH, targetW, targetH, ffmpegFloat(targetFPS))
		filterParts = append(filterParts, fmt.Sprintf("[0:v]%s%s%s[basev]", vTrim, vSpeed, vScale))
		currentVStream = "basev"

		if !skipOriginalAudioStream {
			clipHasAudio := r.hasAudioStream(ctx, cf)
			isMuted := clipMeta.IsMuted || reel.OriginalAudioMuted
			clipVol := clipMeta.Volume
			if clipVol <= 0 {
				clipVol = 1.0
			}
			effVol := clipVol * reel.OriginalAudioVolume

			if clipHasAudio && !isMuted {
				aTrim := ""
				if hasTrim {
					aTrim = fmt.Sprintf("atrim=start=%s:end=%s,asetpts=PTS-STARTPTS,", ffmpegFloat(startSec), ffmpegFloat(endSec))
				}
				aSpeed := ""
				if math.Abs(speed-1.0) > 0.01 {
					aSpeed = fmt.Sprintf("atempo=%s,", ffmpegFloat(speed))
				}
				filterParts = append(filterParts, fmt.Sprintf("[0:a]%s%saresample=48000,volume=%s[basea]", aTrim, aSpeed, ffmpegFloat(effVol)))
			} else {
				filterParts = append(filterParts, fmt.Sprintf("aevalsrc=0:channel_layout=stereo:d=%s:s=48000[basea]", ffmpegFloat(finalDurationSeconds)))
			}
			currentAStream = "basea"
		}
	}

	// Visual filter
	if manifest != nil && manifest.Filter != "" && manifest.Filter != "normal" {
		var vFilter string
		switch manifest.Filter {
		case "vivid":
			vFilter = "eq=saturation=1.5:contrast=1.1:brightness=0.02"
		case "warm":
			vFilter = "colorbalance=rs=0.1:gs=0.02:bs=-0.1:rm=0.1:gm=0.02:bm=-0.1"
		case "cool":
			vFilter = "colorbalance=rs=-0.1:gs=0.02:bs=0.15:rm=-0.1:gm=0.02:bm=0.15"
		case "vintage":
			vFilter = "colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131"
		case "mono":
			vFilter = "hue=s=0"
		case "dramatic":
			vFilter = "eq=contrast=1.35:saturation=1.2:brightness=-0.05"
		}
		if vFilter != "" {
			if manifest.FilterIntensity != nil && *manifest.FilterIntensity < 0.99 && *manifest.FilterIntensity > 0 {
				intensity := *manifest.FilterIntensity
				filterParts = append(filterParts,
					fmt.Sprintf("[%s]split[base_flt][flt_in]", currentVStream),
					fmt.Sprintf("[flt_in]%s[flt_eff]", vFilter),
					fmt.Sprintf("[base_flt][flt_eff]blend=all_expr='A*(1-%s)+B*%s'[filtv]", ffmpegFloat(intensity), ffmpegFloat(intensity)),
				)
			} else {
				filterParts = append(filterParts, fmt.Sprintf("[%s]%s[filtv]", currentVStream, vFilter))
			}
			currentVStream = "filtv"
		}
	}

	// Text overlays via subtitles
	if manifest != nil && len(manifest.TextOverlays) > 0 {
		assPath := filepath.Join(workDir, "subtitles.ass")
		if err := generateASSSubtitles(assPath, manifest.TextOverlays, targetW, targetH); err == nil {
			filterParts = append(filterParts, fmt.Sprintf("[%s]subtitles=subtitles.ass[txtv]", currentVStream))
			currentVStream = "txtv"
		} else {
			log.Printf("reel renderer: generate subtitles error: %v", err)
		}
	}

	// Stickers overlay
	for i, inputIdx := range stickerInputIndices {
		if manifest == nil || i >= len(manifest.Stickers) {
			break
		}
		s := manifest.Stickers[i]
		x := int(s.PositionX * float64(targetW))
		y := int(s.PositionY * float64(targetH))
		startSec := float64(s.StartMS) / 1000.0
		endSec := float64(s.EndMS) / 1000.0
		if endSec <= startSec {
			endSec = startSec + 3.0
		}
		outStream := fmt.Sprintf("stkv_%d", i)
		filterParts = append(filterParts, fmt.Sprintf(
			"[%s][%d:v]overlay=x=%d:y=%d:enable='between(t,%s,%s)'[%s]",
			currentVStream, inputIdx, x, y, ffmpegFloat(startSec), ffmpegFloat(endSec), outStream,
		))
		currentVStream = outStream
	}

	// Audio mixing with background music
	hasAnyAudio := !reel.OriginalAudioMuted || musicInputIdx >= 0
	if musicInputIdx >= 0 {
		musicVol := reel.MusicVolume
		if manifest != nil && manifest.AudioTrack != nil && manifest.AudioTrack.Volume != nil {
			musicVol = *manifest.AudioTrack.Volume
		}
		if musicVol < 0 {
			musicVol = 0
		}
		if musicVol > 1 {
			musicVol = 1
		}
		delayPart := ""
		if musicProjectStartMS > 0 {
			delayPart = fmt.Sprintf("adelay=%d|%d,", musicProjectStartMS, musicProjectStartMS)
		}
		filterParts = append(filterParts, fmt.Sprintf("[%d:a]aresample=48000,volume=%s,%sapad[music_a]", musicInputIdx, ffmpegFloat(musicVol), delayPart))
		if reel.OriginalAudioMuted {
			currentAStream = "music_a"
		} else {
			filterParts = append(filterParts, fmt.Sprintf("[%s][music_a]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[mixed_a]", currentAStream))
			currentAStream = "mixed_a"
		}
	}

	args = append(args, "-filter_complex", strings.Join(filterParts, ";"))
	args = append(args, "-map", fmt.Sprintf("[%s]", currentVStream))

	if hasAnyAudio {
		args = append(args, "-map", fmt.Sprintf("[%s]", currentAStream))
		args = append(args, "-c:a", "aac", "-b:a", "192k", "-ar", "48000")
	} else {
		args = append(args, "-an")
	}

	args = append(
		args,
		"-c:v", "libx264",
		"-preset", "veryfast",
		"-crf", "20",
		"-pix_fmt", "yuv420p",
		"-movflags", "+faststart",
		"-t", ffmpegFloat(finalDurationSeconds),
		outputVideo,
	)

	return args, nil
}

func generateStickerImage(ctx context.Context, emoji string, scale float64, destPath string, baseWidth ...int) error {
	if scale <= 0 {
		scale = 1.0
	}
	refW := 720
	if len(baseWidth) > 0 && baseWidth[0] > 0 {
		refW = baseWidth[0]
	}
	scaleFactor := float64(refW) / 720.0
	pyScript := `
import sys
from PIL import Image, ImageDraw, ImageFont

emoji = sys.argv[1]
dest = sys.argv[2]
scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
scale_factor = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0

size = max(40, int(120 * scale * scale_factor))
im = Image.new('RGBA', (130, 130), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf', 109)
    d.text((0, 0), emoji, font=font, embedded_color=True)
except Exception:
    font = ImageFont.load_default()
    d.text((10, 10), emoji, font=font, fill=(255, 255, 255, 255))

if size != 130:
    im = im.resize((size, size), Image.Resampling.LANCZOS)
im.save(dest)
`
	cmd := exec.CommandContext(ctx, "python3", "-c", pyScript, emoji, destPath, fmt.Sprintf("%.2f", scale), fmt.Sprintf("%.2f", scaleFactor))
	if err := cmd.Run(); err == nil {
		return nil
	}

	// Fallback to ImageMagick convert
	pointSize := int(64 * scaleFactor)
	if pointSize < 24 {
		pointSize = 24
	}
	cmdConvert := exec.CommandContext(ctx, "convert", "-background", "none", "-pointsize", fmt.Sprintf("%d", pointSize), fmt.Sprintf("label:%s", emoji), destPath)
	return cmdConvert.Run()
}

func generateASSSubtitles(destPath string, overlays []models.ReelEditTextOverlay, dimensions ...int) error {
	playResX := 720
	playResY := 1280
	if len(dimensions) >= 2 && dimensions[0] > 0 && dimensions[1] > 0 {
		playResX = dimensions[0]
		playResY = dimensions[1]
	}

	var sb strings.Builder
	sb.WriteString("[Script Info]\n")
	sb.WriteString("ScriptType: v4.00+\n")
	sb.WriteString(fmt.Sprintf("PlayResX: %d\n", playResX))
	sb.WriteString(fmt.Sprintf("PlayResY: %d\n\n", playResY))

	sb.WriteString("[V4+ Styles]\n")
	sb.WriteString("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n")
	sb.WriteString("Style: Default,DejaVu Sans,36,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,2,2,2,10,10,10,1\n\n")

	sb.WriteString("[Events]\n")
	sb.WriteString("Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")

	for _, o := range overlays {
		start := formatASSTime(o.StartMS)
		end := formatASSTime(o.EndMS)
		if o.EndMS <= o.StartMS {
			end = formatASSTime(o.StartMS + 3000)
		}
		x := int(o.PositionX * float64(playResX))
		y := int(o.PositionY * float64(playResY))
		fontSize := int(float64(o.FontSize) * (float64(playResY) / 720.0))
		if fontSize <= 0 {
			fontSize = 36
		}
		colorASS := hexColorToASS(o.Color)
		escapedText := escapeASSText(o.Text)

		sb.WriteString(fmt.Sprintf(
			"Dialogue: 0,%s,%s,Default,,0,0,0,,{\\pos(%d,%d)\\c%s&\\fs%d}%s\n",
			start, end, x, y, colorASS, fontSize, escapedText,
		))
	}

	return os.WriteFile(destPath, []byte(sb.String()), 0644)
}

func formatASSTime(ms int64) string {
	if ms < 0 {
		ms = 0
	}
	totalCentis := ms / 10
	centis := totalCentis % 100
	totalSecs := totalCentis / 100
	secs := totalSecs % 60
	totalMins := totalSecs / 60
	mins := totalMins % 60
	hours := totalMins / 60

	return fmt.Sprintf("%d:%02d:%02d.%02d", hours, mins, secs, centis)
}

func hexColorToASS(hex string) string {
	hex = strings.TrimPrefix(strings.TrimSpace(hex), "#")
	if len(hex) != 6 {
		return "&H00FFFFFF" // default white
	}
	r := hex[0:2]
	g := hex[2:4]
	b := hex[4:6]
	// ASS uses BGR order: &H00BBGGRR
	return fmt.Sprintf("&H00%s%s%s", strings.ToUpper(b), strings.ToUpper(g), strings.ToUpper(r))
}

func escapeASSText(text string) string {
	text = strings.ReplaceAll(text, "{", "(")
	text = strings.ReplaceAll(text, "}", ")")
	text = strings.ReplaceAll(text, "\n", "\\N")
	return text
}

func (r *ReelRenderer) hasAudioStream(
	ctx context.Context,
	filename string,
) bool {
	command :=
		exec.CommandContext(
			ctx,
			r.ffmpegPath,
			"-hide_banner",
			"-i",
			filename,
		)

	output, _ :=
		command.CombinedOutput()

	return strings.Contains(
		string(output),
		"Audio:",
	)
}

func (r *ReelRenderer) hasVideoStream(
	ctx context.Context,
	filename string,
) bool {
	command :=
		exec.CommandContext(
			ctx,
			r.ffmpegPath,
			"-hide_banner",
			"-i",
			filename,
		)

	output, _ :=
		command.CombinedOutput()

	return strings.Contains(
		string(output),
		"Video:",
	)
}

func (r *ReelRenderer) probeClipDurationSeconds(ctx context.Context, clipPath string) float64 {
	ffprobeCmd := exec.CommandContext(ctx, "ffprobe",
		"-v", "quiet",
		"-print_format", "json",
		"-show_format",
		clipPath,
	)
	if data, err := ffprobeCmd.Output(); err == nil {
		var out struct {
			Format struct {
				Duration string `json:"duration"`
			} `json:"format"`
		}
		if json.Unmarshal(data, &out) == nil {
			if dur, err := strconv.ParseFloat(strings.TrimSpace(out.Format.Duration), 64); err == nil && dur > 0 {
				return dur
			}
		}
	}
	return 0
}

type clipDimensions struct {
	width  int
	height int
	fps    float64
}

func (r *ReelRenderer) probeClipDimensions(ctx context.Context, clipPath string) (clipDimensions, error) {
	// Try ffprobe first
	ffprobeCmd := exec.CommandContext(ctx, "ffprobe",
		"-v", "quiet",
		"-print_format", "json",
		"-show_streams",
		clipPath,
	)
	if data, err := ffprobeCmd.Output(); err == nil {
		var out struct {
			Streams []struct {
				CodecType    string `json:"codec_type"`
				Width        int    `json:"width"`
				Height       int    `json:"height"`
				RFrameRate   string `json:"r_frame_rate"`
				AvgFrameRate string `json:"avg_frame_rate"`
			} `json:"streams"`
		}
		if json.Unmarshal(data, &out) == nil {
			for _, s := range out.Streams {
				if s.CodecType == "video" && s.Width > 0 && s.Height > 0 {
					fps := 30.0
					rateStr := s.RFrameRate
					if rateStr == "" || rateStr == "0/0" {
						rateStr = s.AvgFrameRate
					}
					if rateStr != "" {
						parts := strings.Split(rateStr, "/")
						if len(parts) == 2 {
							num, _ := strconv.ParseFloat(parts[0], 64)
							den, _ := strconv.ParseFloat(parts[1], 64)
							if den > 0 {
								fps = num / den
							}
						}
					}
					return clipDimensions{width: s.Width, height: s.Height, fps: fps}, nil
				}
			}
		}
	}

	// Fallback using ffmpeg -hide_banner -i
	cmdFfmpeg := exec.CommandContext(ctx, r.ffmpegPath, "-hide_banner", "-i", clipPath)
	outFfmpeg, _ := cmdFfmpeg.CombinedOutput()
	reDim := regexp.MustCompile(`([0-9]{2,5})x([0-9]{2,5})`)
	matches := reDim.FindStringSubmatch(string(outFfmpeg))
	if len(matches) == 3 {
		w, _ := strconv.Atoi(matches[1])
		h, _ := strconv.Atoi(matches[2])
		if w > 0 && h > 0 {
			return clipDimensions{width: w, height: h, fps: 30.0}, nil
		}
	}

	return clipDimensions{width: 720, height: 1280, fps: 30.0}, errors.New("could not probe dimensions")
}

func (r *ReelRenderer) probeMaxDimensions(ctx context.Context, clipFiles []string) (int, int, float64) {
	maxW := 720
	maxH := 1280
	maxFPS := 30.0

	for _, cf := range clipFiles {
		dims, err := r.probeClipDimensions(ctx, cf)
		if err == nil {
			if dims.width > maxW {
				maxW = dims.width
			}
			if dims.height > maxH {
				maxH = dims.height
			}
			if dims.fps > maxFPS {
				maxFPS = dims.fps
			}
		}
	}

	// Force even dimensions for H.264 macroblocks
	maxW = (maxW / 2) * 2
	maxH = (maxH / 2) * 2

	// For landscape clips in Reels vertical container, fit into portrait 9:16 frame
	if maxH < maxW {
		if maxW >= 3840 {
			maxW = 2160
			maxH = 3840
		} else if maxW >= 1920 {
			maxW = 1080
			maxH = 1920
		} else {
			maxW = 720
			maxH = 1280
		}
	} else {
		// Portrait video: preserve original resolution! Clamped to max 4K UHD
		if maxW > 2160 {
			maxW = 2160
		}
		if maxH > 3840 {
			maxH = 3840
		}
	}

	if maxFPS < 24.0 {
		maxFPS = 30.0
	}
	if maxFPS > 60.0 {
		maxFPS = 60.0
	}

	return maxW, maxH, maxFPS
}

// downloadMedia downloads media from SalemX-managed storage.
// It prefers authenticated S3 download via publicID, and falls back to
// strictly validated HTTPS download from authorized storage domains only.
func (r *ReelRenderer) downloadMedia(
	ctx context.Context,
	publicID *string,
	mediaURL string,
	destination string,
) error {
	if publicID != nil && strings.TrimSpace(*publicID) != "" {
		key := strings.TrimSpace(*publicID)
		file, err := os.Create(destination)
		if err != nil {
			return fmt.Errorf("create destination file: %w", err)
		}

		downloadErr := r.cloudinary.DownloadObject(ctx, key, file)
		closeErr := file.Close()

		if downloadErr == nil && closeErr == nil {
			return nil
		}

		if downloadErr != nil {
			log.Printf(
				"reel renderer: direct R2 download failed for %q: %v; attempting validated URL fallback",
				key,
				downloadErr,
			)
		}
	}

	cleanURL := strings.TrimSpace(mediaURL)
	if err := r.validateMediaURL(cleanURL); err != nil {
		return err
	}

	return r.downloadHTTP(ctx, cleanURL, destination)
}

func (r *ReelRenderer) validateMediaURL(cleanURL string) error {
	if cleanURL == "" {
		return errors.New("media URL is empty")
	}

	parsed, err := url.Parse(cleanURL)
	if err != nil {
		return fmt.Errorf("invalid media URL: %w", err)
	}

	if parsed.Scheme != "https" {
		return fmt.Errorf("insecure media URL scheme %q (only https permitted)", parsed.Scheme)
	}

	expectedBase := r.cloudinary.PublicURL("")
	parsedBase, baseErr := url.Parse(expectedBase)
	if baseErr == nil && parsedBase.Host != "" {
		if !strings.EqualFold(parsed.Host, parsedBase.Host) {
			return fmt.Errorf("untrusted media host %q (expected %q)", parsed.Host, parsedBase.Host)
		}
	} else if !IsManagedR2URL(cleanURL, expectedBase) {
		return fmt.Errorf("untrusted media URL: %s", cleanURL)
	}

	return nil
}

func (r *ReelRenderer) downloadHTTP(
	ctx context.Context,
	rawURL string,
	destination string,
) error {
	request, err :=
		http.NewRequestWithContext(
			ctx,
			http.MethodGet,
			rawURL,
			nil,
		)
	if err != nil {
		return err
	}

	response, err :=
		r.httpClient.Do(
			request,
		)
	if err != nil {
		return err
	}
	defer response.Body.Close()

	if response.StatusCode <
		http.StatusOK ||
		response.StatusCode >=
			http.StatusMultipleChoices {
		return fmt.Errorf(
			"media download returned HTTP %d",
			response.StatusCode,
		)
	}

	file, err :=
		os.Create(destination)
	if err != nil {
		return err
	}

	_, copyErr :=
		io.Copy(file, response.Body)

	closeErr :=
		file.Close()

	if copyErr != nil {
		return copyErr
	}

	return closeErr
}

func ffmpegFloat(
	value float64,
) string {
	return strconv.FormatFloat(
		value,
		'f',
		6,
		64,
	)
}

func truncateFFmpegOutput(
	value string,
) string {
	value =
		strings.TrimSpace(
			value,
		)

	const maximum = 6000

	if len(value) <= maximum {
		return value
	}

	return value[len(value)-maximum:]
}
