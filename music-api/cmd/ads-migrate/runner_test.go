package main

import (
	"context"
	"errors"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// mockRow implements pgx.Row for unit testing.
type mockRow struct {
	scanFunc func(dest ...any) error
}

func (r *mockRow) Scan(dest ...any) error {
	if r.scanFunc != nil {
		return r.scanFunc(dest...)
	}
	return nil
}

// mockDBTx implements DBTx for unit testing.
type mockDBTx struct {
	execFunc       func(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	commitFunc     func(ctx context.Context) error
	rollbackFunc   func(ctx context.Context) error
	execCalls      []string
	commitCalled   bool
	rollbackCalled bool
}

func (m *mockDBTx) Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error) {
	m.execCalls = append(m.execCalls, sql)
	if m.execFunc != nil {
		return m.execFunc(ctx, sql, arguments...)
	}
	return pgconn.NewCommandTag("EXEC"), nil
}

func (m *mockDBTx) Commit(ctx context.Context) error {
	m.commitCalled = true
	if m.commitFunc != nil {
		return m.commitFunc(ctx)
	}
	return nil
}

func (m *mockDBTx) Rollback(ctx context.Context) error {
	m.rollbackCalled = true
	if m.rollbackFunc != nil {
		return m.rollbackFunc(ctx)
	}
	return nil
}

// mockDBConnection implements DBConnection for unit testing.
type mockDBConnection struct {
	execFunc     func(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	queryRowFunc func(ctx context.Context, sql string, args ...any) pgx.Row
	beginFunc    func(ctx context.Context) (DBTx, error)
	tx           *mockDBTx
}

func (m *mockDBConnection) Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error) {
	if m.execFunc != nil {
		return m.execFunc(ctx, sql, arguments...)
	}
	return pgconn.NewCommandTag("EXEC"), nil
}

func (m *mockDBConnection) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	return nil, nil
}

func (m *mockDBConnection) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	if m.queryRowFunc != nil {
		return m.queryRowFunc(ctx, sql, args...)
	}
	return &mockRow{}
}

func (m *mockDBConnection) Begin(ctx context.Context) (DBTx, error) {
	if m.beginFunc != nil {
		return m.beginFunc(ctx)
	}
	if m.tx == nil {
		m.tx = &mockDBTx{}
	}
	return m.tx, nil
}

// Helper to create a temp migrations folder with valid test migrations.
func createTestMigrationsDir(t *testing.T, upContent, downContent string) string {
	t.Helper()
	dir := t.TempDir()
	upPath := filepath.Join(dir, "0060_advertising_core.up.sql")
	downPath := filepath.Join(dir, "0060_advertising_core.down.sql")

	if err := os.WriteFile(upPath, []byte(upContent), 0644); err != nil {
		t.Fatalf("failed to write test up migration: %v", err)
	}
	if err := os.WriteFile(downPath, []byte(downContent), 0644); err != nil {
		t.Fatalf("failed to write test down migration: %v", err)
	}
	return dir
}

func TestSanitizeDatabaseURL(t *testing.T) {
	cases := []struct {
		input    string
		expected string
	}{
		{
			input:    "postgres://salemx_user:super_secret_pw@ep-cool-fog-123456.us-east-2.aws.neon.tech/salemx?sslmode=require",
			expected: "postgres://salemx_user:******@ep-cool-fog-123456.us-east-2.aws.neon.tech/salemx?sslmode=require",
		},
		{
			input:    "postgres://localhost:5432/salemx_dev",
			expected: "postgres://localhost:5432/salemx_dev",
		},
		{
			input:    "",
			expected: "",
		},
		{
			input:    "://invalid-url",
			expected: "<redacted-database-url>",
		},
	}

	for _, c := range cases {
		sanitized := SanitizeDatabaseURL(c.input)
		if sanitized != c.expected {
			t.Errorf("SanitizeDatabaseURL(%q) = %q, expected %q", c.input, sanitized, c.expected)
		}
		if strings.Contains(sanitized, "super_secret_pw") {
			t.Errorf("SanitizeDatabaseURL leaked raw password in: %q", sanitized)
		}
	}
}

func TestSanitizeError(t *testing.T) {
	rawURL := "postgres://salemx_admin:mypassword123@ep-cool-fog.neon.tech/salemx"
	rawErr := errors.New("connection failed: password authentication failed for user salemx_admin with password mypassword123")

	sanitized := SanitizeError(rawErr, rawURL)
	if strings.Contains(sanitized.Error(), "mypassword123") {
		t.Errorf("SanitizeError failed to redact password: %v", sanitized)
	}
	if !strings.Contains(sanitized.Error(), "******") {
		t.Errorf("SanitizeError did not replace password with asterisks: %v", sanitized)
	}

	if SanitizeError(nil, rawURL) != nil {
		t.Errorf("expected nil for nil error")
	}
}

func TestIsProductionDatabase(t *testing.T) {
	cases := []struct {
		dbURL    string
		appEnv   string
		expected bool
	}{
		{"postgres://user:pass@ep-cool-fog-123456.us-east-2.aws.neon.tech/salemx", "", true},
		{"postgres://user:pass@production-db.salemx.com/salemx", "", true},
		{"postgres://user:pass@mydb.rds.amazonaws.com/salemx", "", true},
		{"postgres://user:pass@serverless.cockroachlabs.cloud/salemx", "", true},
		{"postgres://user:pass@localhost:5432/salemx", "production", true},
		{"postgres://user:pass@localhost:5432/salemx", "prod", true},
		{"postgres://user:pass@localhost:5432/salemx_dev", "development", false},
		{"postgres://user:pass@127.0.0.1:5432/salemx_test", "test", false},
	}

	for _, c := range cases {
		os.Setenv("APP_ENV", c.appEnv)
		result := IsProductionDatabase(c.dbURL)
		if result != c.expected {
			t.Errorf("IsProductionDatabase(%q, APP_ENV=%q) = %v, expected %v",
				c.dbURL, c.appEnv, result, c.expected)
		}
	}
	os.Unsetenv("APP_ENV")
}

func TestCalculateChecksum(t *testing.T) {
	content1 := []byte("CREATE TABLE advertisers (id BIGSERIAL PRIMARY KEY);")
	content2 := []byte("CREATE TABLE advertisers (id BIGSERIAL PRIMARY KEY);")
	content3 := []byte("CREATE TABLE advertisers (id BIGSERIAL PRIMARY KEY, name TEXT);")

	hash1 := CalculateChecksum(content1)
	hash2 := CalculateChecksum(content2)
	hash3 := CalculateChecksum(content3)

	if hash1 != hash2 {
		t.Errorf("CalculateChecksum not deterministic: %s != %s", hash1, hash2)
	}
	if hash1 == hash3 {
		t.Errorf("CalculateChecksum failed to differentiate different content: %s == %s", hash1, hash3)
	}
	if len(hash1) != 64 {
		t.Errorf("expected 64 character hex string for SHA-256, got %d", len(hash1))
	}
}

func TestStripTransactionWrap(t *testing.T) {
	inputWithWrap := `BEGIN;

-- Initial comments
CREATE TABLE test_ads (id BIGINT);

COMMIT;`

	stripped := stripTransactionWrap(inputWithWrap)
	if strings.HasPrefix(strings.TrimSpace(stripped), "BEGIN;") {
		t.Errorf("stripTransactionWrap did not remove leading BEGIN;")
	}
	if strings.HasSuffix(strings.TrimSpace(stripped), "COMMIT;") {
		t.Errorf("stripTransactionWrap did not remove trailing COMMIT;")
	}
	if !strings.Contains(stripped, "CREATE TABLE test_ads") {
		t.Errorf("stripTransactionWrap dropped core SQL body: %s", stripped)
	}

	inputWithoutWrap := `CREATE TABLE test_ads (id BIGINT);`
	stripped2 := stripTransactionWrap(inputWithoutWrap)
	if strings.TrimSpace(stripped2) != inputWithoutWrap {
		t.Errorf("stripTransactionWrap modified unwrapped SQL: %s", stripped2)
	}
}

func TestParseCLIArgs(t *testing.T) {
	cfg, timeout, err := ParseCLIArgs([]string{})
	if err != nil {
		t.Fatalf("unexpected error parsing empty args: %v", err)
	}
	if cfg.Command != "status" {
		t.Errorf("expected default command 'status', got %q", cfg.Command)
	}
	if timeout != 60*time.Second {
		t.Errorf("expected default timeout 60s, got %v", timeout)
	}

	cfg, _, err = ParseCLIArgs([]string{"up", "--confirm=YES_APPLY_ADS_MIGRATION", "--dir=test_migrations"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.Command != "up" {
		t.Errorf("expected command 'up', got %q", cfg.Command)
	}
	if cfg.ConfirmProduction != "YES_APPLY_ADS_MIGRATION" {
		t.Errorf("expected confirm token, got %q", cfg.ConfirmProduction)
	}
	if cfg.MigrationsDir != "test_migrations" {
		t.Errorf("expected test_migrations, got %q", cfg.MigrationsDir)
	}

	cfg, _, err = ParseCLIArgs([]string{"--allow-rollback", "down"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.Command != "down" {
		t.Errorf("expected command 'down', got %q", cfg.Command)
	}
	if !cfg.AllowRollback {
		t.Errorf("expected AllowRollback true")
	}

	_, _, err = ParseCLIArgs([]string{"--help"})
	if err != flag.ErrHelp {
		t.Errorf("expected flag.ErrHelp, got %v", err)
	}
}

func TestRunner_Up_AdvisoryLockBusy(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "SELECT 1;", "SELECT 1;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	mockConn := &mockDBConnection{
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") {
				return &mockRow{
					scanFunc: func(dest ...any) error {
						*dest[0].(*bool) = false // lock cannot be acquired!
						return nil
					},
				}
			}
			return &mockRow{}
		},
	}

	err := runner.Up(context.Background(), mockConn)
	if !errors.Is(err, ErrAdvisoryLockBusy) {
		t.Fatalf("expected ErrAdvisoryLockBusy, got: %v", err)
	}
}

func TestRunner_Up_ProductionProtection(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "SELECT 1;", "SELECT 1;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://user:pass@ep-cool-fog-123456.us-east-2.aws.neon.tech/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	mockConn := &mockDBConnection{}

	err := runner.Up(context.Background(), mockConn)
	if !errors.Is(err, ErrProductionConfirmation) {
		t.Fatalf("expected ErrProductionConfirmation on production database without token, got: %v", err)
	}
}

func TestRunner_Up_AlreadyApplied_Idempotent(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "CREATE TABLE ads_test (id INT);", "DROP TABLE ads_test;")
	upBytes, _ := os.ReadFile(filepath.Join(tempDir, "0060_advertising_core.up.sql"))
	expectedChecksum := CalculateChecksum(upBytes)

	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	mockConn := &mockDBConnection{
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*string) = expectedChecksum
					*dest[1].(*string) = StatusApplied
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Up(context.Background(), mockConn)
	if err != nil {
		t.Fatalf("expected nil (idempotent no-op), got: %v", err)
	}
	if mockConn.tx != nil && len(mockConn.tx.execCalls) > 0 {
		t.Errorf("expected no SQL to be executed during idempotent up, but found %d calls", len(mockConn.tx.execCalls))
	}
}

func TestRunner_Up_ChecksumMismatch(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "CREATE TABLE ads_test_modified (id INT);", "DROP TABLE ads_test_modified;")

	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	mockConn := &mockDBConnection{
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*string) = "historical_checksum_that_was_modified"
					*dest[1].(*string) = StatusApplied
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Up(context.Background(), mockConn)
	if !errors.Is(err, ErrChecksumMismatch) {
		t.Fatalf("expected ErrChecksumMismatch, got: %v", err)
	}
}

func TestRunner_Up_ExecutionFailureRollback(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "INVALID SQL SYNTAX FAILS HERE;", "SELECT 1;")

	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	tx := &mockDBTx{
		execFunc: func(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error) {
			if strings.Contains(sql, "INVALID SQL") {
				return pgconn.CommandTag{}, errors.New("syntax error at or near INVALID")
			}
			return pgconn.NewCommandTag("EXEC"), nil
		},
	}

	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows // not applied yet
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = false
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Up(context.Background(), mockConn)
	if err == nil {
		t.Fatalf("expected error from invalid SQL execution, got nil")
	}
	if !tx.rollbackCalled {
		t.Errorf("expected tx.Rollback to be called when migration DDL fails")
	}
	if tx.commitCalled {
		t.Errorf("tx.Commit should NOT be called when migration DDL fails")
	}
}

func TestRunner_Up_Success(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "BEGIN;\nCREATE TABLE ad_campaigns (id BIGSERIAL PRIMARY KEY);\nCOMMIT;", "DROP TABLE ad_campaigns;")

	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = false
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Up(context.Background(), mockConn)
	if err != nil {
		t.Fatalf("expected successful migration up, got: %v", err)
	}
	if !tx.commitCalled {
		t.Errorf("expected tx.Commit to be called on successful migration")
	}

	var foundDDL, foundTrackingInsert bool
	for _, call := range tx.execCalls {
		if strings.Contains(call, "CREATE TABLE ad_campaigns") {
			foundDDL = true
			if strings.HasPrefix(strings.TrimSpace(call), "BEGIN;") {
				t.Errorf("DDL inside transaction should not contain leading BEGIN;")
			}
		}
		if strings.Contains(call, "INSERT INTO salemx_schema_migrations") {
			foundTrackingInsert = true
		}
		if strings.Contains(call, "DELETE FROM schema_migrations") {
			t.Errorf("unconditional DELETE FROM schema_migrations must never be called")
		}
	}
	if !foundDDL {
		t.Errorf("migration DDL was not executed")
	}
	if !foundTrackingInsert {
		t.Errorf("migration audit trail insert was not executed")
	}
}

// ============================================================================
// REGRESSION & MIGRATION HISTORY SAFETY TESTS
// ============================================================================

func TestRunner_Up_DirtyMigrationState(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "SELECT 1;", "SELECT 1;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true // table exists
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true // has dirty column
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 59 // migration 59 is dirty!
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Up(context.Background(), mockConn)
	if !errors.Is(err, ErrDirtyMigration) {
		t.Fatalf("expected ErrDirtyMigration when schema_migrations has dirty flag, got: %v", err)
	}
	if len(tx.execCalls) > 0 || tx.commitCalled {
		t.Errorf("no writes or commits should occur when dirty migration state is detected")
	}
}

func TestRunner_Down_DirtyMigrationState(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "SELECT 1;", "SELECT 1;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "down",
		AllowRollback: true,
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*string) = StatusApplied
					return nil
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 60 // dirty
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Down(context.Background(), mockConn)
	if !errors.Is(err, ErrDirtyMigration) {
		t.Fatalf("expected ErrDirtyMigration during rollback when dirty flag set, got: %v", err)
	}
	if len(tx.execCalls) > 0 || tx.commitCalled {
		t.Errorf("no writes or commits should occur during rollback on dirty state")
	}
}

func TestRunner_Up_UnexpectedSchemaVersion_Lower(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "SELECT 1;", "SELECT 1;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows // clean, not dirty
				}}
			}
			if strings.Contains(sql, "FROM schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 1  // rowCount = 1
					*dest[1].(*int64) = 45 // maxVersion = 45 (< 59, unexpected predecessor)
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Up(context.Background(), mockConn)
	if !errors.Is(err, ErrUnexpectedSchemaVersion) {
		t.Fatalf("expected ErrUnexpectedSchemaVersion when version is 45 (expected 59), got: %v", err)
	}
	if len(tx.execCalls) > 0 || tx.commitCalled {
		t.Errorf("no writes or commits should occur when unexpected schema version is encountered")
	}
}

func TestRunner_UnrelatedMigrationVersion_Preserved(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "CREATE TABLE ads_test (id INT);", "DROP TABLE ads_test;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "FROM schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 1  // 1 row
					*dest[1].(*int64) = 75 // unrelated higher version 75!
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	// 1. Up migration: must NOT touch version 75 in schema_migrations
	err := runner.Up(context.Background(), mockConn)
	if err != nil {
		t.Fatalf("expected Up to succeed, got: %v", err)
	}

	for _, call := range tx.execCalls {
		if strings.Contains(call, "UPDATE schema_migrations") || strings.Contains(call, "DELETE FROM schema_migrations") {
			t.Fatalf("unrelated schema_migrations record (version 75) must NOT be modified or deleted. Found SQL: %s", call)
		}
	}

	// 2. Down migration: must NOT touch version 75 in schema_migrations
	txDown := &mockDBTx{}
	runnerDown := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "down",
		AllowRollback: true,
	})
	mockConnDown := &mockDBConnection{
		tx: txDown,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*string) = StatusApplied
					return nil
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "FROM schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 1
					*dest[1].(*int64) = 75
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err = runnerDown.Down(context.Background(), mockConnDown)
	if err != nil {
		t.Fatalf("expected Down to succeed, got: %v", err)
	}
	for _, call := range txDown.execCalls {
		if strings.Contains(call, "UPDATE schema_migrations") || strings.Contains(call, "DELETE FROM schema_migrations") {
			t.Fatalf("unrelated schema_migrations record (version 75) must NOT be modified or deleted during rollback. Found SQL: %s", call)
		}
	}
}

func TestRunner_MultiRow_SchemaMigrations_Preserved(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "CREATE TABLE ads_test (id INT);", "DROP TABLE ads_test;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "FROM schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 59 // multi-row table with 59 existing records!
					*dest[1].(*int64) = 59
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	// 1. Up migration
	err := runner.Up(context.Background(), mockConn)
	if err != nil {
		t.Fatalf("expected Up to succeed, got: %v", err)
	}

	var foundInsert60, foundUnconditionalDelete bool
	for _, call := range tx.execCalls {
		if strings.Contains(call, "DELETE FROM schema_migrations;") || strings.TrimSpace(call) == "DELETE FROM schema_migrations" {
			foundUnconditionalDelete = true
		}
		if strings.Contains(call, "INSERT INTO schema_migrations") && strings.Contains(call, "ON CONFLICT (version) DO NOTHING") {
			foundInsert60 = true
		}
	}

	if foundUnconditionalDelete {
		t.Fatalf("CRITICAL: unconditional DELETE FROM schema_migrations was executed on multi-row migration history table!")
	}
	if !foundInsert60 {
		t.Errorf("expected version 60 to be inserted with ON CONFLICT DO NOTHING")
	}

	// 2. Down migration
	txDown := &mockDBTx{}
	runnerDown := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "down",
		AllowRollback: true,
	})
	mockConnDown := &mockDBConnection{
		tx: txDown,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*string) = StatusApplied
					return nil
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "FROM schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 60 // 60 rows
					*dest[1].(*int64) = 60
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err = runnerDown.Down(context.Background(), mockConnDown)
	if err != nil {
		t.Fatalf("expected Down to succeed, got: %v", err)
	}

	var foundTargetedDelete bool
	for _, call := range txDown.execCalls {
		if strings.Contains(call, "DELETE FROM schema_migrations WHERE version = $1") {
			foundTargetedDelete = true
		}
		if strings.Contains(call, "DELETE FROM schema_migrations;") || strings.TrimSpace(call) == "DELETE FROM schema_migrations" {
			t.Fatalf("CRITICAL: unconditional DELETE FROM schema_migrations was executed during rollback!")
		}
	}
	if !foundTargetedDelete {
		t.Errorf("expected targeted DELETE FROM schema_migrations WHERE version = $1")
	}
}

func TestRunner_SingleRow_GolangMigrate_AdvanceAndRevert(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "CREATE TABLE ads_test (id INT);", "DROP TABLE ads_test;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "up",
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT checksum, status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "FROM schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 1  // single row
					*dest[1].(*int64) = 59 // version 59
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	// 1. Up migration: updates 59 -> 60 without deleting
	err := runner.Up(context.Background(), mockConn)
	if err != nil {
		t.Fatalf("expected Up to succeed, got: %v", err)
	}

	var foundConditionalUpdate bool
	for _, call := range tx.execCalls {
		if strings.Contains(call, "UPDATE schema_migrations SET version = $1 WHERE version = $2 AND NOT dirty") {
			foundConditionalUpdate = true
		}
		if strings.Contains(call, "DELETE FROM schema_migrations") {
			t.Fatalf("DELETE must never be called on single-row advance")
		}
	}
	if !foundConditionalUpdate {
		t.Errorf("expected conditional UPDATE query to advance version from 59 to 60")
	}

	// 2. Down migration: updates 60 -> 59 without deleting
	txDown := &mockDBTx{}
	runnerDown := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "down",
		AllowRollback: true,
	})
	mockConnDown := &mockDBConnection{
		tx: txDown,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") || strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*string) = StatusApplied
					return nil
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "column_name = 'dirty'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "WHERE dirty = TRUE") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			if strings.Contains(sql, "FROM schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*int64) = 1  // single row
					*dest[1].(*int64) = 60 // version 60
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err = runnerDown.Down(context.Background(), mockConnDown)
	if err != nil {
		t.Fatalf("expected Down to succeed, got: %v", err)
	}

	var foundConditionalRevert bool
	for _, call := range txDown.execCalls {
		if strings.Contains(call, "UPDATE schema_migrations SET version = $1 WHERE version = $2 AND NOT dirty") {
			foundConditionalRevert = true
		}
		if strings.Contains(call, "DELETE FROM schema_migrations") {
			t.Fatalf("DELETE must never be called on single-row revert")
		}
	}
	if !foundConditionalRevert {
		t.Errorf("expected conditional UPDATE query to revert version from 60 to 59")
	}
}

func TestRunner_Down_Protection(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "SELECT 1;", "SELECT 1;")

	runnerDev := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "down",
		AllowRollback: false,
	})
	err := runnerDev.Down(context.Background(), &mockDBConnection{})
	if err == nil || !strings.Contains(err.Error(), "--allow-rollback") {
		t.Errorf("expected rollback protection error requiring --allow-rollback, got: %v", err)
	}

	runnerProd := NewRunner(Config{
		DatabaseURL:   "postgres://user:pass@ep-cool-fog-123456.us-east-2.aws.neon.tech/salemx",
		MigrationsDir: tempDir,
		Command:       "down",
		AllowRollback: true,
	})
	err = runnerProd.Down(context.Background(), &mockDBConnection{})
	if err == nil || !strings.Contains(err.Error(), "CRITICAL: rollback on production/remote database is blocked") {
		t.Errorf("expected production rollback protection error, got: %v", err)
	}
}

func TestRunner_Down_NotApplied(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "SELECT 1;", "SELECT 1;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "down",
		AllowRollback: true,
	})

	mockConn := &mockDBConnection{
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Down(context.Background(), mockConn)
	if !errors.Is(err, ErrNotApplied) {
		t.Fatalf("expected ErrNotApplied, got: %v", err)
	}
}

func TestRunner_Down_Success(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "CREATE TABLE ads_rollback_test (id INT);", "DROP TABLE ads_rollback_test;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "down",
		AllowRollback: true,
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "pg_try_advisory_lock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "pg_advisory_unlock") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT status FROM salemx_schema_migrations") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*string) = StatusApplied
					return nil
				}}
			}
			if strings.Contains(sql, "table_name = 'schema_migrations'") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = false
					return nil
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.Down(context.Background(), mockConn)
	if err != nil {
		t.Fatalf("expected successful rollback, got: %v", err)
	}
	if !tx.commitCalled {
		t.Errorf("expected tx.Commit to be called on successful rollback")
	}
	var foundDownDDL, foundTrackingUpdate bool
	for _, call := range tx.execCalls {
		if strings.Contains(call, "DROP TABLE ads_rollback_test") {
			foundDownDDL = true
		}
		if strings.Contains(call, "UPDATE salemx_schema_migrations") {
			foundTrackingUpdate = true
		}
	}
	if !foundDownDDL {
		t.Errorf("down migration DDL was not executed")
	}
	if !foundTrackingUpdate {
		t.Errorf("migration tracking status update was not executed")
	}
}

func TestRunner_DryRun_NoChanges(t *testing.T) {
	tempDir := createTestMigrationsDir(t, "CREATE TABLE ads_dryrun (id INT);", "DROP TABLE ads_dryrun;")
	runner := NewRunner(Config{
		DatabaseURL:   "postgres://localhost:5432/salemx",
		MigrationsDir: tempDir,
		Command:       "dry-run",
	})

	tx := &mockDBTx{}
	mockConn := &mockDBConnection{
		tx: tx,
		queryRowFunc: func(ctx context.Context, sql string, args ...any) pgx.Row {
			if strings.Contains(sql, "SELECT EXISTS") {
				return &mockRow{scanFunc: func(dest ...any) error {
					*dest[0].(*bool) = true
					return nil
				}}
			}
			if strings.Contains(sql, "SELECT version, name, checksum") {
				return &mockRow{scanFunc: func(dest ...any) error {
					return pgx.ErrNoRows
				}}
			}
			return &mockRow{}
		},
	}

	err := runner.DryRun(context.Background(), mockConn)
	if err != nil {
		t.Fatalf("expected dry-run to succeed, got: %v", err)
	}
	if len(tx.execCalls) > 0 || tx.commitCalled {
		t.Errorf("dry-run must NOT execute any transactional SQL or commit changes")
	}
}
