package neta

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/pkg/gdrive"
)

func Run(db *sql.DB, cfg gdrive.Config) {
	for {
		ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
		err := syncFeed(ctx, db, cfg)
		cancel()
		delay := 24 * time.Hour
		if err != nil {
			log.Printf("[readings] sync failed: %T", err)
			delay = time.Hour
		}
		time.Sleep(delay)
	}
}

func syncFeed(ctx context.Context, db *sql.DB, cfg gdrive.Config) error {
	feed, err := Fetch(ctx)
	if err != nil {
		return fmt.Errorf("feed: %w", err)
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, a := range feed.Articles {
		_, err = tx.ExecContext(ctx, `INSERT INTO neta_readings AS r(source_id,title,source_url,published_at,body)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(source_id) DO UPDATE
 SET title=excluded.title,source_url=excluded.source_url,published_at=excluded.published_at,body=excluded.body
 WHERE (r.title,r.source_url,r.published_at,r.body) IS DISTINCT FROM (excluded.title,excluded.source_url,excluded.published_at,excluded.body)`,
			a.ID, a.Title, a.URL, a.PublishedAt, a.Text)
		if err != nil {
			return err
		}
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	log.Printf("[readings] PostgreSQL ready: %d articles, %d skipped", len(feed.Articles), feed.Skipped)
	if cfg.FolderID != "" {
		if err = archive(ctx, cfg, feed.raw); err != nil {
			log.Printf("[readings] Drive unavailable; local articles retained")
			return err
		}
		log.Print("[readings] Drive archive ready")
	}
	return nil
}

func archive(ctx context.Context, cfg gdrive.Config, raw []byte) error {
	drive, err := gdrive.New(cfg)
	if err != nil {
		return err
	}
	if cfg.FolderID == "root" {
		const name = "HQuizlet - Reading archive"
		folder, err := drive.Stat(ctx, name)
		if errors.Is(err, gdrive.ErrNotFound) {
			folder.ID, err = drive.EnsureFolder(ctx, name)
		}
		if err != nil {
			return err
		}
		cfg.FolderID = folder.ID
		drive, err = gdrive.New(cfg)
		if err != nil {
			return err
		}
	}
	key := fmt.Sprintf("neta-%x.xml.gz", sha256.Sum256(raw))
	if _, err = drive.Stat(ctx, key); !errors.Is(err, gdrive.ErrNotFound) {
		return err
	}
	var buf bytes.Buffer
	w := gzip.NewWriter(&buf)
	if _, err = w.Write(raw); err != nil {
		return err
	}
	if err = w.Close(); err != nil {
		return err
	}
	_, err = drive.PutInFolderMultipart(ctx, cfg.FolderID, key, key, "application/gzip", buf.Bytes())
	return err
}
