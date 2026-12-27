// Command video-worker runs a headless distributed HLS transcoding worker on
// any helper VPS or workstation connected to PostgreSQL and Google Drive.
package main

import (
	"context"
	"database/sql"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/config"
	classhttp "github.com/hunguyen1324/hquizlet-platform/services/class/internal/http"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
)

func main() {
	cfg := config.Load()
	hlsKey := strings.TrimSpace(os.Getenv("VIDEO_HLS_MASTER_KEY"))
	if len(hlsKey) != 64 {
		log.Fatal("[video-worker] VIDEO_HLS_MASTER_KEY (64 hex chars) is required")
	}
	if !cfg.GDriveVideo.Enabled() {
		log.Fatal("[video-worker] Google Drive config (GDRIVE_VIDEO_FOLDER_ID + credentials) is required")
	}

	db, err := sql.Open("pgx", cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("[video-worker] open db: %v", err)
	}
	defer db.Close()
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(2)
	db.SetConnMaxLifetime(5 * time.Minute)

	for attempt := 1; attempt <= 20; attempt++ {
		if err := db.PingContext(context.Background()); err == nil {
			break
		}
		if attempt == 20 {
			log.Fatal("[video-worker] postgres unreachable after 20 attempts")
		}
		time.Sleep(time.Second)
	}

	videoStore, err := videostorage.NewDrive(cfg.GDriveVideo, cfg.VideoStagingDir)
	if err != nil {
		log.Fatalf("[video-worker] google drive init: %v", err)
	}

	h := classhttp.New(nil, nil, nil, nil, db)
	// Worker does not issue playback tickets; placeholder secret satisfies ConfigureVideos.
	ticketSecret := cfg.VideoTicketSecret
	if len(ticketSecret) < 32 {
		ticketSecret = strings.Repeat("w", 32)
	}
	h.ConfigureVideos(videoStore, ticketSecret, cfg.VideoMaxBytes)
	if err := h.ConfigureHLS(hlsKey); err != nil {
		log.Fatalf("[video-worker] configure HLS: %v", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	host, _ := os.Hostname()
	log.Printf("[video-worker] ready host=%s folder=%s threads=%s preset=%s upload_concurrency=%s",
		host,
		cfg.GDriveVideo.FolderID,
		envOr("VIDEO_FFMPEG_THREADS", "2"),
		envOr("VIDEO_FFMPEG_PRESET", "superfast"),
		envOr("VIDEO_UPLOAD_CONCURRENCY", "4"),
	)

	h.RunVideoProcessing(ctx)
	log.Printf("[video-worker] stopped cleanly")
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}
