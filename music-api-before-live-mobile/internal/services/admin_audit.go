package services

import (
	"context"
	"strings"

	"music-api/internal/models"
)

// AdminAuditRepo defines the audit-log repository operations
// required by AdminAuditService. It is satisfied by
// *repository.AdminRepository.
type AdminAuditRepo interface {
	ListAuditEntries(
		ctx context.Context,
		filters models.AdminAuditListFilters,
	) ([]models.AdminAuditEntry, error)

	CountAuditEntries(
		ctx context.Context,
		filters models.AdminAuditListFilters,
	) (int64, error)
}

// AdminAuditService serves the immutable audit log. The entries
// themselves are written by the repositories inside the same
// transaction as each admin action; this service only reads.
type AdminAuditService struct {
	adminRepo AdminAuditRepo
}

func NewAdminAuditService(
	adminRepo AdminAuditRepo,
) *AdminAuditService {
	return &AdminAuditService{
		adminRepo: adminRepo,
	}
}

const (
	adminDefaultAuditPageSize = 20
	adminMaxAuditPageSize     = 100
	adminMaxAuditFilterLen    = 100
)

// ListEntries returns one page of audit entries, newest first.
// Action and target_type are optional exact-match filters.
func (s *AdminAuditService) ListEntries(
	ctx context.Context,
	action string,
	targetType string,
	page int,
	limit int,
) (models.AdminAuditList, error) {
	action = strings.TrimSpace(action)

	if len(action) > adminMaxAuditFilterLen {
		return models.AdminAuditList{},
			newAdminValidationError(
				"action filter must be at most 100 characters",
			)
	}

	targetType = strings.TrimSpace(targetType)

	if len(targetType) > adminMaxAuditFilterLen {
		return models.AdminAuditList{},
			newAdminValidationError(
				"target_type filter must be at most 100 characters",
			)
	}

	if page < 1 {
		page = 1
	}

	if limit < 1 {
		limit = adminDefaultAuditPageSize
	}

	if limit > adminMaxAuditPageSize {
		limit = adminMaxAuditPageSize
	}

	filters := models.AdminAuditListFilters{
		Action:     action,
		TargetType: targetType,
		Page:       page,
		Limit:      limit,
	}

	entries, err :=
		s.adminRepo.ListAuditEntries(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminAuditList{}, err
	}

	total, err :=
		s.adminRepo.CountAuditEntries(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminAuditList{}, err
	}

	return models.AdminAuditList{
		Entries: entries,
		Total:   total,
		Page:    page,
		Limit:   limit,
	}, nil
}
