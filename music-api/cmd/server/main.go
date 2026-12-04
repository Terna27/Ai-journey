package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"music-api/internal/config"
	"music-api/internal/database"
	"music-api/internal/handler"
	"music-api/internal/middleware"
	"music-api/internal/repository"
	"music-api/internal/services"
)

func main() {
	// =========================
	// CONFIGURATION
	// =========================

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf(
			"failed to load configuration: %v",
			err,
		)
	}

	// =========================
	// OPTIONAL PRIVATE OBJECT STORAGE
	// =========================

	ctx, stopBackground := context.WithCancel(context.Background())
	defer stopBackground()

	privateStorageConfig :=
		services.S3PrivateObjectStorageConfig{
			Endpoint: cfg.PrivateObjectStorageEndpoint,

			Region: cfg.PrivateObjectStorageRegion,

			Bucket: cfg.PrivateObjectStorageBucket,

			AccessKeyID: cfg.PrivateObjectStorageAccessKeyID,

			SecretAccessKey: cfg.PrivateObjectStorageSecretAccessKey,

			UsePathStyle: cfg.PrivateObjectStorageUsePathStyle,
		}

	var privateObjectStorage services.PrivateObjectStorage

	if privateStorageConfig.Configured() {
		s3Storage, storageErr :=
			services.NewS3PrivateObjectStorage(
				ctx,
				privateStorageConfig,
			)
		if storageErr != nil {
			log.Fatalf(
				"failed to configure private object storage: %v",
				storageErr,
			)
		}

		privateObjectStorage = s3Storage

		log.Printf(
			"private object storage configured for bulk catalog staging",
		)
	} else {
		log.Printf(
			"private object storage is not configured; bulk catalog package staging is unavailable",
		)
	}

	// =========================
	// DATABASE
	// =========================

	db, err := database.Connect(
		ctx,
		cfg.DatabaseURL,
	)
	if err != nil {
		log.Fatalf(
			"failed to connect to database: %v",
			err,
		)
	}
	defer db.Close()

	// =========================
	// REPOSITORIES
	// =========================

	musicRepo :=
		repository.NewMusicRepository(
			db.Pool,
		)

	artistRepo :=
		repository.NewArtistRepository(
			db.Pool,
		)

	artistFollowRepo :=
		repository.NewArtistFollowRepository(
			db.Pool,
		)

	userRepo :=
		repository.NewUserRepository(
			db.Pool,
		)

	authSessionRepo :=
		repository.NewAuthSessionRepository(
			db.Pool,
		)

	authIdentityRepo :=
		repository.NewAuthIdentityRepository(
			db.Pool,
		)
	userMusicLikeRepo :=
		repository.NewUserMusicLikeRepository(
			db.Pool,
		)

	playlistRepo :=
		repository.NewPlaylistRepository(
			db.Pool,
		)

	releaseRepo :=
		repository.NewReleaseRepository(
			db.Pool,
		)

	searchRepo :=
		repository.NewSearchRepository(
			db.Pool,
		)

	discoveryRepo :=
		repository.NewDiscoveryRepository(
			db.Pool,
		)

	chartsRepo :=
		repository.NewChartsRepository(
			db.Pool,
		)

	moodRepo :=
		repository.NewMoodRepository(
			db.Pool,
		)

	platformSettingsRepo :=
		repository.NewPlatformSettingsRepository(
			db.Pool,
		)

	if schemaErr := platformSettingsRepo.EnsureFaviconSchema(ctx); schemaErr != nil {
		log.Printf(
			"warning: failed to ensure platform_settings favicon columns: %v",
			schemaErr,
		)
	}

	platformMoodMediaRepo :=
		repository.NewPlatformMoodMediaRepository(
			db.Pool,
		)
	homePromotionRepo :=
		repository.NewHomePromotionRepository(
			db.Pool,
		)

	emailVerificationRepo :=
		repository.NewEmailVerificationRepository(
			db.Pool,
		)

	lyricsRepo :=
		repository.NewLyricsRepository(
			db.Pool,
		)

	playbackRepo :=
		repository.NewPlaybackRepository(
			db.Pool,
		)

	recommendationRepo :=
		repository.NewRecommendationRepository(
			db.Pool,
		)

	podcastRepo :=
		repository.NewPodcastRepository(
			db.Pool,
		)

	podcastPlaybackRepo :=
		repository.NewPodcastPlaybackRepository(
			db.Pool,
		)

	podcastLiveRepo :=
		repository.NewPodcastLiveRepository(
			db.Pool,
		)

	adminRepo :=
		repository.NewAdminRepository(
			db.Pool,
		)

	adminCatalogRepo :=
		repository.NewAdminCatalogRepository(
			db.Pool,
		)

	creatorAnalyticsRepo :=
		repository.NewCreatorAnalyticsRepository(
			db.Pool,
		)

	// =========================
	// SERVICES
	// =========================

	musicService :=
		services.NewMusicService(
			musicRepo,
			userMusicLikeRepo,
		)

	playlistService :=
		services.NewPlaylistService(
			playlistRepo,
		)

	releaseService :=
		services.NewReleaseService(
			releaseRepo,
		)

	searchService :=
		services.NewSearchService(
			searchRepo,
		)

	platformSettingsService :=
		services.NewPlatformSettingsService(
			platformSettingsRepo,
		)

	platformMoodMediaService :=
		services.NewPlatformMoodMediaService(
			platformMoodMediaRepo,
		)
	homePromotionService :=
		services.NewHomePromotionService(
			homePromotionRepo,
		)

	discoveryService :=
		services.NewDiscoveryService(
			discoveryRepo,
		)

	chartsService :=
		services.NewChartsService(
			chartsRepo,
		)

	moodService :=
		services.NewMoodService(
			moodRepo,
		)

	artistService :=
		services.NewArtistService(
			artistRepo,
		)

	artistFollowService :=
		services.NewArtistFollowService(
			artistFollowRepo,
			artistRepo,
		)

	userService :=
		services.NewUserService(
			userRepo,
		)

	lyricsService :=
		services.NewLyricsService(
			lyricsRepo,
		)

	playbackService :=
		services.NewPlaybackService(
			playbackRepo,
		)

	recommendationService :=
		services.NewRecommendationService(
			recommendationRepo,
		)

	podcastService :=
		services.NewPodcastService(
			podcastRepo,
		)

	podcastPlaybackService :=
		services.NewPodcastPlaybackService(
			podcastPlaybackRepo,
		)

	// LiveKit is OPTIONAL: when its env vars are unset the
	// service simply reports itself unconfigured and the
	// token endpoints return a controlled 503. Scheduling
	// and state management work without a provider.
	liveKitService :=
		services.NewLiveKitService(
			cfg.LiveKitURL,
			cfg.LiveKitAPIKey,
			cfg.LiveKitAPISecret,
		)

	if liveKitService.Configured() {
		log.Printf(
			"LiveKit configured: url=%s api_key_length=%d",
			cfg.LiveKitURL,
			len(cfg.LiveKitAPIKey),
		)
	} else {
		log.Printf(
			"LiveKit is not configured; live-room token endpoints are unavailable",
		)
	}

	podcastLiveService :=
		services.NewPodcastLiveService(
			podcastLiveRepo,
			podcastRepo,
			liveKitService,
		)

	adminUserService :=
		services.NewAdminUserService(
			adminRepo,
			userRepo,
			artistRepo,
		)

	adminCatalogService :=
		services.NewAdminCatalogService(
			adminCatalogRepo,
		)

	adminModerationService :=
		services.NewAdminModerationService(
			adminRepo,
		)

	adminLiveService :=
		services.NewAdminLiveService(
			adminRepo,
		)

	reportService :=
		services.NewReportService(
			adminRepo,
			userRepo,
			artistRepo,
			musicRepo,
			releaseRepo,
			podcastRepo,
			podcastLiveRepo,
		)

	adminReportService :=
		services.NewAdminReportService(
			adminRepo,
		)

	adminAuditService :=
		services.NewAdminAuditService(
			adminRepo,
		)

	creatorAnalyticsService :=
		services.NewCreatorAnalyticsService(
			creatorAnalyticsRepo,
		)

	jwtService :=
		services.NewJWTService(
			cfg.JWTSecret,
		)

	authSessionService :=
		services.NewAuthSessionService(
			authSessionRepo,
			userRepo,
			jwtService,
		)

	googleAuthService :=
		services.NewGoogleAuthService(
			userService,
			authIdentityRepo,
			os.Getenv("GOOGLE_WEB_CLIENT_ID"),
		)
	// =========================
	// CLOUDFLARE R2 MEDIA STORAGE
	// =========================

	r2Config := services.R2StorageConfig{
		AccountID:       cfg.R2AccountID,
		AccessKeyID:     cfg.R2AccessKeyID,
		SecretAccessKey: cfg.R2SecretAccessKey,
		BucketName:      cfg.R2BucketName,
		Endpoint:        cfg.R2Endpoint,
		PublicURL:       cfg.R2PublicURL,
		Region:          cfg.R2Region,
	}

	var mediaStorage *services.R2StorageService
	if err := r2Config.Validate(); err != nil {
		log.Printf("Cloudflare R2 media storage is not fully configured: %v", err)
	} else {
		r2Storage, err := services.NewR2StorageService(ctx, r2Config)
		if err != nil {
			log.Fatalf("failed to initialize Cloudflare R2 media storage: %v", err)
		}
		mediaStorage = r2Storage
		log.Printf("Cloudflare R2 media storage initialized (bucket=%s, public_url=%s)", r2Config.BucketName, r2Config.PublicURL)
	}

	cloudinaryService := mediaStorage

	var dataSaverService *services.DataSaverAudioService
	if mediaStorage != nil {
		dataSaverRepo := repository.NewDataSaverRepository(db.Pool)
		dataSaverService = services.NewDataSaverAudioService(
			dataSaverRepo,
			mediaStorage,
			services.DataSaverOptions{},
		)
		// Cleanup is committed with each song deletion and retried after R2 failures.
		go func() {
			ticker := time.NewTicker(time.Minute)
			defer ticker.Stop()
			for {
				cleanupCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
				err := musicRepo.ProcessMediaCleanup(cleanupCtx, mediaStorage.DeleteAsset)
				cancel()
				if err != nil {
					log.Printf("song media cleanup failed; will retry: %v", err)
				}
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
				}
			}
		}()
	}

	// =========================
	// EMAIL
	// =========================

	emailService, err :=
		services.NewEmailService(
			cfg.BrevoAPIKey,
			cfg.EmailFrom,
			cfg.EmailFromName,
		)

	if err != nil {
		log.Fatalf(
			"failed to initialize email service: %v",
			err,
		)
	}

	emailVerificationService :=
		services.NewEmailVerificationService(
			emailVerificationRepo,
			userService,
			emailService,
			cfg.FrontendURL,
		)

	passwordResetRepo :=
		repository.NewPasswordResetRepository(
			db.Pool,
		)

	passwordResetService :=
		services.NewPasswordResetService(
			passwordResetRepo,
			userRepo,
			emailService,
			cfg.FrontendURL,
		)

	// =========================
	// REELS
	// =========================

	reelRepo :=
		repository.NewReelRepository(
			db.Pool,
		)

	if reelSchemaErr := reelRepo.EnsureReelRenderSchema(ctx); reelSchemaErr != nil {
		log.Printf(
			"warning: failed to ensure reel render schema columns: %v",
			reelSchemaErr,
		)
	}

	reelViewRepo :=
		repository.NewReelViewRepository(
			db.Pool,
		)

	reelEngagementRepo :=
		repository.NewReelEngagementRepository(
			db.Pool,
		)

	reelCommentRepo :=
		repository.NewReelCommentRepository(
			db.Pool,
		)

	reelShareRepo :=
		repository.NewReelShareRepository(
			db.Pool,
		)

	reelService :=
		services.NewReelService(
			reelRepo,
		)

	reelRenderer :=
		services.NewReelRenderer(
			reelRepo,
			musicService,
			cloudinaryService,
			os.Getenv("FFMPEG_PATH"),
		)

	beatDetectorService :=
		services.NewBeatDetectorService(
			os.Getenv("FFMPEG_PATH"),
			cloudinaryService,
		)

	reelViewService :=
		services.NewReelViewService(
			reelViewRepo,
		)

	reelEngagementService :=
		services.NewReelEngagementService(
			reelEngagementRepo,
		)

	reelCommentService :=
		services.NewReelCommentService(
			reelCommentRepo,
		)

	reelShareService :=
		services.NewReelShareService(
			reelShareRepo,
		)

	adminReelService :=
		services.NewAdminReelService(
			reelRepo,
		)

	// =========================
	// HANDLERS
	// =========================

		musicHandler :=
		handler.NewMusicHandler(
			musicService,
			artistService,
			userService,
			jwtService,
			authSessionService,
			googleAuthService,
			cloudinaryService,
			emailVerificationService,
			passwordResetService,
			moodService,
		)
	musicHandler.DataSaverService = dataSaverService

	playlistHandler :=
		handler.NewPlaylistHandler(
			playlistService,
		)

	releaseHandler :=
		handler.NewReleaseHandler(
			releaseService,
		)

	searchHandler :=
		handler.NewSearchHandler(
			searchService,
		)

	discoveryHandler :=
		handler.NewDiscoveryHandler(
			discoveryService,
		)

	chartsHandler :=
		handler.NewChartsHandler(
			chartsService,
		)

	moodHandler :=
		handler.NewMoodHandler(
			moodService,
		)

	lyricsHandler :=
		handler.NewLyricsHandler(
			lyricsService,
		)

	artistFollowHandler :=
		handler.NewArtistFollowHandler(
			artistFollowService,
		)

	playbackHandler :=
		handler.NewPlaybackHandler(
			playbackService,
		)

	recommendationHandler :=
		handler.NewRecommendationHandler(
			recommendationService,
		)

	reelHandler :=
		handler.NewReelHandler(
			reelService,
			artistService,
			musicService,
			cloudinaryService,
		)

	reelViewHandler :=
		handler.NewReelViewHandler(
			reelViewService,
		)

	reelEngagementHandler :=
		handler.NewReelEngagementHandler(
			reelEngagementService,
		)

	reelCommentHandler :=
		handler.NewReelCommentHandler(
			reelCommentService,
		)

	reelShareHandler :=
		handler.NewReelShareHandler(
			reelShareService,
		)

	adminReelHandler :=
		handler.NewAdminReelHandler(
			adminReelService,
		)

	beatSyncHandler :=
		handler.NewBeatSyncHandler(
			beatDetectorService,
			musicRepo,
			cloudinaryService,
		)

	podcastHandler :=
		handler.NewPodcastHandler(
			podcastService,
			cloudinaryService,
		)

	podcastPlaybackHandler :=
		handler.NewPodcastPlaybackHandler(
			podcastPlaybackService,
		)

	podcastLiveHandler :=
		handler.NewPodcastLiveHandler(
			podcastLiveService,
			jwtService,
		)

	adminHandler :=
		handler.NewAdminHandler(
			adminUserService,
		)

	adminCatalogImportExecutor :=
		services.NewAdminCatalogImportExecutor(
			adminCatalogRepo,
			adminCatalogService,
			cloudinaryService,
			privateObjectStorage,
		)

	adminCatalogImportExecutor.SetDataSaverService(dataSaverService)

	adminCatalogHandler :=
		handler.NewAdminCatalogHandler(
			adminCatalogService,
			cloudinaryService,
			adminCatalogImportExecutor,
			privateObjectStorage,
			cfg.MaxCatalogPackageBytes,
			moodService,
		)
	adminCatalogHandler.DataSaverService = dataSaverService

	adminModerationHandler :=
		handler.NewAdminModerationHandler(
			adminModerationService,
		)

	adminLiveHandler :=
		handler.NewAdminLiveHandler(
			adminLiveService,
		)

	reportHandler :=
		handler.NewReportHandler(
			reportService,
		)

	adminReportHandler :=
		handler.NewAdminReportHandler(
			adminReportService,
		)

	adminAuditHandler :=
		handler.NewAdminAuditHandler(
			adminAuditService,
		)

	creatorAnalyticsHandler :=
		handler.NewCreatorAnalyticsHandler(
			creatorAnalyticsService,
		)

	platformSettingsHandler :=
		handler.NewPlatformSettingsHandler(
			platformSettingsService,
			cloudinaryService,
		)

	platformMoodMediaHandler :=
		handler.NewPlatformMoodMediaHandler(
			platformMoodMediaService,
			cloudinaryService,
		)
	homePromotionHandler :=
		handler.NewHomePromotionHandler(
			homePromotionService,
			cloudinaryService,
		)

	healthHandler :=
		handler.NewHealthHandler(
			db.Pool,
		)

	// =========================
	// REEL MEDIA RENDERER
	// =========================

	go reelRenderer.Run(ctx)

	// =========================
	// ROUTER
	// =========================

	mux := http.NewServeMux()

	// =========================
	// HEALTH
	// =========================

	mux.HandleFunc(
		"GET /health",
		healthHandler.Health,
	)

	mux.HandleFunc(
		"GET /ready",
		healthHandler.Ready,
	)

	// =========================
	// APP DOWNLOAD
	// =========================

	mux.HandleFunc(
		"GET /api/v1/download/app",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /api/v1/download/salemx-mobile.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx-mobile.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx-mobile-v1.0.3-arm64-release.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx-mobile-v1.0.3.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx-mobile-universal.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx-mobile-v1.0.2-release.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx-mobile-v1.0.2.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx-mobile-dev.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx.apk",
		musicHandler.DownloadApp,
	)

	mux.HandleFunc(
		"GET /salemx-dev.apk",
		musicHandler.DownloadApp,
	)

	// =========================
	// AUTH
	// =========================
	//
	// The email-sending auth endpoints (register, resend,
	// forgot-password) share a per-IP rate limit: they can all
	// trigger outbound email and are classic email-bombing
	// vectors. Verify-email and reset-password are state-changing
	// token consumers, not email senders, so they get a wider
	// token-validation budget instead.

	authEmailLimiter :=
		middleware.NewRateLimiter(
			10,
			time.Hour,
		)

	authTokenLimiter :=
		middleware.NewRateLimiter(
			30,
			time.Hour,
		)

	mux.Handle(
		"POST /api/v1/auth/register",
		middleware.RateLimit(
			authEmailLimiter,
			http.HandlerFunc(
				musicHandler.RegisterUser,
			),
		),
	)

	mux.HandleFunc(
		"POST /api/v1/auth/login",
		musicHandler.LoginUser,
	)

	mux.Handle(
		"POST /api/v1/auth/google",
		middleware.RateLimit(
			authTokenLimiter,
			http.HandlerFunc(
				musicHandler.GoogleLoginUser,
			),
		),
	)

	// Refresh uses the long-lived refresh credential and therefore
	// must remain reachable when the short-lived access JWT expires.
	mux.HandleFunc(
		"POST /api/v1/auth/refresh",
		musicHandler.RefreshSession,
	)

	// Logout revokes the server-side session represented by the
	// refresh credential. It remains usable after access-token expiry.
	mux.HandleFunc(
		"POST /api/v1/auth/logout",
		musicHandler.Logout,
	)

	// Logout-all is an account-wide authenticated action.
	mux.Handle(
		"POST /api/v1/auth/logout-all",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					musicHandler.LogoutAll,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/auth/verify-email",
		middleware.RateLimit(
			authTokenLimiter,
			http.HandlerFunc(
				musicHandler.VerifyEmail,
			),
		),
	)

	mux.Handle(
		"POST /api/v1/auth/resend-verification",
		middleware.RateLimit(
			authEmailLimiter,
			http.HandlerFunc(
				musicHandler.ResendVerification,
			),
		),
	)

	mux.Handle(
		"POST /api/v1/auth/forgot-password",
		middleware.RateLimit(
			authEmailLimiter,
			http.HandlerFunc(
				musicHandler.ForgotPassword,
			),
		),
	)

	mux.Handle(
		"POST /api/v1/auth/reset-password",
		middleware.RateLimit(
			authTokenLimiter,
			http.HandlerFunc(
				musicHandler.ResetPassword,
			),
		),
	)

	// =========================
	// CURRENT USER
	// =========================

	mux.Handle(
		"GET /api/v1/me",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					musicHandler.GetMe,
				),
			),
		),
	)

	// =========================
	// CREATOR REELS
	// =========================

	mux.Handle(
		"POST /api/v1/me/reels",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelHandler.CreateMyReel,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/reels",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelHandler.GetMyReels,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/me/reels/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(reelHandler.DeleteMyReel),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/reels/editor/beats",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(beatSyncHandler.DetectBeats),
			),
		),
	)

	// =========================
	// REEL VIEW TRACKING
	// =========================

	mux.Handle(
		"POST /api/v1/reels/{id}/view",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelViewHandler.RecordProgress,
				),
			),
		),
	)

	// =========================
	// REEL ENGAGEMENT
	// =========================

	mux.Handle(
		"POST /api/v1/reels/{id}/like",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelEngagementHandler.Like,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/reels/{id}/like",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelEngagementHandler.Unlike,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/reels/{id}/save",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelEngagementHandler.Save,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/reels/{id}/save",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelEngagementHandler.Unsave,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/reels/{id}/engagement",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelEngagementHandler.GetState,
				),
			),
		),
	)

	// =========================
	// REEL COMMENTS
	// =========================

	mux.Handle(
		"GET /api/v1/reels/{id}/comments",
		middleware.OptionalJWTAuth(
			jwtService,
			http.HandlerFunc(
				reelCommentHandler.List,
			),
		),
	)

	mux.Handle(
		"POST /api/v1/reels/{id}/comments",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelCommentHandler.Create,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/reels/{id}/comments/{commentID}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelCommentHandler.Update,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/reels/{id}/comments/{commentID}/reactions",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelCommentHandler.ListReactors,
				),
			),
		),
	)

	mux.Handle(
		"PUT /api/v1/reels/{id}/comments/{commentID}/reaction",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelCommentHandler.SetReaction,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/reels/{id}/comments/{commentID}/reaction",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelCommentHandler.RemoveReaction,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/reels/{id}/comments/{commentID}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelCommentHandler.Delete,
				),
			),
		),
	)

	// =========================
	// REEL SHARES
	// =========================

	mux.Handle(
		"POST /api/v1/reels/{id}/share",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reelShareHandler.Record,
				),
			),
		),
	)

	// SALEMX_REEL_SOCIAL_ROUTES_V1
	reelSocial := &handler.ReelSocialHandler{DB: db.Pool}
	reelSocialAuth := func(fn http.HandlerFunc) http.Handler {
		return middleware.JWTAuth(jwtService, middleware.RequireVerifiedUser(userRepo, fn))
	}
	mux.Handle("POST /api/v1/reels-social/users/{id}/follow", reelSocialAuth(reelSocial.Follow))
	mux.Handle("DELETE /api/v1/reels-social/users/{id}/follow", reelSocialAuth(reelSocial.Unfollow))
	mux.Handle("GET /api/v1/reels-social/users/{id}/social", middleware.OptionalJWTAuth(jwtService, http.HandlerFunc(reelSocial.Status)))
	mux.Handle("GET /api/v1/reels-social/users/{id}/{kind}", middleware.OptionalJWTAuth(jwtService, http.HandlerFunc(reelSocial.List)))
	mux.Handle("GET /api/v1/me/reels/follow-notifications", reelSocialAuth(reelSocial.Notifications))
	mux.Handle("POST /api/v1/me/reels/celebrations/claim", reelSocialAuth(reelSocial.ClaimCelebration))

	// =========================
	// PUBLIC REELS
	// =========================

	mux.Handle(
		"GET /api/v1/reels",
		middleware.OptionalJWTAuth(
			jwtService,
			http.HandlerFunc(
				reelHandler.GetPublicFeed,
			),
		),
	)

	mux.Handle(
		"GET /api/v1/reels/{id}",
		middleware.OptionalJWTAuth(
			jwtService,
			http.HandlerFunc(
				reelHandler.GetPublicByID,
			),
		),
	)

	// =========================
	// PUBLIC PODCASTS
	// =========================

	mux.HandleFunc("GET /api/v1/podcasts/monthly-top", podcastHandler.MonthlyPodcasts)
	mux.HandleFunc("POST /api/v1/podcasts/{id}/visit", podcastHandler.RecordPodcastVisit)
	mux.HandleFunc(
		"GET /api/v1/podcasts",
		podcastHandler.GetPublishedPodcasts,
	)

	mux.HandleFunc(
		"GET /api/v1/podcasts/{id}",
		podcastHandler.GetPublicPodcast,
	)

	mux.HandleFunc(
		"GET /api/v1/podcasts/slug/{slug}",
		podcastHandler.GetPublicPodcastBySlug,
	)

	mux.HandleFunc(
		"GET /api/v1/podcast-episodes/{id}",
		podcastHandler.GetPublicEpisode,
	)

	// =========================
	// CREATE PODCAST
	// =========================

	mux.Handle(
		"POST /api/v1/podcasts",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.CreatePodcast,
				),
			),
		),
	)

	// =========================
	// CURRENT USER PODCASTS
	// =========================

	mux.Handle(
		"GET /api/v1/me/podcasts",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.GetMyPodcasts,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/podcasts/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.GetMyPodcast,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/me/podcasts/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.UpdatePodcast,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/me/podcasts/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.DeletePodcast,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/me/podcasts/{id}/artwork",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.UpdatePodcastArtwork,
				),
			),
		),
	)

	// =========================
	// PODCAST EPISODES
	// =========================

	mux.Handle(
		"POST /api/v1/me/podcasts/{id}/episodes",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.CreateEpisode,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/me/podcast-episodes/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.UpdateEpisode,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/me/podcast-episodes/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.DeleteEpisode,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/me/podcast-episodes/{id}/media",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastHandler.UpdateEpisodeMedia,
				),
			),
		),
	)

	// =========================
	// CURRENT ARTIST RELEASES
	// =========================

	mux.Handle(
		"GET /api/v1/me/releases",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						releaseHandler.GetMyReleases,
					),
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/releases/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						releaseHandler.GetMyRelease,
					),
				),
			),
		),
	)

	// =========================
	// LIKED MUSIC LIBRARY
	// =========================

	mux.Handle(
		"GET /api/v1/me/liked-music",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					musicHandler.GetLikedMusic,
				),
			),
		),
	)

	// =========================
	// ARTIST PROFILE
	// =========================

	mux.HandleFunc(
		"GET /api/v1/artists/{id}",
		musicHandler.GetArtistProfile,
	)

	mux.Handle(
		"POST /api/v1/artists/profile",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					musicHandler.CreateArtistProfile,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/me/artist-profile",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						musicHandler.UpdateArtistProfile,
					),
				),
			),
		),
	)

	// =========================
	// ARTIST RELEASES
	// =========================

	mux.HandleFunc(
		"GET /api/v1/artists/{id}/releases",
		releaseHandler.GetArtistReleases,
	)

	// =========================
	// PUBLIC RELEASES
	// =========================

	mux.HandleFunc(
		"GET /api/v1/releases/{id}",
		releaseHandler.GetRelease,
	)

	// =========================
	// CREATE RELEASE
	// =========================

	mux.Handle(
		"POST /api/v1/releases",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						releaseHandler.CreateRelease,
					),
				),
			),
		),
	)

	// =========================
	// UPDATE RELEASE
	// =========================

	mux.Handle(
		"PUT /api/v1/releases/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						releaseHandler.UpdateRelease,
					),
				),
			),
		),
	)

	// =========================
	// DELETE RELEASE
	// =========================

	mux.Handle(
		"DELETE /api/v1/releases/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						releaseHandler.DeleteRelease,
					),
				),
			),
		),
	)

	// =========================
	// ADD TRACK TO RELEASE
	// =========================

	mux.Handle(
		"POST /api/v1/releases/{id}/tracks/{musicID}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						releaseHandler.AddTrack,
					),
				),
			),
		),
	)

	// =========================
	// REMOVE TRACK FROM RELEASE
	// =========================

	mux.Handle(
		"DELETE /api/v1/releases/{id}/tracks/{musicID}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						releaseHandler.RemoveTrack,
					),
				),
			),
		),
	)

	// =========================
	// PUBLIC ARTIST FOLLOW COUNT
	// =========================

	mux.HandleFunc(
		"GET /api/v1/artists/{id}/followers/count",
		artistFollowHandler.GetFollowerCount,
	)

	// =========================
	// ARTIST FOLLOW
	// =========================

	mux.Handle(
		"POST /api/v1/artists/{id}/follow",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					artistFollowHandler.Follow,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/artists/{id}/follow",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					artistFollowHandler.Unfollow,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/artists/{id}/follow",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					artistFollowHandler.GetStatus,
				),
			),
		),
	)

	// =========================
	// PUBLIC PLATFORM SETTINGS
	// =========================

	mux.HandleFunc(
		"GET /api/v1/platform/settings",
		platformSettingsHandler.GetPublicSettings,
	)

	mux.HandleFunc(
		"GET /api/v1/platform/mood-media",
		platformMoodMediaHandler.GetPublic,
	)

	// =========================
	// SUPER ADMIN PLATFORM SETTINGS
	// =========================

	mux.Handle(
		"PATCH /api/v1/admin/platform/settings",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					platformSettingsHandler.UpdateNameForAdmin,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/admin/platform/settings/logo",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					platformSettingsHandler.UpdateLogoForAdmin,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/admin/platform/settings/favicon",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					platformSettingsHandler.UpdateFaviconForAdmin,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/admin/platform/settings/favicon",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					platformSettingsHandler.ResetFaviconForAdmin,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/admin/platform/mood-media/video",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					platformMoodMediaHandler.UpdateVideoForAdmin,
				),
			),
		),
	)
	// =========================
	// HOME PROMOTIONS
	// =========================

	mux.HandleFunc(
		"GET /api/v1/home/promotions",
		homePromotionHandler.GetPublic,
	)

	mux.Handle(
		"GET /api/v1/admin/home-promotions",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					homePromotionHandler.ListAdmin,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/home-promotions/media",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					homePromotionHandler.CreateAdminWithMedia,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/home-promotions",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					homePromotionHandler.CreateAdmin,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/admin/home-promotions/{id}/active",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					homePromotionHandler.SetActiveAdmin,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/admin/home-promotions/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					homePromotionHandler.DeleteAdmin,
				),
			),
		),
	)

	// =========================
	// PUBLIC SEARCH
	// =========================

	mux.HandleFunc(
		"GET /api/v1/search",
		searchHandler.Search,
	)

	// =========================
	// PUBLIC DISCOVERY
	// =========================

	audiusDiscovery, err := handler.NewAudiusDiscovery(
		os.Getenv("AUDIUS_DISCOVERY_TRACKS"),
		os.Getenv("AUDIUS_API_KEY"),
	)
	if err != nil {
		log.Printf("Audius discovery disabled: %v", err)
	} else {
		mux.HandleFunc("GET /api/v1/discovery/audius", audiusDiscovery.List)
		mux.HandleFunc("GET /api/v1/discovery/audius/{id}/stream", audiusDiscovery.Stream)
	}

	mux.HandleFunc(
		"GET /api/v1/discover",
		discoveryHandler.Discover,
	)

	mux.HandleFunc(
		"GET /api/v1/discovery/hero-artists",
		discoveryHandler.HeroArtists,
	)

	mux.HandleFunc(
		"GET /api/v1/charts",
		chartsHandler.GetCharts,
	)

	// =========================
	// PUBLIC MOODS
	// =========================

	mux.HandleFunc(
		"GET /api/v1/moods",
		moodHandler.List,
	)

	mux.HandleFunc(
		"GET /api/v1/moods/{slug}",
		moodHandler.Tracks,
	)

	mux.Handle(
		"GET /api/v1/me/music/{id}/moods",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						moodHandler.GetOwnedTrackMoods,
					),
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/me/music/{id}/moods",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						moodHandler.UpdateOwnedTrackMoods,
					),
				),
			),
		),
	)

	// =========================
	// HOME RECOMMENDATIONS
	// =========================

	radioHandler := handler.NewRadioHandler(services.NewRadioService(recommendationRepo))
	mux.HandleFunc("GET /api/v1/music/{id}/radio", radioHandler.ForTrack)

	mux.HandleFunc(
		"GET /api/v1/recommendations",
		recommendationHandler.Popular,
	)

	mux.Handle(
		"GET /api/v1/me/recommendations",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					recommendationHandler.ForUser,
				),
			),
		),
	)

	// =========================
	// PUBLIC MUSIC
	// =========================

	mux.HandleFunc(
		"GET /api/v1/music",
		musicHandler.GetAllMusic,
	)

	mux.HandleFunc(
		"GET /api/v1/music/{id}",
		musicHandler.GetMusic,
	)

	// =========================
	// PUBLIC LYRICS
	// =========================

	mux.HandleFunc(
		"GET /api/v1/music/{id}/lyrics",
		lyricsHandler.GetLyrics,
	)

	// =========================
	// CREATE MUSIC
	// =========================

	mux.Handle(
		"POST /api/v1/music",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						musicHandler.CreateMusic,
					),
				),
			),
		),
	)

	// =========================
	// UPDATE MUSIC
	// =========================

	mux.Handle(
		"PUT /api/v1/music/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						musicHandler.UpdateMusic,
					),
				),
			),
		),
	)

	// =========================
	// PATCH MUSIC
	// =========================

	mux.Handle(
		"PATCH /api/v1/music/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						musicHandler.PatchMusic,
					),
				),
			),
		),
	)

	// =========================
	// DELETE MUSIC
	// =========================

	mux.Handle(
		"DELETE /api/v1/music/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						musicHandler.DeleteMusic,
					),
				),
			),
		),
	)

	// =========================
	// CREATE / UPDATE LYRICS
	// =========================

	mux.Handle(
		"PUT /api/v1/music/{id}/lyrics",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						lyricsHandler.UpsertLyrics,
					),
				),
			),
		),
	)

	// =========================
	// DELETE LYRICS
	// =========================

	mux.Handle(
		"DELETE /api/v1/music/{id}/lyrics",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				middleware.RequireArtist(
					artistRepo,
					http.HandlerFunc(
						lyricsHandler.DeleteLyrics,
					),
				),
			),
		),
	)

	// =========================
	// LIKE MUSIC
	// =========================

	mux.Handle(
		"POST /api/v1/music/{id}/like",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					musicHandler.LikeMusic,
				),
			),
		),
	)

	// =========================
	// UNLIKE MUSIC
	// =========================

	mux.Handle(
		"DELETE /api/v1/music/{id}/like",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					musicHandler.UnlikeMusic,
				),
			),
		),
	)

	// =========================
	// PLAYLISTS
	// =========================

	collaborationHandler := handler.NewPlaylistCollaborationHandler(services.NewPlaylistCollaborationService(playlistRepo))
	collaborationAuth := func(fn http.HandlerFunc) http.Handler {
		return middleware.JWTAuth(jwtService, middleware.RequireVerifiedUser(userRepo, fn))
	}
	partyHandler := handler.NewListeningPartyHandler(services.NewListeningPartyService(repository.NewListeningPartyRepository(playlistRepo.DB)))
	mux.Handle("POST /api/v1/listening-parties/{id}/social", collaborationAuth((&handler.PartySocialHandler{Repo: repository.NewListeningPartyRepository(playlistRepo.DB)}).Action))
	mux.Handle("POST /api/v1/listening-parties", collaborationAuth(partyHandler.Create))
	mux.Handle("POST /api/v1/listening-parties/join", collaborationAuth(partyHandler.Join))
	mux.Handle("GET /api/v1/listening-parties/{id}", collaborationAuth(partyHandler.Snapshot))
	mux.Handle("POST /api/v1/listening-parties/{id}/control", collaborationAuth(partyHandler.Control))
	mux.Handle("POST /api/v1/listening-parties/{id}/invite", collaborationAuth(partyHandler.Invite))
	mux.Handle("POST /api/v1/listening-parties/{id}/events", collaborationAuth(partyHandler.Event))
	mux.Handle("DELETE /api/v1/listening-parties/{id}/membership", collaborationAuth(partyHandler.Leave))
	mux.Handle("GET /api/v1/playlists/{id}/collaboration", collaborationAuth(collaborationHandler.State))
	mux.Handle("PUT /api/v1/playlists/{id}/collaboration", collaborationAuth(collaborationHandler.SetEnabled))
	mux.Handle("POST /api/v1/playlists/{id}/invite", collaborationAuth(collaborationHandler.Invite))
	mux.Handle("POST /api/v1/playlists/join", collaborationAuth(collaborationHandler.Join))
	mux.Handle("DELETE /api/v1/playlists/{id}/members/{userID}", collaborationAuth(collaborationHandler.Remove))
	mux.Handle("DELETE /api/v1/playlists/{id}/membership", collaborationAuth(collaborationHandler.Leave))

	mux.Handle(
		"POST /api/v1/playlists",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playlistHandler.CreatePlaylist,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/playlists",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playlistHandler.GetMyPlaylists,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/playlists/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playlistHandler.GetPlaylist,
				),
			),
		),
	)

	mux.Handle(
		"PUT /api/v1/playlists/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playlistHandler.UpdatePlaylist,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/playlists/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playlistHandler.DeletePlaylist,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/playlists/{id}/tracks/{musicID}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playlistHandler.AddTrack,
				),
			),
		),
	)

	mux.Handle(
		"DELETE /api/v1/playlists/{id}/tracks/{musicID}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playlistHandler.RemoveTrack,
				),
			),
		),
	)

	// =========================
	// PLAYBACK TRACKING
	// =========================
	//
	// Playback endpoints are for normal authenticated
	// listeners: JWT -> verified user -> handler. No
	// artist profile requirement.

	mux.Handle(
		"POST /api/v1/playback/sessions",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playbackHandler.CreateSession,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/playback/sessions/{session_id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playbackHandler.GetSession,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/playback/sessions/{session_id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playbackHandler.UpdateProgress,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/playback/sessions/{session_id}/complete",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playbackHandler.CompleteSession,
				),
			),
		),
	)

	// =========================
	// LISTENING HISTORY
	// =========================

	premium := &handler.PremiumHandler{Service: services.NewPremiumService(playlistRepo.DB)}
	paystackPremium := &handler.PaystackPremiumHandler{Service: premium.Service.Paystack, Premium: premium.Service}
	mux.HandleFunc("GET /premium", paystackPremium.Page)
	mux.HandleFunc("GET /api/v1/premium/paystack/config", paystackPremium.Config)
	mux.Handle("POST /api/v1/premium/paystack/checkout", collaborationAuth(paystackPremium.Initialize))
	mux.Handle("POST /api/v1/premium/paystack/verify", collaborationAuth(paystackPremium.Verify))
	mux.HandleFunc("POST /api/v1/premium/paystack/webhook", paystackPremium.Webhook)
	mux.Handle("GET /api/v1/premium/config", collaborationAuth(premium.Config))
	mux.Handle("GET /api/v1/me/premium", collaborationAuth(premium.Status))
	mux.Handle("POST /api/v1/me/premium/verify", collaborationAuth(premium.Verify))
	trivia := &handler.TriviaHandler{Repo: &repository.TriviaRepository{DB: playlistRepo.DB}}
	mux.Handle("POST /api/v1/trivia", collaborationAuth(trivia.Create))
	mux.Handle("POST /api/v1/trivia/join", collaborationAuth(trivia.Join))
	mux.Handle("GET /api/v1/trivia/{id}", collaborationAuth(trivia.State))
	mux.Handle("POST /api/v1/trivia/{id}/start", collaborationAuth(trivia.Start))
	mux.Handle("POST /api/v1/trivia/{id}/answer", collaborationAuth(trivia.Answer))
	artistAlerts := &handler.ArtistAlertsHandler{Repo: repository.NewArtistFollowRepository(playlistRepo.DB)}
	mux.Handle("GET /api/v1/me/artist-alerts", collaborationAuth(artistAlerts.Get))
	mux.Handle("POST /api/v1/me/artist-alerts/read", collaborationAuth(artistAlerts.Read))
	mux.Handle("PUT /api/v1/me/artist-alerts/preferences", collaborationAuth(artistAlerts.Preferences))
	mux.Handle("GET /api/v1/me/listening-recap", collaborationAuth((&handler.ListeningRecapHandler{Repo: playbackRepo}).Get))
	mux.Handle(
		"GET /api/v1/me/listening-history",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					playbackHandler.GetListeningHistory,
				),
			),
		),
	)

	// =========================
	// PODCAST PLAYBACK TRACKING
	// (Phase 4.1)
	//
	// Dedicated podcast playback endpoints. Podcast episode
	// ids must never be submitted to the music playback
	// session routes above.
	// =========================

	mux.Handle(
		"POST /api/v1/podcast-playback/sessions",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastPlaybackHandler.CreateSession,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/podcast-playback/sessions/{session_id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastPlaybackHandler.GetSession,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/podcast-playback/sessions/{session_id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastPlaybackHandler.UpdateProgress,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/podcast-playback/sessions/{session_id}/complete",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastPlaybackHandler.CompleteSession,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/podcast-listening-history",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastPlaybackHandler.GetPodcastListeningHistory,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/podcast-continue-listening",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastPlaybackHandler.GetContinueListening,
				),
			),
		),
	)

	// =========================
	// PODCAST LIVE (creator)
	// =========================
	//
	// Any verified user owning a podcast can host. No artist
	// role is required (unified user architecture).

	mux.Handle(
		"POST /api/v1/me/podcast-episodes/{id}/live/schedule",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.ScheduleLiveEpisode,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/podcast-episodes/{id}/live",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.GetLiveByEpisode,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/me/podcast-episodes/{id}/live/prepare",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.PrepareLiveNowEpisode,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/me/podcast-episodes/{id}/live/go-live-now",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.GoLiveNowEpisode,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/me/podcast-episodes/{id}/live/start",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.StartLiveEpisode,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/me/podcast-episodes/{id}/live/end",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.EndLiveEpisode,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/me/podcast-episodes/{id}/live/cancel",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.CancelLiveEpisode,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/podcast-live-sessions/{id}/host-token",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.GetHostToken,
				),
			),
		),
	)

	// Recording/replay handoff: publishing the finished
	// recording turns the ENDED episode into a normal
	// on-demand episode. Owner confirmation is required, so
	// this lives with the creator routes.
	mux.Handle(
		"POST /api/v1/me/podcast-live-sessions/{id}/publish-recording",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					podcastLiveHandler.PublishLiveRecording,
				),
			),
		),
	)

	// =========================
	// PODCAST LIVE (public)
	// =========================
	//
	// Discovery and listener tokens work without an account.
	// The listener-token route parses an optional Bearer
	// header itself so signed-in users get stable identities
	// while anonymous listeners stay fully anonymous.

	mux.HandleFunc(
		"POST /api/v1/podcast-live-sessions/{id}/listener-token",
		podcastLiveHandler.GetListenerToken,
	)

	mux.HandleFunc(
		"GET /api/v1/podcast-live/upcoming",
		podcastLiveHandler.ListUpcomingLive,
	)

	mux.HandleFunc(
		"GET /api/v1/podcast-live/current",
		podcastLiveHandler.ListCurrentlyLive,
	)

	mux.HandleFunc(
		"GET /api/v1/podcast-live/{id}",
		podcastLiveHandler.GetPublicLive,
	)

	// =========================
	// ADMIN REELS
	// =========================

	mux.Handle(
		"GET /api/v1/admin/reels/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReelHandler.GetReel,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/reels/{id}/approve",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReelHandler.Approve,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/reels/{id}/reject",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReelHandler.Reject,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/reels/{id}/block",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReelHandler.Block,
				),
			),
		),
	)

	// =========================
	// ADMIN (Phase 4.3)
	// =========================
	//
	// Every admin route re-reads the caller's account row in
	// RequireAdmin / RequireSuperAdmin: the platform role lives
	// only in the database (never in the JWT), so role changes and
	// suspensions take effect immediately. A normal user calling
	// these endpoints receives 403; a missing or invalid token
	// receives 401 from JWTAuth before the role check runs.

	mux.Handle(
		"GET /api/v1/admin/overview",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminHandler.GetOverview,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/users",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminHandler.ListUsers,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/users/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminHandler.GetUserDetail,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/users/{id}/suspend",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminHandler.SuspendUser,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/users/{id}/restore",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminHandler.RestoreUser,
				),
			),
		),
	)

	// Role changes are the highest-privilege operation: SUPER_ADMIN
	// only, and never on the caller's own account.
	mux.Handle(
		"POST /api/v1/admin/users/{id}/role",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminHandler.SetUserRole,
				),
			),
		),
	)

	// Permanent user deletion: SUPER_ADMIN only, and never on the caller's own account.
	mux.Handle(
		"DELETE /api/v1/admin/users/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminHandler.DeleteUser,
				),
			),
		),
	)

	mux.Handle("DELETE /api/v1/admin/music/{id}",
		middleware.JWTAuth(jwtService,
			middleware.RequireSuperAdmin(userRepo, http.HandlerFunc(musicHandler.DeleteAdminMusic))))
	mux.Handle("GET /api/v1/me/music",
		middleware.JWTAuth(jwtService,
			middleware.RequireVerifiedUser(userRepo,
				middleware.RequireArtist(artistRepo, http.HandlerFunc(musicHandler.GetMyMusic)))))

	// Content moderation (Phase 4.3C): every listing shows hidden
	// content too; hide/restore is reversible and never deletes the
	// row or its media.
	mux.Handle(
		"GET /api/v1/admin/music",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.ListAdminTracks,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/music/{id}/hide",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.HideAdminTrack,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/music/{id}/restore",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.RestoreAdminTrack,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/releases",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.ListAdminReleases,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/releases/{id}/hide",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.HideAdminRelease,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/releases/{id}/restore",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.RestoreAdminRelease,
				),
			),
		),
	)

	mux.Handle(
		"PATCH /api/v1/admin/catalog/artists/{artistID}/media",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.UpdateArtistMedia,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/catalog/imports",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.CreateCatalogImport,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/catalog/imports/{importID}/execute",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.ExecuteCatalogImport,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/catalog/imports/{importID}/package",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.UploadCatalogImportPackage,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/catalog/releases",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.CreateRelease,
				),
			),
		),
	)

	mux.Handle(
		"PUT /api/v1/admin/catalog/releases/{releaseID}/artwork",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.UpdateReleaseArtwork,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/catalog/releases/{releaseID}/tracks",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.CreateTrack,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/catalog/releases/{releaseID}/validation",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.ValidateRelease,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/catalog/releases/{releaseID}/publish",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireSuperAdmin(
				userRepo,
				http.HandlerFunc(
					adminCatalogHandler.PublishRelease,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/artists",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.ListAdminArtists,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/artists/{id}/hide",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.HideAdminArtist,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/artists/{id}/restore",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.RestoreAdminArtist,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/podcasts",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.ListAdminPodcasts,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/podcasts/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.GetAdminPodcast,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/podcasts/{id}/hide",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.HideAdminPodcast,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/podcasts/{id}/restore",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.RestoreAdminPodcast,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/podcast-episodes/{id}/hide",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.HideAdminEpisode,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/podcast-episodes/{id}/restore",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminModerationHandler.RestoreAdminEpisode,
				),
			),
		),
	)

	// Live moderation (Phase 4.3D): visibility over every
	// scheduled, live, and recently-ended broadcast, plus a secure
	// force-end. The provider abstraction cannot terminate the
	// LiveKit room itself; force-end keeps the database — the
	// source of truth — consistent and token minting stops.
	mux.Handle(
		"GET /api/v1/admin/live",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminLiveHandler.ListAdminLiveSessions,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/live/{id}/force-end",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminLiveHandler.ForceEndAdminLiveSession,
				),
			),
		),
	)

	// Reports (Phase 4.3E): users file reports against real
	// targets; the moderation queue walks each report through
	// OPEN -> UNDER_REVIEW -> RESOLVED | DISMISSED.
	mux.Handle(
		"POST /api/v1/me/reports",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					reportHandler.CreateReport,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/reports",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReportHandler.ListAdminReports,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/reports/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReportHandler.GetAdminReport,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/reports/{id}/review",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReportHandler.ReviewAdminReport,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/reports/{id}/resolve",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReportHandler.ResolveAdminReport,
				),
			),
		),
	)

	mux.Handle(
		"POST /api/v1/admin/reports/{id}/dismiss",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminReportHandler.DismissAdminReport,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/admin/audit-log",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireAdmin(
				userRepo,
				http.HandlerFunc(
					adminAuditHandler.ListAdminAuditEntries,
				),
			),
		),
	)

	// =========================
	// CREATOR ANALYTICS
	//
	// Every route scopes its queries to the authenticated
	// user's own content: ownership is enforced inside the
	// repository SQL (artists.user_id, podcasts.owner_user_id,
	// or host_user_id), never by the caller.
	// =========================

	mux.Handle(
		"GET /api/v1/me/analytics/overview",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					creatorAnalyticsHandler.GetOverview,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/analytics/music",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					creatorAnalyticsHandler.GetMusicAnalytics,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/analytics/tracks/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					creatorAnalyticsHandler.GetTrackDetail,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/analytics/releases/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					creatorAnalyticsHandler.GetReleaseDetail,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/analytics/podcasts",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					creatorAnalyticsHandler.GetPodcastAnalytics,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/analytics/podcast-episodes/{id}",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					creatorAnalyticsHandler.GetEpisodeDetail,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/analytics/live",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					creatorAnalyticsHandler.GetLiveAnalytics,
				),
			),
		),
	)

	mux.Handle(
		"GET /api/v1/me/analytics/audience",
		middleware.JWTAuth(
			jwtService,
			middleware.RequireVerifiedUser(
				userRepo,
				http.HandlerFunc(
					creatorAnalyticsHandler.GetAudienceAnalytics,
				),
			),
		),
	)

	// =========================
	// LEGACY PUBLIC MUSIC
	// =========================

	mux.HandleFunc(
		"GET /music",
		musicHandler.GetAllMusic,
	)

	mux.HandleFunc(
		"GET /music/{id}",
		musicHandler.GetMusic,
	)

	// =========================
	// SALEMX ADS (MILESTONE 02)
	// =========================

	advertiserRepo := repository.NewAdvertiserRepository(db.Pool)
	adPlanRepo := repository.NewAdvertisingPlanRepository(db.Pool)
	adPlacementRepo := repository.NewAdPlacementRepository(db.Pool)
	adCampaignRepo := repository.NewAdCampaignRepository(db.Pool)
	adCreativeRepo := repository.NewAdCreativeRepository(db.Pool)
	adPaymentRepo := repository.NewAdPaymentRepository(db.Pool)

	adsService := services.NewAdsServiceWithStorage(
		advertiserRepo,
		adPlanRepo,
		adPlacementRepo,
		adCampaignRepo,
		adCreativeRepo,
		adPaymentRepo,
		mediaStorage,
	)

	paystackAdsService := services.NewPaystackAdsService(
		db.Pool,
		advertiserRepo,
		adCampaignRepo,
		adPlanRepo,
		adPaymentRepo,
		adCreativeRepo,
		adPlacementRepo,
	)
	paystackPremium.AdsService = paystackAdsService
	mux.HandleFunc("POST /api/v1/paystack/webhook", paystackPremium.Webhook)

	adsHandler := handler.NewAdsHandler(adsService)
	adsPaymentHandler := handler.NewAdsPaymentHandler(paystackAdsService)

	adDeliveryRepo := repository.NewAdDeliveryRepository(db.Pool)
	adDeliveryService := services.NewAdDeliveryService(adDeliveryRepo)
	adDeliveryHandler := handler.NewAdDeliveryHandler(adDeliveryService)

	adminAdsRepo := repository.NewAdminAdsRepository(db.Pool)
	adminAdsService := services.NewAdminAdsService(adminAdsRepo, adPlanRepo, adPlacementRepo)
	adminAdsHandler := handler.NewAdminAdsHandler(adminAdsService)

	adminAdsAuth := func(fn http.HandlerFunc) http.Handler {
		return middleware.JWTAuth(jwtService, middleware.RequireAdmin(userRepo, fn))
	}

	adsAuth := func(fn http.HandlerFunc) http.Handler {
		return middleware.JWTAuth(jwtService, middleware.RequireVerifiedUser(userRepo, fn))
	}

	// Public Ad Delivery & Measurement
	mux.Handle("GET /api/v1/ads/delivery", middleware.OptionalJWTAuth(jwtService, http.HandlerFunc(adDeliveryHandler.GetDelivery)))
	mux.Handle("POST /api/v1/ads/events", middleware.OptionalJWTAuth(jwtService, http.HandlerFunc(adDeliveryHandler.RecordEvent)))

	// Advertisers
	mux.Handle("POST /api/v1/ads/advertisers", adsAuth(adsHandler.RegisterAdvertiser))
	mux.Handle("GET /api/v1/ads/advertisers/me", adsAuth(adsHandler.GetMyAdvertiser))

	// Plans & Placements
	mux.HandleFunc("GET /api/v1/ads/plans", adsHandler.ListPlans)
	mux.HandleFunc("GET /api/v1/ads/placements", adsHandler.ListPlacements)

	// Campaigns
	mux.Handle("POST /api/v1/ads/campaigns", adsAuth(adsHandler.CreateCampaign))
	mux.Handle("GET /api/v1/ads/campaigns", adsAuth(adsHandler.ListMyCampaigns))
	mux.Handle("GET /api/v1/ads/campaigns/{id}", adsAuth(adsHandler.GetMyCampaign))
	mux.Handle("PATCH /api/v1/ads/campaigns/{id}", adsAuth(adsHandler.UpdateCampaign))
	mux.Handle("DELETE /api/v1/ads/campaigns/{id}", adsAuth(adsHandler.DeleteCampaign))
	mux.Handle("POST /api/v1/ads/campaigns/{id}/submit", adsAuth(adsHandler.SubmitCampaign))
	mux.Handle("POST /api/v1/ads/campaigns/{id}/activate", adsAuth(adsHandler.ActivateCampaign))
	mux.Handle("GET /api/v1/ads/campaigns/{id}/compatibility", adsAuth(adsHandler.GetCampaignCompatibility))

	// Advertiser Campaign Route Aliases (guarantee route consistency with /advertiser/ paths)
	mux.Handle("POST /api/v1/advertiser/campaigns", adsAuth(adsHandler.CreateCampaign))
	mux.Handle("GET /api/v1/advertiser/campaigns", adsAuth(adsHandler.ListMyCampaigns))
	mux.Handle("GET /api/v1/advertiser/campaigns/{id}", adsAuth(adsHandler.GetMyCampaign))
	mux.Handle("PATCH /api/v1/advertiser/campaigns/{id}", adsAuth(adsHandler.UpdateCampaign))
	mux.Handle("DELETE /api/v1/advertiser/campaigns/{id}", adsAuth(adsHandler.DeleteCampaign))
	mux.Handle("POST /api/v1/advertiser/campaigns/{id}/submit", adsAuth(adsHandler.SubmitCampaign))
	mux.Handle("POST /api/v1/advertiser/campaigns/{id}/activate", adsAuth(adsHandler.ActivateCampaign))
	mux.Handle("GET /api/v1/advertiser/campaigns/{id}/compatibility", adsAuth(adsHandler.GetCampaignCompatibility))

	// Creatives
	mux.Handle("POST /api/v1/ads/campaigns/{id}/creatives", adsAuth(adsHandler.AddCreative))
	mux.Handle("POST /api/v1/ads/campaigns/{id}/creatives/upload", adsAuth(adsHandler.UploadCreative))
	mux.Handle("GET /api/v1/ads/campaigns/{id}/creatives", adsAuth(adsHandler.ListCreatives))
	mux.Handle("DELETE /api/v1/ads/campaigns/{id}/creatives/{creative_id}", adsAuth(adsHandler.DeleteCreative))

	// Payments & Billing
	mux.Handle("POST /api/v1/ads/campaigns/{id}/checkout", adsAuth(adsPaymentHandler.InitializeCheckout))
	mux.Handle("POST /api/v1/ads/payments/verify", adsAuth(adsPaymentHandler.VerifyPayment))
	mux.Handle("GET /api/v1/ads/campaigns/{id}/funding", adsAuth(adsPaymentHandler.GetCampaignFunding))
	mux.HandleFunc("POST /api/v1/ads/payments/paystack/webhook", adsPaymentHandler.PaystackWebhook)
	mux.Handle("GET /api/v1/ads/campaigns/{id}/payments", adsAuth(adsHandler.ListCampaignPayments))
	mux.Handle("GET /api/v1/ads/payments", adsAuth(adsHandler.ListMyPayments))

	// Admin Advertising Management
	mux.Handle("GET /api/v1/admin/advertising/overview", adminAdsAuth(adminAdsHandler.GetOverview))

	mux.Handle("GET /api/v1/admin/advertising/plans", adminAdsAuth(adminAdsHandler.ListPlans))
	mux.Handle("POST /api/v1/admin/advertising/plans", adminAdsAuth(adminAdsHandler.CreatePlan))
	mux.Handle("GET /api/v1/admin/advertising/plans/{id}", adminAdsAuth(adminAdsHandler.GetPlan))
	mux.Handle("PATCH /api/v1/admin/advertising/plans/{id}", adminAdsAuth(adminAdsHandler.UpdatePlan))
	mux.Handle("POST /api/v1/admin/advertising/plans/{id}/activate", adminAdsAuth(adminAdsHandler.ActivatePlan))
	mux.Handle("POST /api/v1/admin/advertising/plans/{id}/deactivate", adminAdsAuth(adminAdsHandler.DeactivatePlan))
	mux.Handle("DELETE /api/v1/admin/advertising/plans/{id}", adminAdsAuth(adminAdsHandler.DeletePlan))

	mux.Handle("GET /api/v1/admin/advertising/campaigns", adminAdsAuth(adminAdsHandler.ListCampaigns))
	mux.Handle("POST /api/v1/admin/advertising/campaigns/{id}/approve", adminAdsAuth(adminAdsHandler.ApproveCampaign))
	mux.Handle("POST /api/v1/admin/advertising/campaigns/{id}/reject", adminAdsAuth(adminAdsHandler.RejectCampaign))
	mux.Handle("POST /api/v1/admin/advertising/campaigns/{id}/pause", adminAdsAuth(adminAdsHandler.PauseCampaign))

	mux.Handle("GET /api/v1/admin/advertising/creatives", adminAdsAuth(adminAdsHandler.ListCreatives))
	mux.Handle("POST /api/v1/admin/advertising/creatives/{id}/approve", adminAdsAuth(adminAdsHandler.ApproveCreative))
	mux.Handle("POST /api/v1/admin/advertising/creatives/{id}/reject", adminAdsAuth(adminAdsHandler.RejectCreative))

	mux.Handle("GET /api/v1/admin/advertising/placements", adminAdsAuth(adminAdsHandler.ListPlacements))
	mux.Handle("PATCH /api/v1/admin/advertising/placements/{id}", adminAdsAuth(adminAdsHandler.TogglePlacement))

	mux.Handle("GET /api/v1/admin/advertising/payments", adminAdsAuth(adminAdsHandler.ListPayments))

	// =========================
	// CORS
	// =========================

	corsConfig :=
		middleware.CORSConfig{
			AllowedOrigins: cfg.CORSAllowedOrigins,

			AllowedMethods: []string{
				http.MethodGet,
				http.MethodPost,
				http.MethodPut,
				http.MethodPatch,
				http.MethodDelete,
				http.MethodOptions,
			},

			AllowedHeaders: []string{
				"Authorization",
				"Content-Type",
				"X-Request-ID",
			},
		}

	// =========================
	// GLOBAL MIDDLEWARE
	// =========================

	var rootHandler http.Handler = mux

	rootHandler = middleware.CORS(
		corsConfig,
		rootHandler,
	)

	rootHandler =
		middleware.RequestLogger(
			rootHandler,
		)

	// =========================
	// HTTP SERVER
	// =========================

	server := &http.Server{
		Addr: ":" + cfg.Port,

		Handler: rootHandler,

		ReadTimeout: cfg.ReadTimeout,

		WriteTimeout: cfg.WriteTimeout,

		IdleTimeout: cfg.IdleTimeout,
	}

	// =========================
	// START SERVER
	// =========================

	serverErrors := make(
		chan error,
		1,
	)

	go func() {
		log.Printf(
			"music API listening on port %s",
			cfg.Port,
		)

		serverErrors <- server.ListenAndServe()
	}()

	// =========================
	// SHUTDOWN
	// =========================

	shutdownSignals := make(
		chan os.Signal,
		1,
	)

	signal.Notify(
		shutdownSignals,
		syscall.SIGINT,
		syscall.SIGTERM,
	)

	select {
	case err := <-serverErrors:
		if err != nil &&
			!errors.Is(
				err,
				http.ErrServerClosed,
			) {

			log.Fatalf(
				"server error: %v",
				err,
			)
		}

	case sig := <-shutdownSignals:
		log.Printf(
			"shutdown signal received: %s",
			sig,
		)

		shutdownCtx, cancel :=
			context.WithTimeout(
				context.Background(),
				cfg.ShutdownTimeout,
			)
		defer cancel()

		if err :=
			server.Shutdown(
				shutdownCtx,
			); err != nil {

			log.Printf(
				"graceful shutdown failed: %v",
				err,
			)

			if closeErr :=
				server.Close(); closeErr != nil {

				log.Printf(
					"forced server close failed: %v",
					closeErr,
				)
			}
		}
	}

	time.Sleep(
		100 * time.Millisecond,
	)

	log.Println(
		"music API stopped",
	)
}
