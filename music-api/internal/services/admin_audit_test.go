package services

import (
	"context"
	"testing"

	"music-api/internal/models"
)

// fakeAdminAuditRepo is an in-memory AdminAuditRepo used to verify
// the audit listing rules.
type fakeAdminAuditRepo struct {
	entries []models.AdminAuditEntry

	listFilters []models.AdminAuditListFilters
}

func (r *fakeAdminAuditRepo) ListAuditEntries(
	ctx context.Context,
	filters models.AdminAuditListFilters,
) ([]models.AdminAuditEntry, error) {
	r.listFilters = append(
		r.listFilters,
		filters,
	)

	return r.entries, nil
}

func (r *fakeAdminAuditRepo) CountAuditEntries(
	ctx context.Context,
	filters models.AdminAuditListFilters,
) (int64, error) {
	return int64(len(r.entries)), nil
}

func newAdminAuditServiceForTest() (*AdminAuditService, *fakeAdminAuditRepo) {
	repo := &fakeAdminAuditRepo{
		entries: []models.AdminAuditEntry{},
	}

	return NewAdminAuditService(
		repo,
	), repo
}

func TestAdminListAuditEntriesNormalizesDefaults(
	t *testing.T,
) {
	service, repo :=
		newAdminAuditServiceForTest()

	list, err := service.ListEntries(
		context.Background(),
		"  ",
		"USER",
		0,
		0,
	)

	if err != nil {
		t.Fatalf(
			"ListEntries returned error: %v",
			err,
		)
	}

	if len(repo.listFilters) != 1 {
		t.Fatalf(
			"expected 1 repo call, got %d",
			len(repo.listFilters),
		)
	}

	filters := repo.listFilters[0]

	if filters.Action != "" {
		t.Fatalf(
			"expected blank action filter after trim, got %q",
			filters.Action,
		)
	}

	if filters.TargetType != "USER" {
		t.Fatalf(
			"expected target type USER, got %q",
			filters.TargetType,
		)
	}

	if filters.Page != 1 {
		t.Fatalf(
			"expected page 1, got %d",
			filters.Page,
		)
	}

	if filters.Limit != adminDefaultAuditPageSize {
		t.Fatalf(
			"expected limit %d, got %d",
			adminDefaultAuditPageSize,
			filters.Limit,
		)
	}

	if list.Page != 1 {
		t.Fatalf(
			"expected response page 1, got %d",
			list.Page,
		)
	}
}

func TestAdminListAuditEntriesCapsPageSize(
	t *testing.T,
) {
	service, repo :=
		newAdminAuditServiceForTest()

	_, err := service.ListEntries(
		context.Background(),
		"",
		"",
		1,
		500,
	)

	if err != nil {
		t.Fatalf(
			"ListEntries returned error: %v",
			err,
		)
	}

	filters := repo.listFilters[0]

	if filters.Limit != adminMaxAuditPageSize {
		t.Fatalf(
			"expected limit clamped to %d, got %d",
			adminMaxAuditPageSize,
			filters.Limit,
		)
	}
}

func TestAdminListAuditEntriesRejectsLongFilter(
	t *testing.T,
) {
	service, _ :=
		newAdminAuditServiceForTest()

	longAction := make([]byte, adminMaxAuditFilterLen+1)

	for i := range longAction {
		longAction[i] = 'x'
	}

	_, err := service.ListEntries(
		context.Background(),
		string(longAction),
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
