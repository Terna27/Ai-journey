package services

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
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

	return &ReelRenderer{
		repo:       repo,
		music:      music,
		cloudinary: cloudinary,

		ffmpegPath: ffmpegPath,

		httpClient: &http.Client{
			Timeout: 2 * time.Minute,
		},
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
		"reel renderer started ffmpeg=%s",
		r.ffmpegPath,
	)

	for {
		select {
		case <-ctx.Done():
			log.Printf(
				"reel renderer stopped",
			)
			return

		case <-ticker.C:
			r.processNext(ctx)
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
		"reel renderer: processing reel=%d",
		reel.ID,
	)

	if err := r.render(
		ctx,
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

	rawVideo :=
		filepath.Join(
			workDir,
			"input-video",
		)

	if err := r.download(
		ctx,
		reel.VideoURL,
		rawVideo,
	); err != nil {
		return fmt.Errorf(
			"download raw video: %w",
			err,
		)
	}

	outputVideo :=
		filepath.Join(
			workDir,
			"rendered.mp4",
		)

	hasOriginalAudio :=
		r.hasAudioStream(
			ctx,
			rawVideo,
		)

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

	if err := r.renderFFmpeg(
		ctx,
		reel,
		rawVideo,
		outputVideo,
		hasOriginalAudio,
		music,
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
	 * If the database update fails after Cloudinary succeeds,
	 * delete the newly uploaded orphan before returning.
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

		return fmt.Errorf(
			"persist rendered video: %w",
			err,
		)
	}

	/*
	 * Only delete the raw upload after the database points at
	 * the successfully rendered replacement.
	 */
	if reel.VideoPublicID != nil &&
		strings.TrimSpace(
			*reel.VideoPublicID,
		) != "" &&
		*reel.VideoPublicID !=
			uploaded.PublicID {
		if err :=
			r.cloudinary.DeleteAsset(
				context.Background(),
				*reel.VideoPublicID,
				"video",
			); err != nil {
			log.Printf(
				"reel renderer: reel=%d raw cleanup failed: %v",
				reel.ID,
				err,
			)
		}
	}

	return nil
}

func (r *ReelRenderer) renderFFmpeg(
	ctx context.Context,
	reel models.Reel,
	rawVideo string,
	outputVideo string,
	hasOriginalAudio bool,
	music *models.Music,
	workDir string,
) error {
	/*
	 * Video duration remains authoritative for the final Reel.
	 * music_start_ms/music_end_ms are positions within the source song.
	 */
	finalDurationSeconds :=
		float64(reel.DurationMS) /
			1000

	if finalDurationSeconds <= 0 {
		return errors.New(
			"invalid reel duration",
		)
	}

	/*
	 * No selected Salem-X music.
	 */
	if music == nil {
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
					"volume=%s",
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
			)
		}

		args = append(
			args,
			outputVideo,
		)

		return r.runFFmpeg(
			ctx,
			args...,
		)
	}

	musicFile :=
		filepath.Join(
			workDir,
			"music-source",
		)

	if err := r.download(
		ctx,
		music.AudioURL,
		musicFile,
	); err != nil {
		return fmt.Errorf(
			"download selected music: %w",
			err,
		)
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
		return errors.New(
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

	/*
	 * Older rows may contain 0 because the audio-editing fields
	 * predate the current creator UI. For a selected soundtrack,
	 * default to full volume unless the creator explicitly supplied
	 * a value through the current upload path.
	 */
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
		 * apad lets a short selected music range end naturally while
		 * preserving the full video duration with silence afterwards.
		 */
		filter :=
			fmt.Sprintf(
				"[1:a]volume=%s,apad[music]",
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
		filter :=
			fmt.Sprintf(
				"[0:a]volume=%s[original];"+
					"[1:a]volume=%s,apad[music];"+
					"[original][music]amix="+
					"inputs=2:duration=first:"+
					"dropout_transition=0[aout]",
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

		"-movflags", "+faststart",

		"-t",
		ffmpegFloat(
			finalDurationSeconds,
		),

		outputVideo,
	)

	return r.runFFmpeg(
		ctx,
		args...,
	)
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

func (r *ReelRenderer) hasAudioStream(
	ctx context.Context,
	filename string,
) bool {
	/*
	 * We intentionally do not require ffprobe as a second system
	 * dependency. ffmpeg itself reports its detected streams.
	 */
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

func (r *ReelRenderer) download(
	ctx context.Context,
	url string,
	destination string,
) error {
	request, err :=
		http.NewRequestWithContext(
			ctx,
			http.MethodGet,
			strings.TrimSpace(url),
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
