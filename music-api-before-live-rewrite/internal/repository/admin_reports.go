package repository

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

var (
	ErrReportNotFound = errors.New(
		"report not found",
	)

	// ErrReportInvalidTransition: the requested lifecycle change
	// is not allowed from the report's current status.
	ErrReportInvalidTransition = errors.New(
		"report status transition is not allowed",
	)
)

// reportColumns is the shared column list of a report row,
// qualified with the "r" alias for the admin join query.
const reportColumns = `
	r.id,
	r.reporter_user_id,
	r.target_type,
	r.target_id,
	r.category,
	r.description,
	r.status,
	r.reviewed_by,
	r.resolution_note,
	r.created_at,
	r.updated_at
`

// CreateReport inserts a new OPEN report.
func (r *AdminRepository) CreateReport(
	ctx context.Context,
	report models.Report,
) (models.Report, error) {
	query := `
		INSERT INTO reports (
			reporter_user_id,
			target_type,
			target_id,
			category,
			description
		)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING
			id,
			reporter_user_id,
			target_type,
			target_id,
			category,
			description,
			status,
			reviewed_by,
			resolution_note,
			created_at,
			updated_at
	`

	created, err := scanReport(
		r.DB.QueryRow(
			ctx,
			query,
			report.ReporterUserID,
			report.TargetType,
			report.TargetID,
			report.Category,
			report.Description,
		),
	)

	if err != nil {
		return models.Report{}, err
	}

	return created, nil
}

// CountRecentReportsByReporter counts the reporter's submissions
// since the given instant. Used for per-user rate limiting.
func (r *AdminRepository) CountRecentReportsByReporter(
	ctx context.Context,
	reporterUserID int,
	since time.Time,
) (int64, error) {
	query := `
		SELECT COUNT(*)
		FROM reports
		WHERE reporter_user_id = $1
		  AND created_at >= $2
	`

	var total int64

	err := r.DB.QueryRow(
		ctx,
		query,
		reporterUserID,
		since,
	).Scan(&total)

	if err != nil {
		return 0, err
	}

	return total, nil
}

// buildAdminReportFilterClause translates the admin report list
// filters into a WHERE fragment and its arguments.
func buildAdminReportFilterClause(
	filters models.AdminReportListFilters,
) (string, []any) {
	conditions := []string{"TRUE"}
	args := []any{}

	if filters.Status != "" {
		args = append(
			args,
			filters.Status,
		)
		conditions = append(
			conditions,
			"r.status = $"+
				strconv.Itoa(len(args)),
		)
	}

	if filters.TargetType != "" {
		args = append(
			args,
			filters.TargetType,
		)
		conditions = append(
			conditions,
			"r.target_type = $"+
				strconv.Itoa(len(args)),
		)
	}

	return strings.Join(
			conditions,
			" AND ",
		),
		args
}

// ListAdminReports returns one page of the moderation queue,
// newest first, with the reporter's display fields.
func (r *AdminRepository) ListAdminReports(
	ctx context.Context,
	filters models.AdminReportListFilters,
) ([]models.AdminReportSummary, error) {
	where, args :=
		buildAdminReportFilterClause(filters)

	offset := (filters.Page - 1) * filters.Limit

	args = append(
		args,
		filters.Limit,
		offset,
	)

	query := `
		SELECT
	` + reportColumns + `,
			u.name,
			u.email
		FROM reports r
		INNER JOIN users u
			ON u.id = r.reporter_user_id
		WHERE ` + where + `
		ORDER BY r.created_at DESC, r.id DESC
		LIMIT $` + strconv.Itoa(len(args)-1) + `
		OFFSET $` + strconv.Itoa(len(args)) + `
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		args...,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	reports := []models.AdminReportSummary{}

	for rows.Next() {
		summary := models.AdminReportSummary{}

		err := scanAdminReport(
			rows,
			&summary,
		)

		if err != nil {
			return nil, err
		}

		reports = append(
			reports,
			summary,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return reports, nil
}

// CountAdminReports counts reports matching the same filters used
// by ListAdminReports.
func (r *AdminRepository) CountAdminReports(
	ctx context.Context,
	filters models.AdminReportListFilters,
) (int64, error) {
	where, args :=
		buildAdminReportFilterClause(filters)

	query := `
		SELECT COUNT(*)
		FROM reports r
		WHERE ` + where

	var total int64

	err := r.DB.QueryRow(
		ctx,
		query,
		args...,
	).Scan(&total)

	if err != nil {
		return 0, err
	}

	return total, nil
}

// GetAdminReport returns one report with the reporter's display
// fields.
func (r *AdminRepository) GetAdminReport(
	ctx context.Context,
	reportID int64,
) (models.AdminReportSummary, error) {
	query := `
		SELECT
	` + reportColumns + `,
			u.name,
			u.email
		FROM reports r
		INNER JOIN users u
			ON u.id = r.reporter_user_id
		WHERE r.id = $1
	`

	summary := models.AdminReportSummary{}

	err := scanAdminReport(
		r.DB.QueryRow(
			ctx,
			query,
			reportID,
		),
		&summary,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.AdminReportSummary{},
				ErrReportNotFound
		}

		return models.AdminReportSummary{}, err
	}

	return summary, nil
}

// SetReportStatus advances a report through its lifecycle in one
// transaction:
//
//	OPEN -> UNDER_REVIEW -> RESOLVED | DISMISSED
//
// RESOLVED and DISMISSED can also be reached directly from OPEN.
// Terminal statuses are immutable. reviewed_by and the optional
// resolution note are stamped on the transition.
func (r *AdminRepository) SetReportStatus(
	ctx context.Context,
	reportID int64,
	status models.ReportStatus,
	reviewedBy int,
	resolutionNote string,
) (models.Report, error) {
	tx, err := r.DB.Begin(
		ctx,
	)
	if err != nil {
		return models.Report{}, err
	}

	defer tx.Rollback(
		ctx,
	)

	lockQuery := `
		SELECT status
		FROM reports
		WHERE id = $1
		FOR UPDATE
	`

	var currentStatus models.ReportStatus

	err = tx.QueryRow(
		ctx,
		lockQuery,
		reportID,
	).Scan(&currentStatus)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.Report{}, ErrReportNotFound
		}

		return models.Report{}, err
	}

	if !reportTransitionAllowed(
		currentStatus,
		status,
	) {
		return models.Report{},
			ErrReportInvalidTransition
	}

	updated, err := scanReport(
		tx.QueryRow(
			ctx,
			`
				UPDATE reports
				SET
					status = $2,
					reviewed_by = $3,
					resolution_note = COALESCE(
						NULLIF($4, ''),
						resolution_note
					),
					updated_at = NOW()
				WHERE id = $1
				RETURNING
					id,
					reporter_user_id,
					target_type,
					target_id,
					category,
					description,
					status,
					reviewed_by,
					resolution_note,
					created_at,
					updated_at
			`,
			reportID,
			status,
			reviewedBy,
			resolutionNote,
		),
	)

	if err != nil {
		return models.Report{}, err
	}

	var auditAction string

	switch status {
	case models.ReportStatusUnderReview:
		auditAction = AuditActionReportReview
	case models.ReportStatusResolved:
		auditAction = AuditActionReportResolve
	case models.ReportStatusDismissed:
		auditAction = AuditActionReportDismiss
	}

	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: reviewedBy,
			Action:      auditAction,
			TargetType:  AuditTargetReport,
			TargetID: strconv.FormatInt(
				reportID,
				10,
			),
			Metadata: map[string]string{
				"from_status":     string(currentStatus),
				"resolution_note": resolutionNote,
			},
		},
	); err != nil {
		return models.Report{}, err
	}

	if err := tx.Commit(
		ctx,
	); err != nil {
		return models.Report{}, err
	}

	return updated, nil
}

// reportTransitionAllowed enforces the report lifecycle:
// OPEN -> UNDER_REVIEW -> RESOLVED | DISMISSED, with RESOLVED and
// DISMISSED also reachable directly from OPEN. Terminal states
// never change again.
func reportTransitionAllowed(
	from models.ReportStatus,
	to models.ReportStatus,
) bool {
	switch to {
	case models.ReportStatusUnderReview:
		return from == models.ReportStatusOpen

	case models.ReportStatusResolved,
		models.ReportStatusDismissed:
		return from == models.ReportStatusOpen ||
			from == models.ReportStatusUnderReview

	default:
		return false
	}
}

// reportRowScanner is implemented by pgx.Row and pgx.Rows.
type reportRowScanner interface {
	Scan(dest ...any) error
}

// scanReport scans one report row.
func scanReport(
	row reportRowScanner,
) (models.Report, error) {
	var report models.Report

	err := row.Scan(
		&report.ID,
		&report.ReporterUserID,
		&report.TargetType,
		&report.TargetID,
		&report.Category,
		&report.Description,
		&report.Status,
		&report.ReviewedBy,
		&report.ResolutionNote,
		&report.CreatedAt,
		&report.UpdatedAt,
	)

	if err != nil {
		return models.Report{}, err
	}

	return report, nil
}

// scanAdminReport scans one admin report row: the report plus the
// reporter's display fields.
func scanAdminReport(
	row reportRowScanner,
	summary *models.AdminReportSummary,
) error {
	err := row.Scan(
		&summary.ID,
		&summary.ReporterUserID,
		&summary.TargetType,
		&summary.TargetID,
		&summary.Category,
		&summary.Description,
		&summary.Status,
		&summary.ReviewedBy,
		&summary.ResolutionNote,
		&summary.CreatedAt,
		&summary.UpdatedAt,
		&summary.ReporterName,
		&summary.ReporterEmail,
	)

	if err != nil {
		return err
	}

	return nil
}
