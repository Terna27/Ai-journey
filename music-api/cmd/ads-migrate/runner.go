package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	// AdvisoryLockKey is a dedicated 64-bit integer lock key ("SALEMXAD" in ASCII/hex: 0x53414c454d584144)
	AdvisoryLockKey int64 = 0x53414c454d584144

	// ProductionConfirmationToken must be explicitly provided to apply migrations to production
	ProductionConfirmationToken = "YES_APPLY_ADS_MIGRATION"

	// ProductionRollbackToken must be explicitly provided to roll back migrations in production
	ProductionRollbackToken = "YES_ROLLBACK_ADS_MIGRATION"

	MigrationVersion = 60
	MigrationName    = "0060_advertising_core"

	StatusApplied    = "applied"
	StatusRolledBack = "rolled_back"
)

var (
	ErrAdvisoryLockBusy        = errors.New("concurrent migration lock is held by another process; aborting")
	ErrProductionConfirmation  = errors.New("explicit confirmation required for production database")
	ErrChecksumMismatch        = errors.New("migration file checksum does not match recorded database checksum")
	ErrAlreadyApplied          = errors.New("migration is already applied")
	ErrNotApplied              = errors.New("migration has not been applied yet; nothing to roll back")
	ErrDirtyMigration          = errors.New("existing migration table schema_migrations is in a dirty state")
	ErrUnexpectedSchemaVersion = errors.New("unexpected schema version in schema_migrations")
)

// DBTx abstracts transaction operations for testing and connection wrapping.
type DBTx interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	Commit(ctx context.Context) error
	Rollback(ctx context.Context) error
}

// DBConnection abstracts pgx connection methods for easy mocking and testing.
type DBConnection interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Begin(ctx context.Context) (DBTx, error)
}

// PgxConnWrapper wraps *pgx.Conn to satisfy the DBConnection interface.
type PgxConnWrapper struct {
	*pgx.Conn
}

// Begin begins a transaction satisfying DBTx.
func (w *PgxConnWrapper) Begin(ctx context.Context) (DBTx, error) {
	return w.Conn.Begin(ctx)
}

// Config holds runner options and flags.
type Config struct {
	DatabaseURL             string
	MigrationsDir           string
	Command                 string
	ConfirmProduction       string
	ForceProductionRollback string
	AllowRollback           bool
}

// MigrationRecord represents a row in salemx_schema_migrations.
type MigrationRecord struct {
	Version         int64
	Name            string
	Checksum        string
	AppliedAt       time.Time
	ExecutionTimeMS int64
	Status          string
}

// StatusReport details the current migration and database state.
type StatusReport struct {
	DatabaseTarget      string
	IsProduction        bool
	TrackingTableExists bool
	CurrentVersion      int64
	AppliedRecord       *MigrationRecord
	DiskChecksum        string
	State               string
	DiskUpFileFound     bool
	DiskDownFileFound   bool
	CanApply            bool
	CanRollback         bool
}

// legacySchemaMigrationsInfo tracks the state of the existing schema_migrations table if present.
type legacySchemaMigrationsInfo struct {
	exists       bool
	hasDirtyCol  bool
	isDirty      bool
	dirtyVersion int64
	rowCount     int64
	maxVersion   int64
}

// inspectLegacySchemaMigrations inspects the legacy schema_migrations table without altering it.
func inspectLegacySchemaMigrations(ctx context.Context, conn DBConnection) (*legacySchemaMigrationsInfo, error) {
	info := &legacySchemaMigrationsInfo{}

	err := conn.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM information_schema.tables
			WHERE table_name = 'schema_migrations'
		)
	`).Scan(&info.exists)
	if err != nil {
		return nil, fmt.Errorf("failed to check schema_migrations existence: %w", err)
	}
	if !info.exists {
		return info, nil
	}

	err = conn.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM information_schema.columns 
			WHERE table_name = 'schema_migrations' AND column_name = 'dirty'
		)
	`).Scan(&info.hasDirtyCol)
	if err != nil {
		return nil, fmt.Errorf("failed to check dirty column in schema_migrations: %w", err)
	}

	if info.hasDirtyCol {
		var dirtyVer int64
		err = conn.QueryRow(ctx, `
			SELECT version FROM schema_migrations WHERE dirty = TRUE LIMIT 1
		`).Scan(&dirtyVer)
		if err == nil {
			info.isDirty = true
			info.dirtyVersion = dirtyVer
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("failed to query dirty status in schema_migrations: %w", err)
		}
	}

	err = conn.QueryRow(ctx, `
		SELECT COUNT(*), COALESCE(MAX(version), 0) FROM schema_migrations
	`).Scan(&info.rowCount, &info.maxVersion)
	if err != nil {
		return nil, fmt.Errorf("failed to query schema_migrations records: %w", err)
	}

	return info, nil
}

// SanitizeDatabaseURL removes passwords from connection strings to prevent log leakage.
func SanitizeDatabaseURL(rawURL string) string {
	if rawURL == "" {
		return ""
	}
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return "<redacted-database-url>"
	}
	if parsed.User != nil {
		if _, hasPass := parsed.User.Password(); hasPass {
			parsed.User = url.UserPassword(parsed.User.Username(), "REDACTED")
		}
	}
	res := parsed.String()
	res = strings.ReplaceAll(res, ":REDACTED@", ":******@")
	return res
}

// SanitizeError masks passwords or connection credentials in database error messages.
func SanitizeError(err error, rawURL string) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	if rawURL != "" {
		if parsed, parseErr := url.Parse(rawURL); parseErr == nil && parsed.User != nil {
			if pass, hasPass := parsed.User.Password(); hasPass && pass != "" {
				msg = strings.ReplaceAll(msg, pass, "******")
			}
		}
	}
	return errors.New(msg)
}

// IsProductionDatabase detects cloud/production databases via hostname or environment variables.
func IsProductionDatabase(dbURL string) bool {
	env := strings.ToLower(os.Getenv("APP_ENV"))
	if env == "production" || env == "prod" {
		return true
	}
	salemxEnv := strings.ToLower(os.Getenv("SALEMX_ENV"))
	if salemxEnv == "production" || salemxEnv == "prod" {
		return true
	}
	parsed, err := url.Parse(dbURL)
	if err == nil {
		host := strings.ToLower(parsed.Hostname())
		if strings.Contains(host, "neon.tech") ||
			strings.Contains(host, "prod") ||
			strings.Contains(host, "rds.amazonaws.com") ||
			strings.Contains(host, "cockroachlabs.cloud") {
			return true
		}
	}
	return false
}

// CalculateChecksum computes the SHA-256 hash of a file's byte contents.
func CalculateChecksum(content []byte) string {
	hash := sha256.Sum256(content)
	return hex.EncodeToString(hash[:])
}

// stripTransactionWrap strips leading BEGIN; and trailing COMMIT; so the SQL can be executed
// cleanly inside a driver-managed transaction without nested transaction errors or premature commits.
func stripTransactionWrap(sqlStr string) string {
	lines := strings.Split(sqlStr, "\n")
	startIdx := 0
	for i, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "--") {
			continue
		}
		upper := strings.ToUpper(trimmed)
		if upper == "BEGIN;" || upper == "BEGIN WORK;" || upper == "BEGIN TRANSACTION;" || upper == "BEGIN" {
			startIdx = i + 1
		}
		break
	}

	endIdx := len(lines)
	for i := len(lines) - 1; i >= startIdx; i-- {
		trimmed := strings.TrimSpace(lines[i])
		if trimmed == "" || strings.HasPrefix(trimmed, "--") {
			continue
		}
		upper := strings.ToUpper(trimmed)
		if upper == "COMMIT;" || upper == "COMMIT WORK;" || upper == "COMMIT TRANSACTION;" || upper == "COMMIT" {
			endIdx = i
		}
		break
	}

	return strings.Join(lines[startIdx:endIdx], "\n")
}

// resolveMigrationsDir locates the migrations directory from common relative paths.
func resolveMigrationsDir(dir string) string {
	candidates := []string{
		dir,
		"migrations",
		"../../migrations",
		"../migrations",
	}
	for _, c := range candidates {
		if c == "" {
			continue
		}
		if _, err := os.Stat(filepath.Join(c, "0060_advertising_core.up.sql")); err == nil {
			return c
		}
	}
	if dir != "" {
		return dir
	}
	return "migrations"
}

// EnsureTrackingTable creates the salemx_schema_migrations audit table if missing.
func EnsureTrackingTable(ctx context.Context, conn DBConnection) error {
	query := `
		CREATE TABLE IF NOT EXISTS salemx_schema_migrations (
			version BIGINT PRIMARY KEY,
			name TEXT NOT NULL,
			checksum TEXT NOT NULL,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			execution_time_ms BIGINT NOT NULL,
			status TEXT NOT NULL CHECK (status IN ('applied', 'rolled_back'))
		);
	`
	_, err := conn.Exec(ctx, query)
	return err
}

// AcquireAdvisoryLock attempts to acquire the Salemx Ads migration advisory lock.
func AcquireAdvisoryLock(ctx context.Context, conn DBConnection) (bool, error) {
	var acquired bool
	err := conn.QueryRow(ctx, `SELECT pg_try_advisory_lock($1)`, AdvisoryLockKey).Scan(&acquired)
	return acquired, err
}

// ReleaseAdvisoryLock releases the migration advisory lock.
func ReleaseAdvisoryLock(ctx context.Context, conn DBConnection) error {
	var released bool
	err := conn.QueryRow(ctx, `SELECT pg_advisory_unlock($1)`, AdvisoryLockKey).Scan(&released)
	return err
}

// Runner coordinates safe migration workflows.
type Runner struct {
	cfg Config
}

// NewRunner creates a new Runner with resolved directory and defaults.
func NewRunner(cfg Config) *Runner {
	cfg.MigrationsDir = resolveMigrationsDir(cfg.MigrationsDir)
	if cfg.Command == "" {
		cfg.Command = "status"
	}
	return &Runner{cfg: cfg}
}

// LoadMigrationFiles reads up and down SQL files and computes checksums.
func (r *Runner) LoadMigrationFiles() (upSQL []byte, downSQL []byte, checksum string, err error) {
	upPath := filepath.Join(r.cfg.MigrationsDir, "0060_advertising_core.up.sql")
	upSQL, err = os.ReadFile(upPath)
	if err != nil {
		return nil, nil, "", fmt.Errorf("up migration file not found at %s: %w", upPath, err)
	}

	downPath := filepath.Join(r.cfg.MigrationsDir, "0060_advertising_core.down.sql")
	downSQL, _ = os.ReadFile(downPath) // down file may be loaded on demand

	checksum = CalculateChecksum(upSQL)
	return upSQL, downSQL, checksum, nil
}

// GetStatus inspects database state, tracking table, and compares with disk files.
func (r *Runner) GetStatus(ctx context.Context, conn DBConnection) (*StatusReport, error) {
	report := &StatusReport{
		DatabaseTarget: SanitizeDatabaseURL(r.cfg.DatabaseURL),
		IsProduction:   IsProductionDatabase(r.cfg.DatabaseURL),
	}

	upPath := filepath.Join(r.cfg.MigrationsDir, "0060_advertising_core.up.sql")
	upBytes, err := os.ReadFile(upPath)
	if err == nil {
		report.DiskUpFileFound = true
		report.DiskChecksum = CalculateChecksum(upBytes)
	}

	downPath := filepath.Join(r.cfg.MigrationsDir, "0060_advertising_core.down.sql")
	if _, err := os.Stat(downPath); err == nil {
		report.DiskDownFileFound = true
	}

	var tableExists bool
	err = conn.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM information_schema.tables
			WHERE table_name = 'salemx_schema_migrations'
		)
	`).Scan(&tableExists)
	if err != nil {
		return nil, fmt.Errorf("failed to check tracking table existence: %w", err)
	}
	report.TrackingTableExists = tableExists

	if !tableExists {
		report.State = "NOT_INITIALIZED"
		report.CanApply = report.DiskUpFileFound
		return report, nil
	}

	var rec MigrationRecord
	err = conn.QueryRow(ctx, `
		SELECT version, name, checksum, applied_at, execution_time_ms, status
		FROM salemx_schema_migrations
		WHERE version = $1
	`, MigrationVersion).Scan(
		&rec.Version,
		&rec.Name,
		&rec.Checksum,
		&rec.AppliedAt,
		&rec.ExecutionTimeMS,
		&rec.Status,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			report.State = "PENDING"
			report.CanApply = report.DiskUpFileFound
			return report, nil
		}
		return nil, fmt.Errorf("failed to query migration record: %w", err)
	}

	report.AppliedRecord = &rec
	report.CurrentVersion = rec.Version

	if rec.Status == StatusApplied {
		if report.DiskChecksum == rec.Checksum {
			report.State = "APPLIED_VERIFIED"
			report.CanRollback = report.DiskDownFileFound
		} else {
			report.State = "CHECKSUM_MISMATCH"
		}
	} else if rec.Status == StatusRolledBack {
		report.State = "ROLLED_BACK"
		report.CanApply = report.DiskUpFileFound
	}

	return report, nil
}

// Up applies 0060_advertising_core atomically with advisory lock, checksum tracking, and safe migration history preservation.
func (r *Runner) Up(ctx context.Context, conn DBConnection) error {
	upSQL, _, checksum, err := r.LoadMigrationFiles()
	if err != nil {
		return err
	}

	isProd := IsProductionDatabase(r.cfg.DatabaseURL)
	if isProd {
		confirmToken := r.cfg.ConfirmProduction
		if confirmToken == "" {
			confirmToken = os.Getenv("SALEMX_CONFIRM_MIGRATION")
		}
		if confirmToken != ProductionConfirmationToken {
			return fmt.Errorf("%w: production/remote database detected at %s. To proceed, pass --confirm=%s or set SALEMX_CONFIRM_MIGRATION=%s",
				ErrProductionConfirmation,
				SanitizeDatabaseURL(r.cfg.DatabaseURL),
				ProductionConfirmationToken,
				ProductionConfirmationToken,
			)
		}
	}

	// Acquire PostgreSQL advisory lock
	locked, err := AcquireAdvisoryLock(ctx, conn)
	if err != nil {
		return fmt.Errorf("failed to test advisory lock: %w", err)
	}
	if !locked {
		return ErrAdvisoryLockBusy
	}
	defer ReleaseAdvisoryLock(ctx, conn)

	// Ensure tracking table exists
	if err := EnsureTrackingTable(ctx, conn); err != nil {
		return fmt.Errorf("failed to initialize tracking table: %w", err)
	}

	// Inspect existing migration state in salemx_schema_migrations
	var existingChecksum, existingStatus string
	err = conn.QueryRow(ctx, `
		SELECT checksum, status FROM salemx_schema_migrations WHERE version = $1
	`, MigrationVersion).Scan(&existingChecksum, &existingStatus)

	if err == nil {
		if existingStatus == StatusApplied {
			if existingChecksum == checksum {
				fmt.Printf("[IDEMPOTENT] Migration %s (version %d) is already applied with matching checksum %s. No action required.\n",
					MigrationName, MigrationVersion, checksum)
				return nil
			}
			return fmt.Errorf("%w: recorded checksum %s, disk checksum %s. Modification of already-applied migrations is prohibited",
				ErrChecksumMismatch, existingChecksum, checksum)
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("failed to query migration status: %w", err)
	}

	// Inspect legacy schema_migrations table if present
	legacyInfo, err := inspectLegacySchemaMigrations(ctx, conn)
	if err != nil {
		return err
	}

	if legacyInfo.exists {
		// Reject if legacy schema_migrations is in a dirty state
		if legacyInfo.isDirty {
			return fmt.Errorf("%w: version %d is marked dirty; resolve dirty state before running ads migration",
				ErrDirtyMigration, legacyInfo.dirtyVersion)
		}

		// Reject unexpected schema versions where prerequisite migrations have not been applied
		if legacyInfo.rowCount == 1 && legacyInfo.maxVersion < (MigrationVersion-1) {
			return fmt.Errorf("%w: schema_migrations is at version %d (expected %d); prerequisite migrations must be applied first",
				ErrUnexpectedSchemaVersion, legacyInfo.maxVersion, MigrationVersion-1)
		}
	}

	// Execute migration and record audit trail in an atomic transaction
	startTime := time.Now()
	tx, err := conn.Begin(ctx)
	if err != nil {
		return fmt.Errorf("failed to begin transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	// 1. Execute DDL (stripped of outer BEGIN/COMMIT to maintain single atomic transaction)
	ddl := stripTransactionWrap(string(upSQL))
	if _, err = tx.Exec(ctx, ddl); err != nil {
		return fmt.Errorf("migration DDL failed; all changes rolled back: %w", err)
	}

	durationMS := time.Since(startTime).Milliseconds()

	// 2. Record authoritative audit trail in salemx_schema_migrations
	recordQuery := `
		INSERT INTO salemx_schema_migrations (
			version, name, checksum, applied_at, execution_time_ms, status
		)
		VALUES ($1, $2, $3, NOW(), $4, $5)
		ON CONFLICT (version) DO UPDATE SET
			checksum = EXCLUDED.checksum,
			applied_at = NOW(),
			execution_time_ms = EXCLUDED.execution_time_ms,
			status = EXCLUDED.status
	`
	if _, err = tx.Exec(ctx, recordQuery, MigrationVersion, MigrationName, checksum, durationMS, StatusApplied); err != nil {
		return fmt.Errorf("failed to record migration audit; all changes rolled back: %w", err)
	}

	// 3. Safely synchronize schema_migrations if present (preserving all existing records)
	if legacyInfo.exists {
		if legacyInfo.rowCount == 1 && legacyInfo.maxVersion == (MigrationVersion-1) {
			// Single-row table advancing from 59 to 60
			if legacyInfo.hasDirtyCol {
				_, err = tx.Exec(ctx, `UPDATE schema_migrations SET version = $1 WHERE version = $2 AND NOT dirty`,
					MigrationVersion, MigrationVersion-1)
			} else {
				_, err = tx.Exec(ctx, `UPDATE schema_migrations SET version = $1 WHERE version = $2`,
					MigrationVersion, MigrationVersion-1)
			}
			if err != nil {
				return fmt.Errorf("failed to safely advance schema_migrations version: %w", err)
			}
		} else if legacyInfo.rowCount > 1 || legacyInfo.rowCount == 0 {
			// Multi-row history table: insert version 60 without altering existing records
			if legacyInfo.hasDirtyCol {
				_, err = tx.Exec(ctx, `INSERT INTO schema_migrations (version, dirty) VALUES ($1, FALSE) ON CONFLICT (version) DO NOTHING`,
					MigrationVersion)
			} else {
				_, err = tx.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
					MigrationVersion)
			}
			if err != nil {
				return fmt.Errorf("failed to record version in schema_migrations: %w", err)
			}
		}
		// If single-row table with unrelated version (e.g. maxVersion > 60), leave completely UNCHANGED!
	}

	// 4. Commit atomic transaction
	if err = tx.Commit(ctx); err != nil {
		return fmt.Errorf("failed to commit migration transaction: %w", err)
	}

	fmt.Printf("[SUCCESS] Applied migration %s (version %d) in %dms. Checksum: %s\n",
		MigrationName, MigrationVersion, durationMS, checksum)
	return nil
}

// Down rolls back 0060_advertising_core in controlled test/development environments.
func (r *Runner) Down(ctx context.Context, conn DBConnection) error {
	isProd := IsProductionDatabase(r.cfg.DatabaseURL)
	if isProd {
		confirmToken := r.cfg.ForceProductionRollback
		if confirmToken != ProductionRollbackToken {
			return fmt.Errorf("CRITICAL: rollback on production/remote database is blocked. To force, pass --force-production-rollback=%s",
				ProductionRollbackToken)
		}
	} else if !r.cfg.AllowRollback {
		return errors.New("rollback requires explicit confirmation flag: --allow-rollback")
	}

	downPath := filepath.Join(r.cfg.MigrationsDir, "0060_advertising_core.down.sql")
	downSQL, err := os.ReadFile(downPath)
	if err != nil {
		return fmt.Errorf("down migration file not found at %s: %w", downPath, err)
	}

	// Acquire advisory lock
	locked, err := AcquireAdvisoryLock(ctx, conn)
	if err != nil {
		return fmt.Errorf("failed to test advisory lock: %w", err)
	}
	if !locked {
		return ErrAdvisoryLockBusy
	}
	defer ReleaseAdvisoryLock(ctx, conn)

	// Check if migration was applied in salemx_schema_migrations
	var status string
	err = conn.QueryRow(ctx, `
		SELECT status FROM salemx_schema_migrations WHERE version = $1
	`, MigrationVersion).Scan(&status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotApplied
		}
		return fmt.Errorf("failed to check migration status: %w", err)
	}
	if status != StatusApplied {
		return ErrNotApplied
	}

	// Inspect legacy schema_migrations table if present
	legacyInfo, err := inspectLegacySchemaMigrations(ctx, conn)
	if err != nil {
		return err
	}

	if legacyInfo.exists {
		if legacyInfo.isDirty {
			return fmt.Errorf("%w: version %d is marked dirty; resolve dirty state before running ads migration rollback",
				ErrDirtyMigration, legacyInfo.dirtyVersion)
		}
	}

	// Execute rollback in atomic transaction
	tx, err := conn.Begin(ctx)
	if err != nil {
		return fmt.Errorf("failed to begin rollback transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	ddl := stripTransactionWrap(string(downSQL))
	if _, err = tx.Exec(ctx, ddl); err != nil {
		return fmt.Errorf("rollback DDL failed; all changes reverted: %w", err)
	}

	// Update tracking status in salemx_schema_migrations
	updateQuery := `
		UPDATE salemx_schema_migrations
		SET status = $1, applied_at = NOW()
		WHERE version = $2
	`
	if _, err = tx.Exec(ctx, updateQuery, StatusRolledBack, MigrationVersion); err != nil {
		return fmt.Errorf("failed to update migration tracking table: %w", err)
	}

	// Safely revert schema_migrations if present (preserving all existing records)
	if legacyInfo.exists {
		if legacyInfo.rowCount == 1 && legacyInfo.maxVersion == MigrationVersion {
			// Single-row table reverting from 60 to 59
			if legacyInfo.hasDirtyCol {
				_, err = tx.Exec(ctx, `UPDATE schema_migrations SET version = $1 WHERE version = $2 AND NOT dirty`,
					MigrationVersion-1, MigrationVersion)
			} else {
				_, err = tx.Exec(ctx, `UPDATE schema_migrations SET version = $1 WHERE version = $2`,
					MigrationVersion-1, MigrationVersion)
			}
			if err != nil {
				return fmt.Errorf("failed to safely revert schema_migrations version: %w", err)
			}
		} else if legacyInfo.rowCount > 1 {
			// Multi-row history table: remove only version 60, preserving all other records
			_, err = tx.Exec(ctx, `DELETE FROM schema_migrations WHERE version = $1`, MigrationVersion)
			if err != nil {
				return fmt.Errorf("failed to remove version from schema_migrations: %w", err)
			}
		}
		// If single-row table with unrelated version (e.g. maxVersion != 60), leave completely UNCHANGED!
	}

	if err = tx.Commit(ctx); err != nil {
		return fmt.Errorf("failed to commit rollback transaction: %w", err)
	}

	fmt.Printf("[SUCCESS] Rolled back migration %s (version %d).\n", MigrationName, MigrationVersion)
	return nil
}

// DryRun simulates migration execution and displays the execution plan without making changes.
func (r *Runner) DryRun(ctx context.Context, conn DBConnection) error {
	report, err := r.GetStatus(ctx, conn)
	if err != nil {
		return err
	}

	fmt.Println("==================================================================")
	fmt.Println("SALEMX ADS MIGRATION — DRY-RUN EXECUTION PLAN")
	fmt.Println("==================================================================")
	fmt.Printf("Database Target:           %s\n", report.DatabaseTarget)
	fmt.Printf("Is Production/Cloud DB:    %v\n", report.IsProduction)
	fmt.Printf("Advisory Lock Key:         0x%X\n", AdvisoryLockKey)
	fmt.Printf("Migration Version:         %d (%s)\n", MigrationVersion, MigrationName)
	fmt.Printf("Disk Migration Found:      %v\n", report.DiskUpFileFound)
	fmt.Printf("Disk SHA-256 Checksum:     %s\n", report.DiskChecksum)
	fmt.Printf("Current Database State:    %s\n", report.State)
	fmt.Printf("Transactional Atomic:      YES (all DDL runs in tx; rolled back on error)\n")

	if report.IsProduction {
		fmt.Printf("Requires Confirmation:     YES (--confirm=%s)\n", ProductionConfirmationToken)
	} else {
		fmt.Printf("Requires Confirmation:     NO (development/local target)\n")
	}

	if report.State == "APPLIED_VERIFIED" {
		fmt.Println("Action:                    NO-OP (already applied with matching checksum)")
	} else if report.State == "CHECKSUM_MISMATCH" {
		fmt.Println("Action:                    BLOCKED (checksum mismatch - file modified)")
	} else {
		fmt.Println("Action:                    READY TO APPLY (0060_advertising_core.up.sql)")
	}
	fmt.Println("==================================================================")
	fmt.Println("[DRY RUN COMPLETE] Zero database changes executed.")
	return nil
}

// PrintStatus prints formatted status output.
func (r *Runner) PrintStatus(ctx context.Context, conn DBConnection) error {
	report, err := r.GetStatus(ctx, conn)
	if err != nil {
		return err
	}

	fmt.Println("==================================================================")
	fmt.Println("SALEMX ADS MIGRATION STATUS")
	fmt.Println("==================================================================")
	fmt.Printf("Database Target:        %s\n", report.DatabaseTarget)
	fmt.Printf("Environment:            %s\n", func() string {
		if report.IsProduction {
			return "PRODUCTION / REMOTE"
		}
		return "DEVELOPMENT / LOCAL"
	}())
	fmt.Printf("Migration:              %d (%s)\n", MigrationVersion, MigrationName)
	fmt.Printf("Status:                 %s\n", report.State)
	fmt.Printf("Disk Checksum:          %s\n", report.DiskChecksum)

	if report.AppliedRecord != nil {
		fmt.Printf("Recorded Checksum:      %s\n", report.AppliedRecord.Checksum)
		fmt.Printf("Applied At:             %s\n", report.AppliedRecord.AppliedAt.Format(time.RFC3339))
		fmt.Printf("Execution Duration:     %dms\n", report.AppliedRecord.ExecutionTimeMS)
	}

	fmt.Println("------------------------------------------------------------------")
	switch report.State {
	case "APPLIED_VERIFIED":
		fmt.Println("Summary: Migration is up-to-date and verified.")
	case "PENDING", "NOT_INITIALIZED", "ROLLED_BACK":
		fmt.Println("Summary: Migration is pending. Run 'up' to apply.")
	case "CHECKSUM_MISMATCH":
		fmt.Println("WARNING: The migration file on disk has been modified after being applied.")
	}
	fmt.Println("==================================================================")
	return nil
}

// Execute dispatches the configured runner command.
func (r *Runner) Execute(ctx context.Context, conn DBConnection) error {
	switch strings.ToLower(r.cfg.Command) {
	case "status":
		return r.PrintStatus(ctx, conn)
	case "dry-run", "dryrun", "plan":
		return r.DryRun(ctx, conn)
	case "up", "apply":
		return r.Up(ctx, conn)
	case "down", "rollback":
		return r.Down(ctx, conn)
	default:
		return fmt.Errorf("unknown command %q (supported: status, dry-run, up, down)", r.cfg.Command)
	}
}
