package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/config"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/manga"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
)

func main() {
	input := flag.String("html", "", "HTML Mokuro input")
	inspect := flag.String("inspect-json", "", "Write parsed pages JSON")
	patch := flag.String("patch", "", "JSON array of {pageIndex,blockIndex,lines}")
	output := flag.String("output", "", "Write modified HTML to a new file")
	check := flag.Bool("check-storage", false, "Probe private image store and clean up the probe")
	migrate := flag.Bool("migrate-to-drive", false, "Copy all existing manga page images from SFTP to Google Drive (idempotent)")
	deleteSFTP := flag.Bool("delete-sftp", false, "When used with -migrate-to-drive, delete each SFTP copy after verifying it on Google Drive")
	flag.Parse()
	if *check {
		if e := checkStore(); e != nil {
			fmt.Fprintln(os.Stderr, e)
			os.Exit(1)
		}
		fmt.Println("Private manga image storage: write/read/delete OK")
		return
	}
	if *migrate {
		if e := migrateMangaToDrive(*deleteSFTP); e != nil {
			fmt.Fprintln(os.Stderr, e)
			os.Exit(1)
		}
		return
	}
	if e := convert(*input, *inspect, *patch, *output); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
func convert(input, inspect, patch, output string) error {
	source, e := os.ReadFile(input)
	if e != nil {
		return e
	}
	parsed, e := manga.ParseHTML(string(source), filepath.Base(input))
	if e != nil {
		return e
	}
	if inspect != "" {
		data, _ := json.Marshal(parsed)
		if e = os.WriteFile(inspect, data, 0600); e != nil {
			return e
		}
	}
	if output == "" {
		fmt.Printf("Inspected %d pages\n", len(parsed.Pages))
		return nil
	}
	inPath, _ := filepath.Abs(input)
	outPath, _ := filepath.Abs(output)
	if inPath == outPath {
		return fmt.Errorf("write to a new output file to preserve original")
	}
	pages := make([]manga.Page, len(parsed.Pages))
	for i, p := range parsed.Pages {
		pages[i] = p.Page
	}
	if patch != "" {
		var edits []struct {
			PageIndex  int      `json:"pageIndex"`
			BlockIndex int      `json:"blockIndex"`
			Lines      []string `json:"lines"`
		}
		raw, e := os.ReadFile(patch)
		if e != nil {
			return e
		}
		if e = json.Unmarshal(raw, &edits); e != nil {
			return e
		}
		for _, edit := range edits {
			if edit.PageIndex < 0 || edit.PageIndex >= len(pages) || edit.BlockIndex < 0 || edit.BlockIndex >= len(pages[edit.PageIndex].Blocks) {
				return fmt.Errorf("invalid edit index")
			}
			pages[edit.PageIndex].Blocks[edit.BlockIndex].Lines = edit.Lines
		}
		for i := range pages {
			if e = manga.Validate(&pages[i]); e != nil {
				return e
			}
		}
	}
	updated, e := manga.ExportHTML(string(source), pages)
	if e != nil {
		return e
	}
	return os.WriteFile(output, updated, 0600)
}
func checkStore() error {
	cfg := config.Load()
	var store videostorage.Store
	var e error
	if cfg.VideoStorageProvider == "gdrive" || (cfg.VideoStorageProvider == "" && cfg.VideoStorage.Host == "" && cfg.GDriveManga.Enabled()) {
		store, e = videostorage.NewDriveImages(cfg.GDriveManga)
	} else {
		store, e = videostorage.NewImages(cfg.VideoStorage)
	}
	if e != nil {
		return e
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	var random [16]byte
	if _, e = rand.Read(random[:]); e != nil {
		return e
	}
	key := hex.EncodeToString(random[:]) + ".png"
	data := []byte("manga-storage-probe")
	if e = store.Put(ctx, key, bytes.NewReader(data)); e != nil {
		return e
	}
	defer func() {
		cleanup, c := context.WithTimeout(context.Background(), 10*time.Second)
		defer c()
		store.Delete(cleanup, key)
	}()
	f, e := store.Open(ctx, key)
	if e != nil {
		return e
	}
	raw, e := io.ReadAll(io.LimitReader(f, 100))
	f.Close()
	if e != nil {
		return e
	}
	if !bytes.Equal(raw, data) {
		return fmt.Errorf("image read mismatch")
	}
	return store.Delete(ctx, key)
}

func migrateMangaToDrive(deleteSFTP bool) error {
	cfg := config.Load()
	if cfg.VideoStorage.Host == "" {
		return errors.New("VIDEO_SFTP_HOST is required to read existing manga images from SFTP")
	}
	sftpStore, err := videostorage.NewImages(cfg.VideoStorage)
	if err != nil {
		return fmt.Errorf("init SFTP manga store: %w", err)
	}
	defer sftpStore.Close()
	driveStore, err := videostorage.NewDriveImages(cfg.GDriveManga)
	if err != nil {
		return fmt.Errorf("init Google Drive manga store: %w", err)
	}
	db, err := sql.Open("pgx", cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer db.Close()

	ctx := context.Background()
	rows, err := db.QueryContext(ctx, `SELECT DISTINCT image_key FROM manga_pages WHERE image_key IS NOT NULL AND image_key <> '' ORDER BY image_key`)
	if err != nil {
		return fmt.Errorf("list manga pages: %w", err)
	}
	var keys []string
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			rows.Close()
			return err
		}
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()

	fmt.Printf("Found %d manga image(s) in database.\n", len(keys))
	migrated, skipped, failed := 0, 0, 0
	for i, key := range keys {
		opCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
		// Skip if already present on Google Drive (safe to re-run/resume).
		if existing, err := driveStore.Open(opCtx, key); err == nil {
			existing.Close()
			cancel()
			skipped++
			continue
		} else if !errors.Is(err, os.ErrNotExist) {
			cancel()
			failed++
			fmt.Fprintf(os.Stderr, "[%d/%d] check drive %s failed: %v\n", i+1, len(keys), key, err)
			continue
		}

		src, err := sftpStore.Open(opCtx, key)
		if err != nil {
			cancel()
			failed++
			fmt.Fprintf(os.Stderr, "[%d/%d] read sftp %s failed: %v\n", i+1, len(keys), key, err)
			continue
		}
		info, statErr := src.Stat()
		putErr := driveStore.Put(opCtx, key, src)
		src.Close()
		if putErr != nil {
			cancel()
			failed++
			fmt.Fprintf(os.Stderr, "[%d/%d] upload drive %s failed: %v\n", i+1, len(keys), key, putErr)
			continue
		}

		// Verify object exists on Drive with matching size before optional SFTP cleanup.
		dst, err := driveStore.Open(opCtx, key)
		if err != nil {
			cancel()
			failed++
			fmt.Fprintf(os.Stderr, "[%d/%d] verify drive %s failed: %v\n", i+1, len(keys), key, err)
			continue
		}
		dstInfo, dstStatErr := dst.Stat()
		dst.Close()
		if statErr == nil && dstStatErr == nil && dstInfo.Size() != info.Size() {
			cancel()
			failed++
			fmt.Fprintf(os.Stderr, "[%d/%d] size mismatch for %s: sftp=%d drive=%d\n", i+1, len(keys), key, info.Size(), dstInfo.Size())
			continue
		}

		if deleteSFTP {
			if derr := sftpStore.Delete(opCtx, key); derr != nil && !os.IsNotExist(derr) {
				fmt.Fprintf(os.Stderr, "[%d/%d] warning: uploaded %s but could not delete SFTP copy: %v\n", i+1, len(keys), key, derr)
			}
		}
		cancel()
		migrated++
		fmt.Printf("[%d/%d] migrated %s\n", i+1, len(keys), key)
	}

	fmt.Printf("Done: migrated=%d skipped=%d failed=%d total=%d\n", migrated, skipped, failed, len(keys))
	if failed > 0 {
		return fmt.Errorf("%d manga image(s) failed to migrate; re-run command to retry", failed)
	}
	return nil
}
