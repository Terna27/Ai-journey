package repository

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// validateDisposableTestDBConfig verifies that a test database URL points to a
// genuine disposable test fixture and strictly rejects shared/production databases
// or pooled connection intermediaries.
func validateDisposableTestDBConfig(rawURL string, appDBURL string) (*pgxpool.Config, error) {
	if strings.TrimSpace(rawURL) == "" {
		return nil, fmt.Errorf("empty database URL")
	}

	cfg, err := pgxpool.ParseConfig(rawURL)
	if err != nil {
		return nil, fmt.Errorf("invalid test database URL: %w", err)
	}

	host := strings.ToLower(cfg.ConnConfig.Host)
	database := strings.ToLower(cfg.ConnConfig.Database)

	// Guard 1: Reject any Neon cloud host or PgBouncer/connection pooler host.
	if strings.Contains(host, "neon.tech") || strings.Contains(host, "pooler") || strings.Contains(host, "render.com") {
		return nil, fmt.Errorf("SAFETY VIOLATION: test database URL points to a shared/pooled host (%s). Integration tests mutating schemas or session state must run against an isolated, disposable test database", cfg.ConnConfig.Host)
	}

	// Guard 2: Reject if it matches the application's configured DATABASE_URL.
	if strings.TrimSpace(appDBURL) != "" {
		if appCfg, err := pgxpool.ParseConfig(appDBURL); err == nil {
			if strings.EqualFold(appCfg.ConnConfig.Host, cfg.ConnConfig.Host) &&
				strings.EqualFold(appCfg.ConnConfig.Database, cfg.ConnConfig.Database) {
				return nil, fmt.Errorf("SAFETY VIOLATION: test database URL points to the application database (%s/%s). Integration tests require an isolated test database", cfg.ConnConfig.Host, cfg.ConnConfig.Database)
			}
		}
	}

	// Guard 3: Ensure the target is either local/container or explicitly marked as a test database.
	isLocal := host == "localhost" || host == "127.0.0.1" || host == "::1" || host == "postgres" || host == "db"
	isNamedTest := strings.Contains(database, "test") || strings.HasSuffix(database, "_test")
	if !isLocal && !isNamedTest {
		return nil, fmt.Errorf("SAFETY VIOLATION: database target (%s/%s) is neither a local container/host nor explicitly named with 'test'. Refusing to run DDL against potential non-test database", cfg.ConnConfig.Host, cfg.ConnConfig.Database)
	}

	return cfg, nil
}

// setupDisposableTestDB provides an isolated connection pool and dynamic schema
// on a verified, disposable test database.
func setupDisposableTestDB(t *testing.T) (*pgxpool.Pool, context.Context, string) {
	t.Helper()

	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		url = os.Getenv("AD_DELIVERY_TEST_DATABASE_URL")
	}
	if url == "" {
		url = os.Getenv("PARTY_TEST_DATABASE_URL")
	}

	if url == "" {
		t.Skip("skipping integration test: no disposable test database configured (set TEST_DATABASE_URL)")
	}

	appDBURL := os.Getenv("DATABASE_URL")
	if appDBURL == "" {
		if envBytes, err := os.ReadFile("../../.env"); err == nil {
			for _, line := range strings.Split(string(envBytes), "\n") {
				line = strings.TrimSpace(line)
				if strings.HasPrefix(line, "DATABASE_URL=") {
					appDBURL = strings.Trim(strings.TrimPrefix(line, "DATABASE_URL="), "\"'")
					break
				}
			}
		}
	}

	cfg, err := validateDisposableTestDBConfig(url, appDBURL)
	if err != nil {
		t.Fatal(err)
	}

	cfg.MaxConns = 1
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol

	ctx := context.Background()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatalf("failed to connect to disposable test database: %v", err)
	}

	schema := fmt.Sprintf("test_disp_%d", time.Now().UnixNano())

	t.Cleanup(func() {
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(cleanupCtx, fmt.Sprintf("SET search_path TO public; DROP SCHEMA IF EXISTS %s CASCADE; DISCARD ALL;", schema))
		pool.Close()
	})

	return pool, ctx, schema
}

func TestDisposableTestDBGuards(t *testing.T) {
	appURL := "postgres://user:pass@ep-steep-dawn-axnxbycx-pooler.c-4.us-east-2.aws.neon.tech/neondb"

	// 1. Neon pooler rejected
	_, err := validateDisposableTestDBConfig("postgres://user:pass@ep-steep-dawn-axnxbycx-pooler.c-4.us-east-2.aws.neon.tech/test_db", appURL)
	if err == nil || !strings.Contains(err.Error(), "SAFETY VIOLATION") {
		t.Fatalf("expected safety violation for Neon pooler, got %v", err)
	}

	// 2. Direct Neon rejected
	_, err = validateDisposableTestDBConfig("postgres://user:pass@ep-steep-dawn-axnxbycx.c-4.us-east-2.aws.neon.tech/test_db", appURL)
	if err == nil || !strings.Contains(err.Error(), "SAFETY VIOLATION") {
		t.Fatalf("expected safety violation for direct Neon, got %v", err)
	}

	// 3. Same as app DB rejected
	_, err = validateDisposableTestDBConfig(appURL, appURL)
	if err == nil || !strings.Contains(err.Error(), "SAFETY VIOLATION") {
		t.Fatalf("expected safety violation for matching app DB, got %v", err)
	}

	// 4. Remote non-test DB rejected
	_, err = validateDisposableTestDBConfig("postgres://user:pass@production-db.internal/main_db", "")
	if err == nil || !strings.Contains(err.Error(), "SAFETY VIOLATION") {
		t.Fatalf("expected safety violation for non-local non-test DB, got %v", err)
	}

	// 5. Localhost test DB accepted
	cfg, err := validateDisposableTestDBConfig("postgres://postgres:postgres@localhost:5432/salemx_test", appURL)
	if err != nil {
		t.Fatalf("expected valid config for localhost test DB, got %v", err)
	}
	if cfg == nil {
		t.Fatal("expected non-nil config")
	}
}
