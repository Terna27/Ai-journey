package services

import (
	"context"
	"errors"
	"testing"

	"music-api/internal/models"
)

func TestResolveAndValidatePrice(t *testing.T) {
	// 1. Valid integer kobo amounts
	kobo := int64(5000) // ₦50.00
	resolved, err := resolveAndValidatePrice(&kobo, nil)
	if err != nil || resolved == nil || *resolved != 5000 {
		t.Fatalf("expected 5000 kobo, got %v (err: %v)", resolved, err)
	}

	// 2. Zero or negative kobo
	badKobo := int64(0)
	_, err = resolveAndValidatePrice(&badKobo, nil)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for 0 kobo, got %v", err)
	}

	negKobo := int64(-500)
	_, err = resolveAndValidatePrice(&negKobo, nil)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for negative kobo, got %v", err)
	}

	// 3. Valid naira amounts (with at most 2 decimal places)
	naira50 := 50.00
	resolved, err = resolveAndValidatePrice(nil, &naira50)
	if err != nil || resolved == nil || *resolved != 5000 {
		t.Fatalf("expected 5000 kobo from 50.00 naira, got %v (err: %v)", resolved, err)
	}

	nairaDecimal := 25.50
	resolved, err = resolveAndValidatePrice(nil, &nairaDecimal)
	if err != nil || resolved == nil || *resolved != 2550 {
		t.Fatalf("expected 2550 kobo from 25.50 naira, got %v (err: %v)", resolved, err)
	}

	nairaCents := 99.99
	resolved, err = resolveAndValidatePrice(nil, &nairaCents)
	if err != nil || resolved == nil || *resolved != 9999 {
		t.Fatalf("expected 9999 kobo from 99.99 naira, got %v (err: %v)", resolved, err)
	}

	// 4. Invalid naira amounts (more than 2 decimal places)
	nairaThreeDecimals := 50.005
	_, err = resolveAndValidatePrice(nil, &nairaThreeDecimals)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for 3 decimals, got %v", err)
	}

	nairaFourDecimals := 10.1234
	_, err = resolveAndValidatePrice(nil, &nairaFourDecimals)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for 4 decimals, got %v", err)
	}

	// 5. Zero or negative naira
	zeroNaira := 0.0
	_, err = resolveAndValidatePrice(nil, &zeroNaira)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for 0.0 naira, got %v", err)
	}

	negNaira := -15.50
	_, err = resolveAndValidatePrice(nil, &negNaira)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for negative naira, got %v", err)
	}

	// 6. Both nil
	resolved, err = resolveAndValidatePrice(nil, nil)
	if err != nil || resolved != nil {
		t.Fatalf("expected nil, nil when both are nil, got %v, %v", resolved, err)
	}
}

func TestAdminAdsService_PriceAuthorization(t *testing.T) {
	// Test CreatePlan authorization
	svc := &adminAdsService{}

	regularAdmin := AdminActor{UserID: 2, PlatformRole: "ADMIN"}
	superAdmin := AdminActor{UserID: 1, PlatformRole: models.PlatformRoleSuperAdmin}

	// Regular ADMIN cannot create plan with pricing
	_, err := svc.CreatePlan(context.Background(), regularAdmin, models.CreateAdvertisingPlanInput{
		Name:         "Starter Spotlight",
		PriceAmount:  5000,
		DurationDays: 7,
	})
	if !errors.Is(err, ErrAdminInsufficientPrivilege) {
		t.Fatalf("expected ErrAdminInsufficientPrivilege for regular admin creating plan, got %v", err)
	}

	// Plan creation validation before role check: empty name
	_, err = svc.CreatePlan(context.Background(), superAdmin, models.CreateAdvertisingPlanInput{
		Name:        "",
		PriceAmount: 5000,
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for empty name, got %v", err)
	}

	// Plan creation validation: zero or negative price
	_, err = svc.CreatePlan(context.Background(), superAdmin, models.CreateAdvertisingPlanInput{
		Name:        "Test Plan",
		PriceAmount: 0,
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for 0 price, got %v", err)
	}

	// Plan creation validation: invalid decimal price
	invalidPriceNaira := 50.123
	_, err = svc.CreatePlan(context.Background(), superAdmin, models.CreateAdvertisingPlanInput{
		Name:         "Test Plan",
		PriceNaira:   &invalidPriceNaira,
		DurationDays: 7,
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for 3-decimal price, got %v", err)
	}
}
