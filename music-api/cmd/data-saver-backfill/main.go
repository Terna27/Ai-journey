package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"music-api/internal/config"
	"music-api/internal/repository"
	"music-api/internal/services"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	var (
		trackID     = flag.Int("track-id", 0, "Only inspect/process a single track ID")
		limit       = flag.Int("limit", 500, "Maximum candidate tracks to inspect")
		dryRun      = flag.Bool("dry-run", false, "Transcode and measure savings without uploading or writing to the database")
		force       = flag.Bool("force", false, "Regenerate variants even when the current source was already processed")
		databaseURL = flag.String("database-url", "", "PostgreSQL connection string (defaults to DATABASE_URL)")
		schema      = flag.String("schema", "", "Optional PostgreSQL search_path schema (for test catalog verification)")
		r2Bucket    = flag.String("r2-bucket", "", "Optional R2 bucket override (defaults to R2_BUCKET_NAME)")
		r2PublicURL = flag.String("r2-public-url", "", "Optional R2 public URL base override (defaults to R2_PUBLIC_URL)")
		minRatio    = flag.Float64("min-save-ratio", services.DefaultDataSaverMinSaveRatio, "Minimum relative byte savings required to adopt a variant (0-1)")
	)
	flag.Parse()

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}
	dsn := strings.TrimSpace(*databaseURL)
	if dsn == "" {
		dsn = strings.TrimSpace(cfg.DatabaseURL)
	}
	if dsn == "" {
		log.Fatal("DATABASE_URL or -database-url is required")
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	poolCfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		log.Fatalf("parse database url: %v", err)
	}
	poolCfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	if strings.TrimSpace(*schema) != "" {
		cleanSchema := strings.TrimSpace(*schema)
		poolCfg.BeforeAcquire = func(ctx context.Context, conn *pgx.Conn) bool {
			_, err := conn.Exec(ctx, "SET search_path TO "+pgx.Identifier{cleanSchema}.Sanitize())
			return err == nil
		}
		poolCfg.AfterRelease = func(conn *pgx.Conn) bool {
			_, err := conn.Exec(context.Background(), `RESET search_path`)
			return err == nil
		}
	} else {
		poolCfg.BeforeAcquire = func(ctx context.Context, conn *pgx.Conn) bool {
			_, err := conn.Exec(ctx, `SET search_path TO "$user", public`)
			return err == nil
		}
	}

	pool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		log.Fatalf("connect database: %v", err)
	}
	defer pool.Close()

	var mediaStorage services.MediaStorage
	if !*dryRun {
		r2Cfg := services.R2StorageConfig{
			AccountID:       cfg.R2AccountID,
			AccessKeyID:     cfg.R2AccessKeyID,
			SecretAccessKey: cfg.R2SecretAccessKey,
			BucketName:      firstNonEmpty(*r2Bucket, cfg.R2BucketName, cfg.PrivateObjectStorageBucket),
			Endpoint:        firstNonEmpty(cfg.R2Endpoint, cfg.PrivateObjectStorageEndpoint),
			PublicURL:       firstNonEmpty(*r2PublicURL, cfg.R2PublicURL),
			Region:          cfg.R2Region,
		}
		if err := r2Cfg.Validate(); err != nil {
			log.Fatalf("invalid R2 configuration for non-dry-run backfill: %v", err)
		}
		r2, err := services.NewR2StorageService(ctx, r2Cfg)
		if err != nil {
			log.Fatalf("initialize R2 storage: %v", err)
		}
		mediaStorage = r2
	}

	repo := repository.NewDataSaverRepository(pool)
	svc := services.NewDataSaverAudioService(repo, mediaStorage, services.DataSaverOptions{
		DryRun:          *dryRun,
		Force:           *force,
		MinSavingsRatio: *minRatio,
	})

	candidates, err := repo.ListCandidateTracks(ctx, *trackID, *limit, *force)
	if err != nil {
		log.Fatalf("list candidate tracks: %v", err)
	}

	fmt.Printf("Data Saver backfill started (candidates=%d dry_run=%v force=%v)\n", len(candidates), *dryRun, *force)

	var (
		generated, skipped, unchanged, stale, failed int
		totalOrigBytes, totalSaverBytes              int64
	)

	for _, track := range candidates {
		trackCtx, cancel := context.WithTimeout(ctx, 3*time.Minute)
		res := svc.ProcessTrack(trackCtx, track, *force)
		cancel()

		switch res.Action {
		case "generated":
			generated++
			totalOrigBytes += res.OriginalBytes
			totalSaverBytes += res.DataSaverBytes
			fmt.Printf("[generated] track=%d title=%q orig=%dB saver=%dB saved=%dB (%.1f%%) url=%s\n",
				res.TrackID, res.SongTitle, res.OriginalBytes, res.DataSaverBytes, res.SavedBytes, res.SavingsPercent, res.DataSaverAudioURL)
		case "skipped":
			skipped++
			fmt.Printf("[skipped]   track=%d title=%q orig=%dB saver=%dB reason=%s\n",
				res.TrackID, res.SongTitle, res.OriginalBytes, res.DataSaverBytes, res.Reason)
		case "unchanged":
			unchanged++
			fmt.Printf("[unchanged] track=%d title=%q reason=%s\n",
				res.TrackID, res.SongTitle, res.Reason)
		case "stale_discarded":
			stale++
			fmt.Printf("[stale]     track=%d title=%q reason=source_changed_during_transcode\n",
				res.TrackID, res.SongTitle)
		default:
			failed++
			fmt.Printf("[failed]    track=%d title=%q err=%v\n",
				res.TrackID, res.SongTitle, res.Err)
		}
	}

	var totalSaved int64
	var totalPct float64
	if totalOrigBytes > 0 {
		totalSaved = totalOrigBytes - totalSaverBytes
		totalPct = float64(totalSaved) / float64(totalOrigBytes) * 100
	}

	fmt.Printf("Summary: generated=%d skipped=%d unchanged=%d stale=%d failed=%d orig=%dB saver=%dB saved=%dB (%.1f%%)\n",
		generated, skipped, unchanged, stale, failed, totalOrigBytes, totalSaverBytes, totalSaved, totalPct)

	if failed > 0 {
		os.Exit(1)
	}
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
