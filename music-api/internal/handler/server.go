package handler

import "music-api/internal/services"

type MusicHandler struct {
	Service                  *services.MusicService
	ArtistService            *services.ArtistService
	UserService              *services.UserService
	JWTService               *services.JWTService
	AuthSessionService       *services.AuthSessionService
	GoogleAuthService        *services.GoogleAuthService
	CloudinaryService        *services.CloudinaryService
	EmailVerificationService *services.EmailVerificationService
	PasswordResetService     *services.PasswordResetService
	MoodService              *services.MoodService
	DataSaverService         *services.DataSaverAudioService
}

func NewMusicHandler(
	svc *services.MusicService,
	artistService *services.ArtistService,
	userService *services.UserService,
	jwtService *services.JWTService,
	authSessionService *services.AuthSessionService,
	googleAuthService *services.GoogleAuthService,
	cloudinaryService *services.CloudinaryService,
	emailVerificationService *services.EmailVerificationService,
	passwordResetService *services.PasswordResetService,
	moodService *services.MoodService,
) *MusicHandler {
	return &MusicHandler{
		Service:                  svc,
		ArtistService:            artistService,
		UserService:              userService,
		JWTService:               jwtService,
		AuthSessionService:       authSessionService,
		GoogleAuthService:        googleAuthService,
		CloudinaryService:        cloudinaryService,
		EmailVerificationService: emailVerificationService,
		PasswordResetService:     passwordResetService,
		MoodService:              moodService,
	}
}
