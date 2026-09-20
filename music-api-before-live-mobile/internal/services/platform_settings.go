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
}

// PublicPlatformSettings is the safe branding configuration exposed to
// unauthenticated clients.
//
// Infrastructure management identifiers and administrator metadata are
// deliberately excluded.
type PublicPlatformSettings struct {
	PlatformName string  `json:"platform_name"`
	LogoURL      *string `json:"logo_url"`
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
			fmt.Errorf(
				"get public platform settings: %w",
				err,
			)
	}

	return PublicPlatformSettings{
		PlatformName: settings.PlatformName,
		LogoURL:      settings.LogoURL,
	}, nil
}

// UpdatePlatformNameForAdmin validates and normalizes a platform-name change
// before delegating the atomic mutation to the repository.
//
// Route-level SUPER_ADMIN authorization is enforced by RequireSuperAdmin.
// The actor ID is still passed explicitly so the mutation remains auditable.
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

	settings, err :=
		s.repo.UpdatePlatformName(
			ctx,
			actorUserID,
			platformName,
		)
	if err != nil {
		return PublicPlatformSettings{},
			fmt.Errorf(
				"update platform name for admin: %w",
				err,
			)
	}

	return PublicPlatformSettings{
		PlatformName: settings.PlatformName,
		LogoURL:      settings.LogoURL,
	}, nil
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

	return errors.As(
		err,
		&validationErr,
	)
}

// PlatformLogoUpdateResult is used internally by the media boundary. Only
// PublicSettings is serialized to clients; PreviousLogoPublicID exists solely
// so the previous Cloudinary asset can be cleaned after a successful commit.
type PlatformLogoUpdateResult struct {
	PublicSettings       PublicPlatformSettings
	PreviousLogoPublicID *string
}

// UpdatePlatformLogoForAdmin persists a newly uploaded platform logo.
// SUPER_ADMIN authorization is enforced by the HTTP route.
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
			fmt.Errorf(
				"platform logo actor user id must be positive",
			)
	}

	if logoURL == "" || logoPublicID == "" {
		return PlatformLogoUpdateResult{},
			&PlatformSettingsValidationError{
				Message: "uploaded platform logo is invalid",
			}
	}

	result, err :=
		s.repo.UpdatePlatformLogo(
			ctx,
			actorUserID,
			logoURL,
			logoPublicID,
		)
	if err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf(
				"update platform logo for admin: %w",
				err,
			)
	}

	return PlatformLogoUpdateResult{
		PublicSettings: PublicPlatformSettings{
			PlatformName: result.Settings.PlatformName,
			LogoURL:      result.Settings.LogoURL,
		},
		PreviousLogoPublicID: result.PreviousLogoPublicID,
	}, nil
}
