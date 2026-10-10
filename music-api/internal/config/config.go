package config

import (
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	DatabaseURL string
	JWTSecret   string
	Port        string

	BrevoAPIKey   string
	EmailFrom     string
	EmailFromName string
	FrontendURL   string

	// Live audio provider (LiveKit). Optional: when unset,
	// the live token endpoints return a controlled 503
	// instead of minting tokens. Scheduling and state
	// management work without a provider.
	LiveKitURL       string
	LiveKitAPIKey    string
	LiveKitAPISecret string

	CORSAllowedOrigins []string

	ReadTimeout     time.Duration
	WriteTimeout    time.Duration
	IdleTimeout     time.Duration
	ShutdownTimeout time.Duration

	MaxJSONBodyBytes   int64
	MaxUploadBodyBytes int64

	// MaxCatalogPackageBytes is the maximum compressed ZIP request size
	// accepted by professional bulk catalog ingestion. ZIP preflight applies
	// separate limits to individual and total uncompressed contents.
	MaxCatalogPackageBytes int64

	// PrivateObjectStorage* configures optional private S3-compatible object
	// storage for unreleased bulk catalog packages.
	//
	// Leaving these values empty keeps the rest of the application usable;
	// only bulk package staging is unavailable.
	PrivateObjectStorageEndpoint        string
	PrivateObjectStorageRegion          string
	PrivateObjectStorageBucket          string
	PrivateObjectStorageAccessKeyID     string
	PrivateObjectStorageSecretAccessKey string
	PrivateObjectStorageUsePathStyle    bool

	// Cloudflare R2 media storage configuration for SalemX media assets.
	R2AccountID       string
	R2AccessKeyID     string
	R2SecretAccessKey string
	R2BucketName      string
	R2Endpoint        string
	R2PublicURL       string
	R2Region          string
}

func Load() (*Config, error) {
	cfg := &Config{
		DatabaseURL: strings.TrimSpace(
			os.Getenv("DATABASE_URL"),
		),

		JWTSecret: strings.TrimSpace(
			os.Getenv("JWT_SECRET"),
		),

		Port: getEnv(
			"PORT",
			"7000",
		),

		BrevoAPIKey: strings.TrimSpace(
			os.Getenv("BREVO_API_KEY"),
		),

		EmailFrom: strings.TrimSpace(
			os.Getenv("EMAIL_FROM"),
		),

		EmailFromName: getEnv(
			"EMAIL_FROM_NAME",
			"SalemX",
		),

		FrontendURL: strings.TrimSpace(
			os.Getenv("FRONTEND_URL"),
		),

		LiveKitURL: strings.TrimSpace(
			os.Getenv("LIVEKIT_URL"),
		),

		LiveKitAPIKey: strings.TrimSpace(
			os.Getenv("LIVEKIT_API_KEY"),
		),

		LiveKitAPISecret: strings.TrimSpace(
			os.Getenv("LIVEKIT_API_SECRET"),
		),

		CORSAllowedOrigins: getCSVEnv(
			"CORS_ALLOWED_ORIGINS",
			"http://localhost:5173",
		),

		ReadTimeout: getDurationEnv(
			"HTTP_READ_TIMEOUT",
			15*time.Second,
		),

		WriteTimeout: getDurationEnv(
			"HTTP_WRITE_TIMEOUT",
			30*time.Second,
		),

		IdleTimeout: getDurationEnv(
			"HTTP_IDLE_TIMEOUT",
			60*time.Second,
		),

		ShutdownTimeout: getDurationEnv(
			"SHUTDOWN_TIMEOUT",
			10*time.Second,
		),

		MaxJSONBodyBytes: getInt64Env(
			"MAX_JSON_BODY_BYTES",
			1<<20,
		),

		MaxUploadBodyBytes: getInt64Env(
			"MAX_UPLOAD_BODY_BYTES",
			50<<20,
		),

		MaxCatalogPackageBytes: getInt64Env(
			"MAX_CATALOG_PACKAGE_BYTES",
			2<<30,
		),

		PrivateObjectStorageEndpoint: strings.TrimSpace(
			os.Getenv("PRIVATE_OBJECT_STORAGE_ENDPOINT"),
		),

		PrivateObjectStorageRegion: strings.TrimSpace(
			os.Getenv("PRIVATE_OBJECT_STORAGE_REGION"),
		),

		PrivateObjectStorageBucket: strings.TrimSpace(
			os.Getenv("PRIVATE_OBJECT_STORAGE_BUCKET"),
		),

		PrivateObjectStorageAccessKeyID: strings.TrimSpace(
			os.Getenv("PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID"),
		),

		PrivateObjectStorageSecretAccessKey: strings.TrimSpace(
			os.Getenv("PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY"),
		),

		PrivateObjectStorageUsePathStyle: getBoolEnv(
			"PRIVATE_OBJECT_STORAGE_USE_PATH_STYLE",
			false,
		),

		R2AccountID: strings.TrimSpace(
			os.Getenv("R2_ACCOUNT_ID"),
		),

		R2AccessKeyID: strings.TrimSpace(
			os.Getenv("R2_ACCESS_KEY_ID"),
		),

		R2SecretAccessKey: strings.TrimSpace(
			os.Getenv("R2_SECRET_ACCESS_KEY"),
		),

		R2BucketName: strings.TrimSpace(
			os.Getenv("R2_BUCKET_NAME"),
		),

		R2Endpoint: strings.TrimSpace(
			os.Getenv("R2_ENDPOINT"),
		),

		R2PublicURL: strings.TrimRight(
			strings.TrimSpace(os.Getenv("R2_PUBLIC_URL")),
			"/",
		),

		R2Region: getEnv(
			"R2_REGION",
			"auto",
		),
	}

	// Fallback credentials from private storage if R2-specific credentials are unset
	if cfg.R2AccessKeyID == "" && cfg.PrivateObjectStorageAccessKeyID != "" {
		cfg.R2AccessKeyID = cfg.PrivateObjectStorageAccessKeyID
	}
	if cfg.R2SecretAccessKey == "" && cfg.PrivateObjectStorageSecretAccessKey != "" {
		cfg.R2SecretAccessKey = cfg.PrivateObjectStorageSecretAccessKey
	}

	// Derive R2 endpoint from account ID if endpoint is not explicitly provided
	if cfg.R2Endpoint == "" && cfg.R2AccountID != "" {
		cfg.R2Endpoint = fmt.Sprintf(
			"https://%s.r2.cloudflarestorage.com",
			cfg.R2AccountID,
		)
	}

	// Derive R2 account ID from endpoint if account ID is not explicitly provided
	if cfg.R2AccountID == "" && cfg.R2Endpoint != "" {
		if u, err := url.Parse(cfg.R2Endpoint); err == nil {
			host := u.Hostname()
			if strings.HasSuffix(host, ".r2.cloudflarestorage.com") {
				cfg.R2AccountID = strings.TrimSuffix(host, ".r2.cloudflarestorage.com")
			}
		}
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf(
			"DATABASE_URL is not set",
		)
	}

	if cfg.JWTSecret == "" {
		return nil, fmt.Errorf(
			"JWT_SECRET is not set",
		)
	}

	liveKitValues := []string{
		cfg.LiveKitURL,
		cfg.LiveKitAPIKey,
		cfg.LiveKitAPISecret,
	}

	liveKitConfigured := 0
	for _, value := range liveKitValues {
		if value != "" {
			liveKitConfigured++
		}
	}

	if liveKitConfigured != 0 && liveKitConfigured != len(liveKitValues) {
		return nil, fmt.Errorf(
			"LiveKit configuration is incomplete: LIVEKIT_URL, " +
				"LIVEKIT_API_KEY, and LIVEKIT_API_SECRET must either all be set or all be unset",
		)
	}

	if liveKitConfigured == len(liveKitValues) {
		parsedLiveKitURL, err := url.Parse(cfg.LiveKitURL)
		if err != nil ||
			(parsedLiveKitURL.Scheme != "ws" && parsedLiveKitURL.Scheme != "wss") ||
			parsedLiveKitURL.Host == "" {
			return nil, fmt.Errorf(
				"LIVEKIT_URL must be an absolute ws:// or wss:// URL",
			)
		}
	}

	privateStorageValues := []string{
		cfg.PrivateObjectStorageEndpoint,
		cfg.PrivateObjectStorageRegion,
		cfg.PrivateObjectStorageBucket,
		cfg.PrivateObjectStorageAccessKeyID,
		cfg.PrivateObjectStorageSecretAccessKey,
	}

	privateStorageConfigured := 0

	for _, value := range privateStorageValues {
		if strings.TrimSpace(value) != "" {
			privateStorageConfigured++
		}
	}

	if privateStorageConfigured != 0 &&
		privateStorageConfigured != len(privateStorageValues) {
		return nil, fmt.Errorf(
			"private object storage configuration is incomplete: " +
				"PRIVATE_OBJECT_STORAGE_ENDPOINT, " +
				"PRIVATE_OBJECT_STORAGE_REGION, " +
				"PRIVATE_OBJECT_STORAGE_BUCKET, " +
				"PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID, and " +
				"PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY " +
				"must either all be set or all be unset",
		)
	}

	return cfg, nil
}

func getEnv(
	key string,
	fallback string,
) string {
	value := strings.TrimSpace(
		os.Getenv(key),
	)

	if value == "" {
		return fallback
	}

	return value
}

func getDurationEnv(
	key string,
	fallback time.Duration,
) time.Duration {
	value := strings.TrimSpace(
		os.Getenv(key),
	)

	if value == "" {
		return fallback
	}

	duration, err := time.ParseDuration(
		value,
	)
	if err != nil {
		return fallback
	}

	return duration
}

func getInt64Env(
	key string,
	fallback int64,
) int64 {
	value := strings.TrimSpace(
		os.Getenv(key),
	)

	if value == "" {
		return fallback
	}

	parsed, err := strconv.ParseInt(
		value,
		10,
		64,
	)
	if err != nil || parsed <= 0 {
		return fallback
	}

	return parsed
}

func getCSVEnv(
	key string,
	fallback string,
) []string {
	value := getEnv(
		key,
		fallback,
	)

	parts := strings.Split(
		value,
		",",
	)

	result := make(
		[]string,
		0,
		len(parts),
	)

	for _, part := range parts {
		part = strings.TrimSpace(
			part,
		)

		if part != "" {
			result = append(
				result,
				part,
			)
		}
	}

	return result
}

func getBoolEnv(
	key string,
	fallback bool,
) bool {
	value := strings.TrimSpace(
		os.Getenv(key),
	)

	if value == "" {
		return fallback
	}

	parsed, err := strconv.ParseBool(value)
	if err != nil {
		return fallback
	}

	return parsed
}

// R2Configured reports whether all required Cloudflare R2 media storage settings are present.
func (c *Config) R2Configured() bool {
	return strings.TrimSpace(c.R2Endpoint) != "" &&
		strings.TrimSpace(c.R2AccessKeyID) != "" &&
		strings.TrimSpace(c.R2SecretAccessKey) != "" &&
		strings.TrimSpace(c.R2BucketName) != "" &&
		strings.TrimSpace(c.R2PublicURL) != ""
}

// ValidateR2 validates Cloudflare R2 media storage configuration.
func (c *Config) ValidateR2() error {
	var missing []string
	if strings.TrimSpace(c.R2Endpoint) == "" && strings.TrimSpace(c.R2AccountID) == "" {
		missing = append(missing, "R2_ENDPOINT (or R2_ACCOUNT_ID)")
	}
	if strings.TrimSpace(c.R2AccessKeyID) == "" {
		missing = append(missing, "R2_ACCESS_KEY_ID")
	}
	if strings.TrimSpace(c.R2SecretAccessKey) == "" {
		missing = append(missing, "R2_SECRET_ACCESS_KEY")
	}
	if strings.TrimSpace(c.R2BucketName) == "" {
		missing = append(missing, "R2_BUCKET_NAME")
	}
	if strings.TrimSpace(c.R2PublicURL) == "" {
		missing = append(missing, "R2_PUBLIC_URL")
	}

	if len(missing) > 0 {
		return fmt.Errorf(
			"Cloudflare R2 media storage is not fully configured; missing required settings: %s",
			strings.Join(missing, ", "),
		)
	}

	return nil
}
