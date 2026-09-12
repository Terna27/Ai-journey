package services

import (
	"context"
	"strings"

	"music-api/internal/models"
)

// AdminReportRepo defines the report repository operations
// required by AdminReportService. It is satisfied by
// *repository.AdminRepository.
type AdminReportRepo interface {
	ListAdminReports(
		ctx context.Context,
		filters models.AdminReportListFilters,
	) ([]models.AdminReportSummary, error)

	CountAdminReports(
		ctx context.Context,
		filters models.AdminReportListFilters,
	) (int64, error)

	GetAdminReport(
		ctx context.Context,
		reportID int64,
	) (models.AdminReportSummary, error)

	SetReportStatus(
		ctx context.Context,
		reportID int64,
		status models.ReportStatus,
		reviewedBy int,
		resolutionNote string,
	) (models.Report, error)
}

const adminMaxResolutionNoteLen = 1000

// AdminReportService implements the moderation queue rules:
// listing, inspection, and the report lifecycle
// OPEN -> UNDER_REVIEW -> RESOLVED | DISMISSED.
type AdminReportService struct {
	adminRepo AdminReportRepo
}

func NewAdminReportService(
	adminRepo AdminReportRepo,
) *AdminReportService {
	return &AdminReportService{
		adminRepo: adminRepo,
	}
}

// normalizeReportListFilters validates and clamps the report
// listing parameters.
func normalizeReportListFilters(
	status string,
	targetType string,
	page int,
	limit int,
) (models.AdminReportListFilters, error) {
	if status != "" &&
		!models.IsValidReportStatus(status) {
		return models.AdminReportListFilters{},
			newAdminValidationError(
				"status must be OPEN, UNDER_REVIEW, RESOLVED, or DISMISSED",
			)
	}

	if targetType != "" &&
		!models.IsValidReportTargetType(targetType) {
		return models.AdminReportListFilters{},
			newAdminValidationError(
				"target_type must be USER, ARTIST, TRACK, RELEASE, PODCAST, PODCAST_EPISODE, or LIVE_BROADCAST",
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

	return models.AdminReportListFilters{
		Status:     status,
		TargetType: targetType,
		Page:       page,
		Limit:      limit,
	}, nil
}

// ListReports returns one page of the moderation queue.
func (s *AdminReportService) ListReports(
	ctx context.Context,
	status string,
	targetType string,
	page int,
	limit int,
) (models.AdminReportList, error) {
	filters, err :=
		normalizeReportListFilters(
			status,
			targetType,
			page,
			limit,
		)

	if err != nil {
		return models.AdminReportList{}, err
	}

	reports, err :=
		s.adminRepo.ListAdminReports(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminReportList{}, err
	}

	total, err :=
		s.adminRepo.CountAdminReports(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminReportList{}, err
	}

	return models.AdminReportList{
		Reports: reports,
		Total:   total,
		Page:    filters.Page,
		Limit:   filters.Limit,
	}, nil
}

// GetReport returns one report with reporter display fields.
func (s *AdminReportService) GetReport(
	ctx context.Context,
	reportID int64,
) (models.AdminReportSummary, error) {
	return s.adminRepo.GetAdminReport(
		ctx,
		reportID,
	)
}

// validateResolutionNote trims and length-checks the optional
// resolution note.
func validateResolutionNote(
	note string,
) (string, error) {
	note = strings.TrimSpace(note)

	if len(note) > adminMaxResolutionNoteLen {
		return "",
			newAdminValidationError(
				"resolution note must be at most 1000 characters",
			)
	}

	return note, nil
}

// ReviewReport moves an OPEN report into UNDER_REVIEW.
func (s *AdminReportService) ReviewReport(
	ctx context.Context,
	actor AdminActor,
	reportID int64,
) (models.Report, error) {
	return s.adminRepo.SetReportStatus(
		ctx,
		reportID,
		models.ReportStatusUnderReview,
		actor.UserID,
		"",
	)
}

// ResolveReport closes a report as RESOLVED, optionally recording
// a resolution note.
func (s *AdminReportService) ResolveReport(
	ctx context.Context,
	actor AdminActor,
	reportID int64,
	note string,
) (models.Report, error) {
	note, err :=
		validateResolutionNote(note)

	if err != nil {
		return models.Report{}, err
	}

	return s.adminRepo.SetReportStatus(
		ctx,
		reportID,
		models.ReportStatusResolved,
		actor.UserID,
		note,
	)
}

// DismissReport closes a report as DISMISSED, optionally
// recording why.
func (s *AdminReportService) DismissReport(
	ctx context.Context,
	actor AdminActor,
	reportID int64,
	note string,
) (models.Report, error) {
	note, err :=
		validateResolutionNote(note)

	if err != nil {
		return models.Report{}, err
	}

	return s.adminRepo.SetReportStatus(
		ctx,
		reportID,
		models.ReportStatusDismissed,
		actor.UserID,
		note,
	)
}
