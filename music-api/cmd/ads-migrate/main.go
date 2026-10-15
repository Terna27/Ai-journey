// Package main provides the Salemx Ads migration runner CLI.
// It supports status inspection, dry-run simulation, atomic transactional
// migration application, and controlled development rollback.
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func printUsage() {
	fmt.Println(`Salemx Ads Migration Runner

Usage:
  ads-migrate [command] [flags]

Commands:
  status     Show current database migration status (default, read-only)
  dry-run    Simulate execution plan without making database changes
  up         Apply migration 0060_advertising_core
  down       Roll back migration 0060_advertising_core (isolated test/dev only)

Flags:
  --db, --database string            Database connection URL (defaults to DATABASE_URL)
  --dir, --migrations-dir string     Path to migrations directory (default "migrations")
  --confirm string                   Required for production up: YES_APPLY_ADS_MIGRATION
  --allow-rollback                   Required flag for development rollback
  --force-production-rollback string Required for production rollback: YES_ROLLBACK_ADS_MIGRATION
  --timeout duration                 Database operation timeout (default 1m0s)
  -h, --help                         Show help

Examples:
  # Check status (safe read-only inspection):
  go run ./cmd/ads-migrate status

  # Dry-run execution plan:
  go run ./cmd/ads-migrate dry-run

  # Apply migration in local/test environment:
  go run ./cmd/ads-migrate up

  # Apply migration in production:
  go run ./cmd/ads-migrate up --confirm=YES_APPLY_ADS_MIGRATION

  # Roll back migration in local/test environment:
  go run ./cmd/ads-migrate down --allow-rollback`)
}

// ParseCLIArgs parses command line arguments and environment variables.
func ParseCLIArgs(args []string) (Config, time.Duration, error) {
	fs := flag.NewFlagSet("ads-migrate", flag.ContinueOnError)
	fs.SetOutput(os.Stderr)

	var (
		dbURL           string
		migrationsDir   string
		confirmToken    string
		allowRollback   bool
		forceRollback   string
		timeoutDuration time.Duration
	)

	defaultDB := os.Getenv("DATABASE_URL")
	defaultConfirm := os.Getenv("SALEMX_CONFIRM_MIGRATION")

	fs.StringVar(&dbURL, "db", defaultDB, "Database connection URL (or DATABASE_URL env)")
	fs.StringVar(&dbURL, "database", defaultDB, "Database connection URL (alias)")
	fs.StringVar(&migrationsDir, "dir", "migrations", "Path to migrations directory")
	fs.StringVar(&migrationsDir, "migrations-dir", "migrations", "Path to migrations directory (alias)")
	fs.StringVar(&confirmToken, "confirm", defaultConfirm, "Confirmation token for production up (YES_APPLY_ADS_MIGRATION)")
	fs.BoolVar(&allowRollback, "allow-rollback", false, "Allow rollback in development/test")
	fs.StringVar(&forceRollback, "force-production-rollback", "", "Confirmation token for production rollback (YES_ROLLBACK_ADS_MIGRATION)")
	fs.DurationVar(&timeoutDuration, "timeout", 60*time.Second, "Database operation timeout")

	// Separate command and flags
	var subcmd string
	var flagArgs []string

	for _, arg := range args {
		if (arg == "-h" || arg == "--help" || arg == "-help") && subcmd == "" {
			return Config{}, 0, flag.ErrHelp
		}
		if !strings.HasPrefix(arg, "-") && subcmd == "" {
			subcmd = arg
		} else {
			flagArgs = append(flagArgs, arg)
		}
	}

	if err := fs.Parse(flagArgs); err != nil {
		return Config{}, 0, err
	}

	if subcmd == "" && fs.NArg() > 0 {
		subcmd = fs.Arg(0)
	}
	if subcmd == "" {
		subcmd = "status"
	}

	cfg := Config{
		DatabaseURL:             dbURL,
		MigrationsDir:           migrationsDir,
		Command:                 subcmd,
		ConfirmProduction:       confirmToken,
		AllowRollback:           allowRollback,
		ForceProductionRollback: forceRollback,
	}

	return cfg, timeoutDuration, nil
}

func main() {
	cfg, timeout, err := ParseCLIArgs(os.Args[1:])
	if err != nil {
		if err == flag.ErrHelp {
			printUsage()
			os.Exit(0)
		}
		fmt.Fprintf(os.Stderr, "Error parsing arguments: %v\n", err)
		printUsage()
		os.Exit(1)
	}

	if cfg.DatabaseURL == "" {
		fmt.Fprintln(os.Stderr, "ERROR: DATABASE_URL is not set and no --db flag was provided.")
		fmt.Fprintln(os.Stderr, "Please configure DATABASE_URL in your environment or pass --db=<connection-url>.")
		printUsage()
		os.Exit(1)
	}

	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	conn, err := pgx.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		sanitizedErr := SanitizeError(err, cfg.DatabaseURL)
		fmt.Fprintf(os.Stderr, "Failed to connect to database (%s): %v\n",
			SanitizeDatabaseURL(cfg.DatabaseURL), sanitizedErr)
		os.Exit(1)
	}
	defer conn.Close(context.Background())

	runner := NewRunner(cfg)
	wrappedConn := &PgxConnWrapper{Conn: conn}

	if err := runner.Execute(ctx, wrappedConn); err != nil {
		sanitizedErr := SanitizeError(err, cfg.DatabaseURL)
		fmt.Fprintf(os.Stderr, "Migration command %q failed: %v\n", cfg.Command, sanitizedErr)
		os.Exit(1)
	}
}
