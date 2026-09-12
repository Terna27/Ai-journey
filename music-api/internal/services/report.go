package services

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"music-api/internal/models"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	// ErrReportTargetNotFound: the reported target does not exist.
	// Reports are only accepted against real targets, validated
	// against the live database.
	ErrReportTargetNotFound = errors.New(
		"reported target not found",
	)

	// ErrReportRateLimited: the reporter has submitted too many
	// reports recently.
	ErrReportRateLimited = errors.New(
		"too many reports submitted recently; try again later",
	)
)

// ReportUserLookup reads user accounts for target validation.
// *repository.UserRepository satisfies it.
type ReportUserLookup interface {
	GetByID(
		ctx context.Context,
		id int,
	) (models.User, error)
}

// ReportArtistLookup reads artist profiles for target validation.
// *repository.ArtistRepository satisfies it.
type ReportArtistLookup interface {
	GetByID(
		ctx context.Context,
		id int,
	) (models.Artist, error)
}

// ReportTrackLookup reads music tracks for target validation.
// *repository.MusicRepository satisfies it.
type ReportTrackLookup interface {
	GetByID(
		ctx context.Context,
		id int,
	) (models.Music, error)
}

// ReportReleaseLookup reads releases for target validation.
// *repository.ReleaseRepository satisfies it.
type ReportReleaseLookup interface {
	GetByID(
		ctx context.Context,
		id int,
	) (models.Release, error)
}

// ReportPodcastLookup reads podcasts and episodes for target
// validation. *repository.PodcastRepository satisfies it.
type ReportPodcastLookup interface {
	GetPodcastByID(
		ctx context.Context,
		id int64,
	) (models.Podcast, error)

	GetEpisodeByID(
		ctx context.Context,
		id int64,
	) (models.PodcastEpisode, error)
}

// ReportLiveLookup reads live sessions for target validation.
// *repository.PodcastLiveRepository satisfies it.
type ReportLiveLookup interface {
	GetLiveSessionByID(
		ctx context.Context,
		sessionID string,
	) (models.PodcastLiveSession, error)
}

// ReportRepo defines the report persistence operations required
// by ReportService. It is satisfied by *repository.AdminRepository.
type ReportRepo interface {
	CreateReport(
		ctx context.Context,
		report models.Report,
	) (models.Report, error)

	CountRecentReportsByReporter(
		ctx context.Context,
		reporterUserID int,
		since time.Time,
	) (int64, error)
}

const (
	// reportMaxPerHour caps how many reports one user may submit
	// per rolling hour. There is no dedicated rate-limit
	// infrastructure in this project, so the cap is enforced with
	// a database COUNT over the reporter's recent submissions.
	reportMaxPerHour = 5

	reportMinDescriptionLen = 10
	reportMaxDescriptionLen = 2000
)

// ReportService implements the user-facing reporting flow: a
// report is only accepted when its target exists in the database.
type ReportService struct {
	reportRepo  ReportRepo
	userRepo    ReportUserLookup
	artistRepo  ReportArtistLookup
	trackRepo   ReportTrackLookup
	releaseRepo ReportReleaseLookup
	podcastRepo ReportPodcastLookup
	liveRepo    ReportLiveLookup
}

func NewReportService(
	reportRepo ReportRepo,
	userRepo ReportUserLookup,
	artistRepo ReportArtistLookup,
	trackRepo ReportTrackLookup,
	releaseRepo ReportReleaseLookup,
	podcastRepo ReportPodcastLookup,
	liveRepo ReportLiveLookup,
) *ReportService {
	return &ReportService{
		reportRepo:  reportRepo,
		userRepo:    userRepo,
		artistRepo:  artistRepo,
		trackRepo:   trackRepo,
		releaseRepo: releaseRepo,
		podcastRepo: podcastRepo,
		liveRepo:    liveRepo,
	}
}

// CreateReport validates and files a new report. The target must
// exist; the target_id is normalized (canonical numeric form or
// lowercase UUID) before it is stored.
func (s *ReportService) CreateReport(
	ctx context.Context,
	reporterUserID int,
	targetType string,
	targetID string,
	category string,
	description string,
) (models.Report, error) {
	if !models.IsValidReportTargetType(targetType) {
		return models.Report{},
			newReportValidationError(
				"target_type must be USER, ARTIST, TRACK, RELEASE, PODCAST, PODCAST_EPISODE, or LIVE_BROADCAST",
			)
	}

	if !models.IsValidReportCategory(category) {
		return models.Report{},
			newReportValidationError(
				"category must be SPAM, HARASSMENT, INAPPROPRIATE_CONTENT, COPYRIGHT, IMPERSONATION, or OTHER",
			)
	}

	description = strings.TrimSpace(
		description,
	)

	if len(description) < reportMinDescriptionLen {
		return models.Report{},
			newReportValidationError(
				"description must be at least 10 characters",
			)
	}

	if len(description) > reportMaxDescriptionLen {
		return models.Report{},
			newReportValidationError(
				"description must be at most 2000 characters",
			)
	}

	normalizedTargetID, err :=
		s.validateTarget(
			ctx,
			targetType,
			targetID,
		)

	if err != nil {
		return models.Report{}, err
	}

	// Rate limit: a rolling one-hour window over the reporter's
	// submissions. The check-then-insert pair is not atomic, but
	// the consequence of a narrow race is one extra report.
	recentCount, err :=
		s.reportRepo.CountRecentReportsByReporter(
			ctx,
			reporterUserID,
			time.Now().UTC().Add(
				-time.Hour,
			),
		)

	if err != nil {
		return models.Report{}, err
	}

	if recentCount >= reportMaxPerHour {
		return models.Report{}, ErrReportRateLimited
	}

	report := models.Report{
		ReporterUserID: reporterUserID,
		TargetType:     models.ReportTargetType(targetType),
		TargetID:       normalizedTargetID,
		Category:       models.ReportCategory(category),
		Description:    description,
	}

	return s.reportRepo.CreateReport(
		ctx,
		report,
	)
}

// validateTarget normalizes the target reference and confirms the
// target actually exists in the database.
func (s *ReportService) validateTarget(
	ctx context.Context,
	targetType string,
	targetID string,
) (string, error) {
	targetID = strings.TrimSpace(
		targetID,
	)

	if targetType == string(models.ReportTargetLiveBroadcast) {
		parsed, err := uuid.Parse(
			targetID,
		)

		if err != nil {
			return "", ErrReportTargetNotFound
		}

		if _, err := s.liveRepo.GetLiveSessionByID(
			ctx,
			parsed.String(),
		); err != nil {
			if isReportLookupNotFound(err) {
				return "", ErrReportTargetNotFound
			}

			return "", err
		}

		return parsed.String(), nil
	}

	id, err := strconv.Atoi(
		targetID,
	)

	if err != nil || id <= 0 {
		return "", ErrReportTargetNotFound
	}

	var lookupErr error

	switch targetType {
	case string(models.ReportTargetUser):
		_, lookupErr = s.userRepo.GetByID(
			ctx,
			id,
		)

	case string(models.ReportTargetArtist):
		_, lookupErr = s.artistRepo.GetByID(
			ctx,
			id,
		)

	case string(models.ReportTargetTrack):
		_, lookupErr = s.trackRepo.GetByID(
			ctx,
			id,
		)

	case string(models.ReportTargetRelease):
		_, lookupErr = s.releaseRepo.GetByID(
			ctx,
			id,
		)

	case string(models.ReportTargetPodcast):
		_, lookupErr = s.podcastRepo.GetPodcastByID(
			ctx,
			int64(id),
		)

	case string(models.ReportTargetPodcastEpisode):
		_, lookupErr = s.podcastRepo.GetEpisodeByID(
			ctx,
			int64(id),
		)
	}

	if lookupErr != nil {
		if isReportLookupNotFound(lookupErr) {
			return "", ErrReportTargetNotFound
		}

		return "", lookupErr
	}

	return strconv.Itoa(id), nil
}

// isReportLookupNotFound reports whether a target lookup failed
// because the row simply does not exist.
func isReportLookupNotFound(
	err error,
) bool {
	return errors.Is(err, pgx.ErrNoRows)
}

// ReportValidationError reports invalid report input.
type ReportValidationError struct {
	message string
}

func (e *ReportValidationError) Error() string {
	return e.message
}

func IsReportValidationError(
	err error,
) bool {
	var validationErr *ReportValidationError

	return errors.As(
		err,
		&validationErr,
	)
}

func newReportValidationError(
	message string,
) error {
	return &ReportValidationError{
		message: message,
	}
}
