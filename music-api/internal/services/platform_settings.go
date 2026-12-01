package services

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"music-api/internal/models"
	"music-api/internal/repository"
)

// PlatformSettingsReader describes the persistence dependency needed by the
// public platform settings service.
type PlatformSettingsReader interface {
	Get(ctx context.Context) (models.PlatformSettings, error)
}

type PlatformSettingsWriter interface {
	UpdatePlatformName(
		ctx context.Context,
		actorUserID int,
		platformName string,
	) (models.PlatformSettings, error)

	UpdatePlatformLogo(
		ctx context.Context,
		actorUserID int,
		logoURL string,
		logoPublicID string,
	) (repository.PlatformLogoUpdateResult, error)

	UpdatePlatformFavicon(
		ctx context.Context,
		actorUserID int,
		faviconURL string,
		faviconPublicID string,
	) (repository.PlatformFaviconUpdateResult, error)

	ResetPlatformFavicon(
		ctx context.Context,
		actorUserID int,
	) (repository.PlatformFaviconUpdateResult, error)
}

// PublicPlatformSettings is the safe branding configuration exposed to
// unauthenticated clients.
//
// Infrastructure management identifiers and administrator metadata are
// deliberately excluded.
type PublicPlatformSettings struct {
	PlatformName string  `json:"platform_name"`
	LogoURL      *string `json:"logo_url"`
	FaviconURL   *string `json:"favicon_url"`
}

func toPublicPlatformSettings(settings models.PlatformSettings) PublicPlatformSettings {
	return PublicPlatformSettings{
		PlatformName: settings.PlatformName,
		LogoURL:      settings.LogoURL,
		FaviconURL:   settings.FaviconURL,
	}
}

type PlatformSettingsRepository interface {
	PlatformSettingsReader
	PlatformSettingsWriter
}

type PlatformSettingsService struct {
	repo PlatformSettingsRepository
}

func NewPlatformSettingsService(
	repo PlatformSettingsRepository,
) *PlatformSettingsService {
	return &PlatformSettingsService{
		repo: repo,
	}
}

func (s *PlatformSettingsService) GetPublicSettings(
	ctx context.Context,
) (PublicPlatformSettings, error) {
	settings, err := s.repo.Get(ctx)
	if err != nil {
		return PublicPlatformSettings{},
			fmt.Errorf("get public platform settings: %w", err)
	}

	return toPublicPlatformSettings(settings), nil
}

// UpdatePlatformNameForAdmin validates and normalizes a platform-name change
// before delegating the atomic mutation to the repository.
func (s *PlatformSettingsService) UpdatePlatformNameForAdmin(
	ctx context.Context,
	actorUserID int,
	platformName string,
) (PublicPlatformSettings, error) {
	platformName = strings.TrimSpace(platformName)

	if platformName == "" {
		return PublicPlatformSettings{},
			&PlatformSettingsValidationError{
				Message: "platform_name is required",
			}
	}

	if utf8.RuneCountInString(platformName) > 80 {
		return PublicPlatformSettings{},
			&PlatformSettingsValidationError{
				Message: "platform_name must not exceed 80 characters",
			}
	}

	settings, err := s.repo.UpdatePlatformName(ctx, actorUserID, platformName)
	if err != nil {
		return PublicPlatformSettings{},
			fmt.Errorf("update platform name for admin: %w", err)
	}

	return toPublicPlatformSettings(settings), nil
}

type PlatformSettingsValidationError struct {
	Message string
}

func (e *PlatformSettingsValidationError) Error() string {
	return e.Message
}

func IsPlatformSettingsValidationError(
	err error,
) bool {
	var validationErr *PlatformSettingsValidationError

	return errors.As(err, &validationErr)
}

// PlatformLogoUpdateResult is used internally by the media boundary.
type PlatformLogoUpdateResult struct {
	PublicSettings       PublicPlatformSettings
	PreviousLogoPublicID *string
}

// UpdatePlatformLogoForAdmin persists a newly uploaded platform logo.
func (s *PlatformSettingsService) UpdatePlatformLogoForAdmin(
	ctx context.Context,
	actorUserID int,
	logoURL string,
	logoPublicID string,
) (PlatformLogoUpdateResult, error) {
	logoURL = strings.TrimSpace(logoURL)
	logoPublicID = strings.TrimSpace(logoPublicID)

	if actorUserID <= 0 {
		return PlatformLogoUpdateResult{},
			fmt.Errorf("platform logo actor user id must be positive")
	}

	if logoURL == "" || logoPublicID == "" {
		return PlatformLogoUpdateResult{},
			&PlatformSettingsValidationError{
				Message: "uploaded platform logo is invalid",
			}
	}

	result, err := s.repo.UpdatePlatformLogo(ctx, actorUserID, logoURL, logoPublicID)
	if err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf("update platform logo for admin: %w", err)
	}

	return PlatformLogoUpdateResult{
		PublicSettings:       toPublicPlatformSettings(result.Settings),
		PreviousLogoPublicID: result.PreviousLogoPublicID,
	}, nil
}

// PlatformFaviconUpdateResult carries the public settings and previous R2
// favicon key for post-commit cleanup.
type PlatformFaviconUpdateResult struct {
	PublicSettings          PublicPlatformSettings
	PreviousFaviconPublicID *string
}

// UpdatePlatformFaviconForAdmin persists a newly uploaded site favicon.
func (s *PlatformSettingsService) UpdatePlatformFaviconForAdmin(
	ctx context.Context,
	actorUserID int,
	faviconURL string,
	faviconPublicID string,
) (PlatformFaviconUpdateResult, error) {
	faviconURL = strings.TrimSpace(faviconURL)
	faviconPublicID = strings.TrimSpace(faviconPublicID)

	if actorUserID <= 0 {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("platform favicon actor user id must be positive")
	}

	if faviconURL == "" || faviconPublicID == "" {
		return PlatformFaviconUpdateResult{},
			&PlatformSettingsValidationError{
				Message: "uploaded site favicon is invalid",
			}
	}

	result, err := s.repo.UpdatePlatformFavicon(ctx, actorUserID, faviconURL, faviconPublicID)
	if err != nil {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("update platform favicon for admin: %w", err)
	}

	return PlatformFaviconUpdateResult{
		PublicSettings:          toPublicPlatformSettings(result.Settings),
		PreviousFaviconPublicID: result.PreviousFaviconPublicID,
	}, nil
}

// ResetPlatformFaviconForAdmin clears the custom site favicon.
func (s *PlatformSettingsService) ResetPlatformFaviconForAdmin(
	ctx context.Context,
	actorUserID int,
) (PlatformFaviconUpdateResult, error) {
	if actorUserID <= 0 {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("platform favicon actor user id must be positive")
	}

	result, err := s.repo.ResetPlatformFavicon(ctx, actorUserID)
	if err != nil {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("reset platform favicon for admin: %w", err)
	}

	return PlatformFaviconUpdateResult{
		PublicSettings:          toPublicPlatformSettings(result.Settings),
		PreviousFaviconPublicID: result.PreviousFaviconPublicID,
	}, nil
}
