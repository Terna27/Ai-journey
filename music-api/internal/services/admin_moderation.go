package services

import (
	"context"
	"strings"

	"music-api/internal/models"
)

// AdminContentRepo defines the content-moderation repository
// operations required by AdminModerationService. It is satisfied by
// *repository.AdminRepository.
type AdminContentRepo interface {
	ListAdminTracks(
		ctx context.Context,
		filters models.AdminContentListFilters,
	) ([]models.AdminTrackSummary, error)

	CountAdminTracks(
		ctx context.Context,
		filters models.AdminContentListFilters,
	) (int64, error)

	ListAdminReleases(
		ctx context.Context,
		filters models.AdminContentListFilters,
	) ([]models.AdminReleaseSummary, error)

	CountAdminReleases(
		ctx context.Context,
		filters models.AdminContentListFilters,
	) (int64, error)

	ListAdminArtists(
		ctx context.Context,
		filters models.AdminContentListFilters,
	) ([]models.AdminManagedArtist, error)

	CountAdminArtists(
		ctx context.Context,
		filters models.AdminContentListFilters,
	) (int64, error)

	ListAdminPodcasts(
		ctx context.Context,
		filters models.AdminContentListFilters,
	) ([]models.AdminManagedPodcast, error)

	CountAdminPodcasts(
		ctx context.Context,
		filters models.AdminContentListFilters,
	) (int64, error)

	GetAdminPodcast(
		ctx context.Context,
		podcastID int64,
	) (models.AdminManagedPodcast, error)

	ListAdminEpisodesByPodcast(
		ctx context.Context,
		podcastID int64,
	) ([]models.AdminManagedEpisode, error)

	SetTrackModeration(
		ctx context.Context,
		trackID int64,
		hide bool,
		reason string,
		actorID int,
	) error

	SetReleaseModeration(
		ctx context.Context,
		releaseID int,
		hide bool,
		reason string,
		actorID int,
	) error

	SetArtistModeration(
		ctx context.Context,
		artistID int,
		hide bool,
		reason string,
		actorID int,
	) error

	SetPodcastModeration(
		ctx context.Context,
		podcastID int64,
		hide bool,
		reason string,
		actorID int,
	) error

	SetEpisodeModeration(
		ctx context.Context,
		episodeID int64,
		hide bool,
		reason string,
		actorID int,
	) error
}

// AdminPodcastDetail is the admin podcast inspection response: the
// podcast with owner and moderation state plus every episode.
type AdminPodcastDetail struct {
	Podcast  models.AdminManagedPodcast   `json:"podcast"`
	Episodes []models.AdminManagedEpisode `json:"episodes"`
}

// AdminModerationService implements the reversible content
// moderation rules for tracks, releases, artists, podcasts, and
// podcast episodes. Hiding is never destructive: it flips
// is_moderated and every public query filters on it, while the
// owner's data remains intact for restore.
type AdminModerationService struct {
	adminRepo AdminContentRepo
}

func NewAdminModerationService(
	adminRepo AdminContentRepo,
) *AdminModerationService {
	return &AdminModerationService{
		adminRepo: adminRepo,
	}
}

const (
	adminDefaultContentPageSize = 20
	adminMaxContentPageSize     = 100
	adminMaxModerationReasonLen = 500
)

// normalizeContentFilters validates and clamps the shared content
// listing parameters.
func normalizeContentFilters(
	search string,
	visibility string,
	page int,
	limit int,
) (models.AdminContentListFilters, error) {
	switch visibility {
	case "", "ALL":
		visibility = "ALL"
	case "HIDDEN", "VISIBLE":
	default:
		return models.AdminContentListFilters{},
			newAdminValidationError(
				"visibility must be ALL, VISIBLE, or HIDDEN",
			)
	}

	if page < 1 {
		page = 1
	}

	if limit < 1 {
		limit = adminDefaultContentPageSize
	}

	if limit > adminMaxContentPageSize {
		limit = adminMaxContentPageSize
	}

	return models.AdminContentListFilters{
		Search:     strings.TrimSpace(search),
		Visibility: visibility,
		Page:       page,
		Limit:      limit,
	}, nil
}

// validateModerationReason trims and length-checks the optional
// moderation reason.
func validateModerationReason(
	reason string,
) (string, error) {
	reason = strings.TrimSpace(reason)

	if len(reason) > adminMaxModerationReasonLen {
		return "",
			newAdminValidationError(
				"moderation reason must be at most 500 characters",
			)
	}

	return reason, nil
}

// ListTracks returns one page of tracks for the admin music listing.
func (s *AdminModerationService) ListTracks(
	ctx context.Context,
	search string,
	visibility string,
	page int,
	limit int,
) (models.AdminTrackList, error) {
	filters, err :=
		normalizeContentFilters(
			search,
			visibility,
			page,
			limit,
		)

	if err != nil {
		return models.AdminTrackList{}, err
	}

	tracks, err :=
		s.adminRepo.ListAdminTracks(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminTrackList{}, err
	}

	total, err :=
		s.adminRepo.CountAdminTracks(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminTrackList{}, err
	}

	return models.AdminTrackList{
		Tracks: tracks,
		Total:  total,
		Page:   filters.Page,
		Limit:  filters.Limit,
	}, nil
}

// ListReleases returns one page of releases for the admin music
// listing.
func (s *AdminModerationService) ListReleases(
	ctx context.Context,
	search string,
	visibility string,
	page int,
	limit int,
) (models.AdminReleaseList, error) {
	filters, err :=
		normalizeContentFilters(
			search,
			visibility,
			page,
			limit,
		)

	if err != nil {
		return models.AdminReleaseList{}, err
	}

	releases, err :=
		s.adminRepo.ListAdminReleases(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminReleaseList{}, err
	}

	total, err :=
		s.adminRepo.CountAdminReleases(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminReleaseList{}, err
	}

	return models.AdminReleaseList{
		Releases: releases,
		Total:    total,
		Page:     filters.Page,
		Limit:    filters.Limit,
	}, nil
}

// ListArtists returns one page of artist profiles with their owning
// account status.
func (s *AdminModerationService) ListArtists(
	ctx context.Context,
	search string,
	visibility string,
	page int,
	limit int,
) (models.AdminArtistList, error) {
	filters, err :=
		normalizeContentFilters(
			search,
			visibility,
			page,
			limit,
		)

	if err != nil {
		return models.AdminArtistList{}, err
	}

	artists, err :=
		s.adminRepo.ListAdminArtists(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminArtistList{}, err
	}

	total, err :=
		s.adminRepo.CountAdminArtists(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminArtistList{}, err
	}

	return models.AdminArtistList{
		Artists: artists,
		Total:   total,
		Page:    filters.Page,
		Limit:   filters.Limit,
	}, nil
}

// ListPodcasts returns one page of podcasts with their owning
// account status.
func (s *AdminModerationService) ListPodcasts(
	ctx context.Context,
	search string,
	visibility string,
	page int,
	limit int,
) (models.AdminPodcastList, error) {
	filters, err :=
		normalizeContentFilters(
			search,
			visibility,
			page,
			limit,
		)

	if err != nil {
		return models.AdminPodcastList{}, err
	}

	podcasts, err :=
		s.adminRepo.ListAdminPodcasts(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminPodcastList{}, err
	}

	total, err :=
		s.adminRepo.CountAdminPodcasts(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminPodcastList{}, err
	}

	return models.AdminPodcastList{
		Podcasts: podcasts,
		Total:    total,
		Page:     filters.Page,
		Limit:    filters.Limit,
	}, nil
}

// GetPodcastDetail returns one podcast and all of its episodes for
// the admin podcast inspection view.
func (s *AdminModerationService) GetPodcastDetail(
	ctx context.Context,
	podcastID int64,
) (AdminPodcastDetail, error) {
	podcast, err :=
		s.adminRepo.GetAdminPodcast(
			ctx,
			podcastID,
		)

	if err != nil {
		return AdminPodcastDetail{}, err
	}

	episodes, err :=
		s.adminRepo.ListAdminEpisodesByPodcast(
			ctx,
			podcastID,
		)

	if err != nil {
		return AdminPodcastDetail{}, err
	}

	return AdminPodcastDetail{
		Podcast:  podcast,
		Episodes: episodes,
	}, nil
}

// HideTrack removes a track from all public surfaces. The row and
// its media remain intact; RestoreTrack reverses this.
func (s *AdminModerationService) HideTrack(
	ctx context.Context,
	actor AdminActor,
	trackID int64,
	reason string,
) error {
	reason, err :=
		validateModerationReason(reason)

	if err != nil {
		return err
	}

	return s.adminRepo.SetTrackModeration(
		ctx,
		trackID,
		true,
		reason,
		actor.UserID,
	)
}

// RestoreTrack makes a hidden track publicly visible again.
func (s *AdminModerationService) RestoreTrack(
	ctx context.Context,
	actor AdminActor,
	trackID int64,
) error {
	return s.adminRepo.SetTrackModeration(
		ctx,
		trackID,
		false,
		"",
		actor.UserID,
	)
}

// HideRelease removes a release from public surfaces.
func (s *AdminModerationService) HideRelease(
	ctx context.Context,
	actor AdminActor,
	releaseID int,
	reason string,
) error {
	reason, err :=
		validateModerationReason(reason)

	if err != nil {
		return err
	}

	return s.adminRepo.SetReleaseModeration(
		ctx,
		releaseID,
		true,
		reason,
		actor.UserID,
	)
}

// RestoreRelease makes a hidden release publicly visible again.
func (s *AdminModerationService) RestoreRelease(
	ctx context.Context,
	actor AdminActor,
	releaseID int,
) error {
	return s.adminRepo.SetReleaseModeration(
		ctx,
		releaseID,
		false,
		"",
		actor.UserID,
	)
}

// HideArtist removes an artist profile from public surfaces. The
// profile and its ownership stay intact for the owner.
func (s *AdminModerationService) HideArtist(
	ctx context.Context,
	actor AdminActor,
	artistID int,
	reason string,
) error {
	reason, err :=
		validateModerationReason(reason)

	if err != nil {
		return err
	}

	return s.adminRepo.SetArtistModeration(
		ctx,
		artistID,
		true,
		reason,
		actor.UserID,
	)
}

// RestoreArtist makes a hidden artist profile publicly visible
// again.
func (s *AdminModerationService) RestoreArtist(
	ctx context.Context,
	actor AdminActor,
	artistID int,
) error {
	return s.adminRepo.SetArtistModeration(
		ctx,
		artistID,
		false,
		"",
		actor.UserID,
	)
}

// HidePodcast removes a podcast and (via the public query filters)
// its episodes from public surfaces.
func (s *AdminModerationService) HidePodcast(
	ctx context.Context,
	actor AdminActor,
	podcastID int64,
	reason string,
) error {
	reason, err :=
		validateModerationReason(reason)

	if err != nil {
		return err
	}

	return s.adminRepo.SetPodcastModeration(
		ctx,
		podcastID,
		true,
		reason,
		actor.UserID,
	)
}

// RestorePodcast makes a hidden podcast publicly visible again.
func (s *AdminModerationService) RestorePodcast(
	ctx context.Context,
	actor AdminActor,
	podcastID int64,
) error {
	return s.adminRepo.SetPodcastModeration(
		ctx,
		podcastID,
		false,
		"",
		actor.UserID,
	)
}

// HideEpisode removes a single podcast episode from public surfaces.
func (s *AdminModerationService) HideEpisode(
	ctx context.Context,
	actor AdminActor,
	episodeID int64,
	reason string,
) error {
	reason, err :=
		validateModerationReason(reason)

	if err != nil {
		return err
	}

	return s.adminRepo.SetEpisodeModeration(
		ctx,
		episodeID,
		true,
		reason,
		actor.UserID,
	)
}

// RestoreEpisode makes a hidden podcast episode publicly visible
// again.
func (s *AdminModerationService) RestoreEpisode(
	ctx context.Context,
	actor AdminActor,
	episodeID int64,
) error {
	return s.adminRepo.SetEpisodeModeration(
		ctx,
		episodeID,
		false,
		"",
		actor.UserID,
	)
}
