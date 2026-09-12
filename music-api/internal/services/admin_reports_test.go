package services

import (
	"context"
	"errors"
	"strconv"
	"testing"

	"music-api/internal/models"
	"music-api/internal/repository"
)

// fakeAdminReportRepo is an in-memory AdminReportRepo used to
// verify the report lifecycle rules.
type fakeAdminReportRepo struct {
	reports map[int64]models.Report

	listFilters []models.AdminReportListFilters

	audit []fakeAdminAudit
}

func newFakeAdminReportRepo(
	reports map[int64]models.Report,
) *fakeAdminReportRepo {
	return &fakeAdminReportRepo{
		reports: reports,
	}
}

func (r *fakeAdminReportRepo) ListAdminReports(
	ctx context.Context,
	filters models.AdminReportListFilters,
) ([]models.AdminReportSummary, error) {
	r.listFilters = append(
		r.listFilters,
		filters,
	)

	return []models.AdminReportSummary{}, nil
}

func (r *fakeAdminReportRepo) CountAdminReports(
	ctx context.Context,
	filters models.AdminReportListFilters,
) (int64, error) {
	return int64(len(r.reports)), nil
}

func (r *fakeAdminReportRepo) GetAdminReport(
	ctx context.Context,
	reportID int64,
) (models.AdminReportSummary, error) {
	report, ok := r.reports[reportID]

	if !ok {
		return models.AdminReportSummary{},
			repository.ErrReportNotFound
	}

	return models.AdminReportSummary{
		Report: report,
	}, nil
}

func (r *fakeAdminReportRepo) SetReportStatus(
	ctx context.Context,
	reportID int64,
	status models.ReportStatus,
	reviewedBy int,
	resolutionNote string,
) (models.Report, error) {
	report, ok := r.reports[reportID]

	if !ok {
		return models.Report{},
			repository.ErrReportNotFound
	}

	from := report.Status

	allowed := false

	switch status {
	case models.ReportStatusUnderReview:
		allowed = from == models.ReportStatusOpen

	case models.ReportStatusResolved,
		models.ReportStatusDismissed:
		allowed = from == models.ReportStatusOpen ||
			from == models.ReportStatusUnderReview
	}

	if !allowed {
		return models.Report{},
			repository.ErrReportInvalidTransition
	}

	report.Status = status
	report.ReviewedBy = &reviewedBy

	if resolutionNote != "" {
		report.ResolutionNote = &resolutionNote
	}

	r.reports[reportID] = report

	var auditAction string

	switch status {
	case models.ReportStatusUnderReview:
		auditAction = repository.AuditActionReportReview
	case models.ReportStatusResolved:
		auditAction = repository.AuditActionReportResolve
	case models.ReportStatusDismissed:
		auditAction = repository.AuditActionReportDismiss
	}

	r.audit = append(
		r.audit,
		fakeAdminAudit{
			ActorUserID: reviewedBy,
			Action:      auditAction,
			TargetType:  repository.AuditTargetReport,
			TargetID: strconv.FormatInt(
				reportID,
				10,
			),
		},
	)

	return report, nil
}

func newAdminReportServiceForTest() (*AdminReportService, map[int64]models.Report) {
	reports := map[int64]models.Report{
		1: {ID: 1, Status: models.ReportStatusOpen},
		2: {ID: 2, Status: models.ReportStatusUnderReview},
		3: {ID: 3, Status: models.ReportStatusResolved},
	}

	repo := newFakeAdminReportRepo(
		reports,
	)

	return NewAdminReportService(
		repo,
	), reports
}

func TestAdminReviewOpenReport(
	t *testing.T,
) {
	service, reports :=
		newAdminReportServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	report, err := service.ReviewReport(
		context.Background(),
		actor,
		1,
	)

	if err != nil {
		t.Fatalf(
			"ReviewReport returned error: %v",
			err,
		)
	}

	if report.Status != models.ReportStatusUnderReview {
		t.Fatalf(
			"expected UNDER_REVIEW, got %s",
			report.Status,
		)
	}

	if reports[1].Status != models.ReportStatusUnderReview {
		t.Fatal(
			"expected stored report to be UNDER_REVIEW",
		)
	}
}

func TestAdminResolveUnderReviewReport(
	t *testing.T,
) {
	service, _ :=
		newAdminReportServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	report, err := service.ResolveReport(
		context.Background(),
		actor,
		2,
		"content removed",
	)

	if err != nil {
		t.Fatalf(
			"ResolveReport returned error: %v",
			err,
		)
	}

	if report.Status != models.ReportStatusResolved {
		t.Fatalf(
			"expected RESOLVED, got %s",
			report.Status,
		)
	}

	if report.ResolutionNote == nil ||
		*report.ResolutionNote != "content removed" {
		t.Fatal(
			"expected resolution note stored",
		)
	}
}

func TestAdminResolveTerminalReportRejected(
	t *testing.T,
) {
	service, _ :=
		newAdminReportServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	_, err := service.ResolveReport(
		context.Background(),
		actor,
		3,
		"",
	)

	if !errors.Is(
		err,
		repository.ErrReportInvalidTransition,
	) {
		t.Fatalf(
			"expected ErrReportInvalidTransition, got %v",
			err,
		)
	}
}

func TestAdminDismissOpenReport(
	t *testing.T,
) {
	service, _ :=
		newAdminReportServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	report, err := service.DismissReport(
		context.Background(),
		actor,
		1,
		"no violation found",
	)

	if err != nil {
		t.Fatalf(
			"DismissReport returned error: %v",
			err,
		)
	}

	if report.Status != models.ReportStatusDismissed {
		t.Fatalf(
			"expected DISMISSED, got %s",
			report.Status,
		)
	}
}

func TestAdminReviewUnknownReport(
	t *testing.T,
) {
	service, _ :=
		newAdminReportServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	_, err := service.ReviewReport(
		context.Background(),
		actor,
		999,
	)

	if !errors.Is(
		err,
		repository.ErrReportNotFound,
	) {
		t.Fatalf(
			"expected ErrReportNotFound, got %v",
			err,
		)
	}
}

func TestAdminListReportsRejectsBadStatus(
	t *testing.T,
) {
	service, _ :=
		newAdminReportServiceForTest()

	_, err := service.ListReports(
		context.Background(),
		"CLOSED",
		"",
		1,
		20,
	)

	if !IsAdminValidationError(
		err,
	) {
		t.Fatalf(
			"expected validation error, got %v",
			err,
		)
	}
}

func TestAdminListReportsRejectsBadTargetType(
	t *testing.T,
) {
	service, _ :=
		newAdminReportServiceForTest()

	_, err := service.ListReports(
		context.Background(),
		"",
		"PLAYLIST",
		1,
		20,
	)

	if !IsAdminValidationError(
		err,
	) {
		t.Fatalf(
			"expected validation error, got %v",
			err,
		)
	}
}

func TestAdminResolveNoteTooLong(
	t *testing.T,
) {
	service, _ :=
		newAdminReportServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	longNote := make(
		[]byte,
		adminMaxResolutionNoteLen+1,
	)

	for i := range longNote {
		longNote[i] = 'x'
	}

	_, err := service.ResolveReport(
		context.Background(),
		actor,
		1,
		string(longNote),
	)

	if !IsAdminValidationError(
		err,
	) {
		t.Fatalf(
			"expected validation error, got %v",
			err,
		)
	}
}

// TestAdminResolveReportRecordsAuditEntry verifies that resolving a
// report records the audit entry carrying the acting admin's ID.
func TestAdminResolveReportRecordsAuditEntry(t *testing.T) {
	service, _ :=
		newAdminReportServiceForTest()

	actor := AdminActor{
		UserID:       4,
		PlatformRole: models.PlatformRoleAdmin,
	}

	if _, err := service.ResolveReport(
		context.Background(),
		actor,
		1,
		"handled",
	); err != nil {
		t.Fatalf(
			"ResolveReport returned error: %v",
			err,
		)
	}

	repo := service.adminRepo.(*fakeAdminReportRepo)

	if len(repo.audit) != 1 {
		t.Fatalf(
			"expected 1 audit entry, got %d",
			len(repo.audit),
		)
	}

	entry := repo.audit[0]

	if entry.ActorUserID != 4 {
		t.Fatalf(
			"expected actor 4, got %d",
			entry.ActorUserID,
		)
	}

	if entry.Action != repository.AuditActionReportResolve {
		t.Fatalf(
			"expected action %q, got %q",
			repository.AuditActionReportResolve,
			entry.Action,
		)
	}

	if entry.TargetType != repository.AuditTargetReport {
		t.Fatalf(
			"expected target type %q, got %q",
			repository.AuditTargetReport,
			entry.TargetType,
		)
	}

	if entry.TargetID != "1" {
		t.Fatalf(
			"expected target id \"1\", got %q",
			entry.TargetID,
		)
	}
}
