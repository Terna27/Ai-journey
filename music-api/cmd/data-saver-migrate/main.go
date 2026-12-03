// Run from music-api with DATABASE_URL set to the same database as the API.
package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
)

func main() {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		fmt.Fprintln(os.Stderr, "DATABASE_URL is not set. Run this command in your backend environment with the API database configured.")
		os.Exit(1)
	}
	sql, err := os.ReadFile("migrations/0068_music_data_saver_audio.up.sql")
	if err != nil {
		fmt.Fprintln(os.Stderr, "Run from the music-api folder; migration file was not found.")
		os.Exit(1)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		fmt.Fprintln(os.Stderr, "Could not connect to the API database. Check DATABASE_URL and network access.")
		os.Exit(1)
	}
	defer conn.Close(context.Background())
	if _, err = conn.Exec(ctx, `SET search_path TO "$user", public`); err != nil {
		fmt.Fprintln(os.Stderr, "Could not set search_path:", err)
		os.Exit(1)
	}
	if _, err = conn.Exec(ctx, string(sql)); err != nil {
		fmt.Fprintln(os.Stderr, "Data Saver migration failed:", err)
		os.Exit(1)
	}
	fmt.Println("Data Saver migration applied successfully.")
}
