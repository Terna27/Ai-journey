package repository

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	// ErrEmptyDatabaseURL indicates the provided test database URL is empty or whitespace.
	ErrEmptyDatabaseURL = errors.New("test database URL is empty")
	// ErrMalformedDatabaseURL indicates parsing the connection string failed.
	ErrMalformedDatabaseURL = errors.New("malformed or unparseable test database URL")
	// ErrNonTestDatabaseName indicates the database name does not follow test naming conventions.
	ErrNonTestDatabaseName = errors.New("database name must end with '_test'")
	// ErrNonLocalDatabaseHost indicates the host is not an explicitly approved local test destination.
	ErrNonLocalDatabaseHost = errors.New("database host must be a local destination (localhost, 127.0.0.1, ::1, or local unix socket)")
	// ErrCloudProviderRejected indicates a cloud or hosted database provider domain was detected.
	ErrCloudProviderRejected = errors.New("hosted or cloud database provider is strictly prohibited for tests")
)

// ValidateTestDatabaseURL parses rawURL and enforces strict safety checks:
// 1. The URL must be non-empty and well-formed.
// 2. The host must be strictly local (localhost, 127.0.0.1, ::1, loopback IP, or local unix socket).
// 3. Hosted or cloud domains (e.g. Neon, AWS, GCP, Azure, Supabase) are strictly rejected.
// 4. Public and non-loopback network IPs are rejected.
// 5. The target database name must follow the explicit test naming convention (ending with '_test').
// 6. No credentials or full connection strings are returned in errors or logs.
//
// This function parses the configuration in memory and NEVER establishes a network connection.
func ValidateTestDatabaseURL(rawURL string) (*pgxpool.Config, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return nil, ErrEmptyDatabaseURL
	}

	config, err := pgxpool.ParseConfig(trimmed)
	if err != nil {
		return nil, ErrMalformedDatabaseURL
	}

	// 1. Validate Host Destination
	host := strings.TrimSpace(config.ConnConfig.Host)
	if host == "" {
		return nil, fmt.Errorf("%w: missing host", ErrNonLocalDatabaseHost)
	}

	lowerHost := strings.ToLower(host)

	// Explicit defense-in-depth rejection for cloud providers and poolers
	if strings.Contains(lowerHost, "neon.tech") ||
		strings.Contains(lowerHost, "amazonaws.com") ||
		strings.Contains(lowerHost, "supabase.co") ||
		strings.Contains(lowerHost, "cockroachlabs.cloud") ||
		strings.Contains(lowerHost, "azure.com") ||
		strings.Contains(lowerHost, "pooler") {
		return nil, fmt.Errorf("%w: host %q is a cloud or hosted database", ErrCloudProviderRejected, host)
	}

	// Unix domain socket paths (e.g. /var/run/postgresql, /tmp)
	isSocket := strings.HasPrefix(host, "/")

	if !isSocket {
		// Clean IPv6 brackets if present
		cleanHost := host
		if strings.HasPrefix(cleanHost, "[") && strings.HasSuffix(cleanHost, "]") {
			cleanHost = cleanHost[1 : len(cleanHost)-1]
		}

		// Check if host is an IP address
		ip := net.ParseIP(cleanHost)
		if ip != nil {
			if !ip.IsLoopback() {
				return nil, fmt.Errorf("%w: IP %s is not a loopback address", ErrNonLocalDatabaseHost, cleanHost)
			}
		} else {
			// Hostname validation: strictly local only
			if lowerHost != "localhost" && lowerHost != "localhost.localdomain" {
				return nil, fmt.Errorf("%w: hostname %q is not localhost", ErrNonLocalDatabaseHost, host)
			}
		}
	}

	// 2. Validate Database Name (must end with _test)
	dbName := strings.TrimSpace(config.ConnConfig.Database)
	if dbName == "" || (!strings.HasSuffix(dbName, "_test") && dbName != "test") {
		return nil, fmt.Errorf("%w: got %q", ErrNonTestDatabaseName, dbName)
	}

	return config, nil
}

// GenerateIsolatedTestSchemaName creates a unique schema name for test execution
// to avoid collisions with any other test run, process, or developer.
func GenerateIsolatedTestSchemaName() (string, error) {
	b := make([]byte, 4)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("failed to generate random schema suffix: %w", err)
	}
	return fmt.Sprintf("artist_alert_test_%d_%s", time.Now().Unix(), hex.EncodeToString(b)), nil
}
