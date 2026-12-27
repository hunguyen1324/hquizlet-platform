package http

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
)

const (
	defaultDistributedPartSeconds = 120.0 // 2 minutes per parallel worker slice
	distributedPartLeaseDuration  = 8 * time.Minute
	distributedPartMaxAttempts    = 3
	distributedSegmentStride      = 1000 // part p writes segment(p*1000)..segment(p*1000+999)
	distributedMaxParts           = 999
)

type distributedSegmentRecord struct {
	Name     string  `json:"name"`
	FileID   string  `json:"fileId"`
	Size     int64   `json:"size"`
	SHA256   string  `json:"sha256"`
	Duration float64 `json:"duration"`
}

type stitchedPart struct {
	PartIndex int
	IVHex     string
	Segments  []distributedSegmentRecord
}

func distributedTranscodeEnabled() bool {
	return strings.ToLower(strings.TrimSpace(os.Getenv("VIDEO_DISTRIBUTED_TRANSCODE"))) != "false"
}

func distributedPartSeconds() float64 {
	if raw := strings.TrimSpace(os.Getenv("VIDEO_DISTRIBUTED_PART_SECONDS")); raw != "" {
		if v, err := strconv.ParseFloat(raw, 64); err == nil && v >= 30 && v <= 600 {
			return v
		}
	}
	return defaultDistributedPartSeconds
}

func workerInstanceID() string {
	if id := strings.TrimSpace(os.Getenv("VIDEO_WORKER_ID")); id != "" {
		return id
	}
	host, err := os.Hostname()
	if err != nil || host == "" {
		host = "worker"
	}
	return fmt.Sprintf("%s-%d", host, os.Getpid())
}

// hlsPartIV derives a deterministic 16-byte hex IV for one distributed part so
// segments from independent workers decrypt cleanly regardless of final sequence order.
func hlsPartIV(object string, partIndex int) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("hquizlet-hls-iv-v1\x00%s:%d", object, partIndex)))
	return hex.EncodeToString(sum[:16])
}

type partPlaylistSegment struct {
	Name     string
	Duration float64
}

func parsePartPlaylistSegments(raw string) ([]partPlaylistSegment, error) {
	var out []partPlaylistSegment
	var pendingDur float64
	hasDur := false
	for _, line := range strings.Split(raw, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "#EXTINF:") {
			val := strings.TrimPrefix(line, "#EXTINF:")
			val, _, _ = strings.Cut(val, ",")
			d, err := strconv.ParseFloat(strings.TrimSpace(val), 64)
			if err != nil || d <= 0 || math.IsNaN(d) || math.IsInf(d, 0) {
				return nil, fmt.Errorf("invalid EXTINF duration %q", line)
			}
			pendingDur = d
			hasDur = true
			continue
		}
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if !hlsSegmentName.MatchString(line) || !hasDur {
			return nil, fmt.Errorf("unexpected playlist entry %q", line)
		}
		out = append(out, partPlaylistSegment{Name: line, Duration: pendingDur})
		hasDur = false
	}
	return out, nil
}

// stitchDistributedPlaylist combines ordered parts encoded on multiple VPS nodes
// into one RFC 8216 HLS VOD playlist with per-part explicit AES-128 IVs and
// discontinuity markers at part boundaries for glitch-free playback.
func stitchDistributedPlaylist(parts []stitchedPart) (string, map[string]videostorage.HLSAssetRef, error) {
	sort.Slice(parts, func(i, j int) bool { return parts[i].PartIndex < parts[j].PartIndex })
	maxDur := 1.0
	assets := make(map[string]videostorage.HLSAssetRef)
	totalSegs := 0
	for _, p := range parts {
		for _, s := range p.Segments {
			if !hlsSegmentName.MatchString(s.Name) || s.FileID == "" || s.Size <= 0 {
				return "", nil, fmt.Errorf("invalid segment %q in part %d", s.Name, p.PartIndex)
			}
			if s.Duration > maxDur {
				maxDur = s.Duration
			}
			assets[s.Name] = videostorage.HLSAssetRef{
				FileID: s.FileID,
				Size:   s.Size,
				SHA256: s.SHA256,
			}
			totalSegs++
		}
	}
	if totalSegs == 0 {
		return "", nil, errors.New("distributed transcode produced zero segments")
	}

	var b strings.Builder
	b.WriteString("#EXTM3U\n")
	b.WriteString("#EXT-X-VERSION:3\n")
	fmt.Fprintf(&b, "#EXT-X-TARGETDURATION:%d\n", int(math.Ceil(maxDur)))
	b.WriteString("#EXT-X-MEDIA-SEQUENCE:0\n")
	b.WriteString("#EXT-X-PLAYLIST-TYPE:VOD\n")

	emittedParts := 0
	for _, p := range parts {
		if len(p.Segments) == 0 {
			continue
		}
		if emittedParts > 0 {
			b.WriteString("#EXT-X-DISCONTINUITY\n")
		}
		fmt.Fprintf(&b, "#EXT-X-KEY:METHOD=AES-128,URI=\"key\",IV=0x%s\n", p.IVHex)
		for _, s := range p.Segments {
			fmt.Fprintf(&b, "#EXTINF:%.6f,\n%s\n", s.Duration, s.Name)
		}
		emittedParts++
	}
	b.WriteString("#EXT-X-ENDLIST\n")
	return b.String(), assets, nil
}

// maybePlanDistributedVideo checks if a queued video requires heavy CPU
// re-encoding and is long enough to split across multiple worker servers.
// Returns (true, nil) when the job was split into parallel parts in Postgres.
func (h *Handler) maybePlanDistributedVideo(ctx context.Context, tx *sql.Tx, videoID int64, source, output string, f videostorage.File, distStore videostorage.DistributedHLS, report func(int, string)) (bool, error) {
	if !distributedTranscodeEnabled() {
		return false, nil
	}
	sourceURL, stopProxy, err := startLoopbackVideoProxy(ctx, f, nil)
	if err != nil {
		return false, nil
	}
	plan := probeHLSPlan(ctx, sourceURL)
	duration := probeHLSDuration(ctx, sourceURL)
	stopProxy()

	partLen := distributedPartSeconds()
	// Fast copy remux finishes in seconds on 1 machine; only split videos that
	// actually need CPU video re-encoding and span at least 2 worker slices.
	if plan.copyVideo || duration < partLen*1.5 {
		return false, nil
	}
	totalParts := int(math.Ceil(duration / partLen))
	if totalParts < 2 {
		return false, nil
	}
	if totalParts > distributedMaxParts {
		partLen = math.Ceil(duration / float64(distributedMaxParts))
		totalParts = int(math.Ceil(duration / partLen))
	}

	folderID, err := distStore.CreateHLSFolder(ctx, output)
	if err != nil {
		return false, err
	}

	_, err = tx.ExecContext(ctx,
		`INSERT INTO class_video_transcode_jobs(video_id,source_key,output_key,folder_id,total_parts,status)
		 VALUES($1,$2,$3,$4,$5,'active') ON CONFLICT(video_id) DO NOTHING`,
		videoID, source, output, folderID, totalParts,
	)
	if err != nil {
		_ = distStore.DeleteHLSFolder(context.Background(), folderID)
		return false, err
	}

	for i := 0; i < totalParts; i++ {
		start := float64(i) * partLen
		segDur := partLen
		if start+segDur > duration {
			segDur = duration - start
		}
		if segDur <= 0.1 {
			// Adjust total_parts if trailing sliver is negligible.
			totalParts = i
			_, _ = tx.ExecContext(ctx, `UPDATE class_video_transcode_jobs SET total_parts=$2 WHERE video_id=$1`, videoID, totalParts)
			break
		}
		iv := hlsPartIV(output, i)
		_, err = tx.ExecContext(ctx,
			`INSERT INTO class_video_transcode_parts(video_id,part_index,start_sec,duration_sec,iv_hex,status)
			 VALUES($1,$2,$3,$4,$5,'pending') ON CONFLICT(video_id,part_index) DO NOTHING`,
			videoID, i, start, segDur, iv,
		)
		if err != nil {
			_ = distStore.DeleteHLSFolder(context.Background(), folderID)
			return false, err
		}
	}

	if report != nil {
		report(5, "encoding")
	}
	log.Printf("[class] video %d split into %d distributed parts (duration=%.1fs, part=%.0fs)", videoID, totalParts, duration, partLen)
	return true, nil
}

// processNextDistributedPart claims one pending (or lease-expired) slice of a
// distributed video transcode job, encodes + encrypts it from Google Drive,
// uploads its .ts segments directly to the shared Drive folder, and finalizes
// the stitched video when the last part completes.
func (h *Handler) processNextDistributedPart(parent context.Context) (bool, error) {
	distStore, ok := h.videoStore.(videostorage.DistributedHLS)
	if !ok || len(h.hlsSecret) != 32 {
		return false, nil
	}

	claimCtx, claimCancel := context.WithTimeout(parent, 10*time.Second)
	tx, err := h.db.BeginTx(claimCtx, nil)
	if err != nil {
		claimCancel()
		return false, err
	}

	var videoID int64
	var partIndex, totalParts, attempts int
	var startSec, durSec float64
	var sourceKey, outputKey, folderID, ivHex string
	workerID := workerInstanceID()

	err = tx.QueryRowContext(claimCtx, `
		SELECT p.video_id, p.part_index, p.start_sec, p.duration_sec, p.iv_hex, p.attempts,
		       j.source_key, j.output_key, j.folder_id, j.total_parts
		FROM class_video_transcode_parts p
		JOIN class_video_transcode_jobs j ON j.video_id = p.video_id
		WHERE j.status = 'active'
		  AND (p.status = 'pending' OR (p.status = 'claimed' AND p.lease_until < now()))
		ORDER BY p.video_id, p.part_index
		FOR UPDATE OF p SKIP LOCKED
		LIMIT 1`,
	).Scan(&videoID, &partIndex, &startSec, &durSec, &ivHex, &attempts, &sourceKey, &outputKey, &folderID, &totalParts)
	if errors.Is(err, sql.ErrNoRows) {
		tx.Rollback()
		claimCancel()
		return false, nil
	}
	if err != nil {
		tx.Rollback()
		claimCancel()
		return false, err
	}

	attempts++
	_, err = tx.ExecContext(claimCtx, `
		UPDATE class_video_transcode_parts
		SET status='claimed', claimed_by=$3, lease_until=now() + interval '8 minutes', attempts=$4, updated_at=now()
		WHERE video_id=$1 AND part_index=$2`,
		videoID, partIndex, workerID, attempts,
	)
	if err == nil {
		err = tx.Commit()
	} else {
		tx.Rollback()
	}
	claimCancel()
	if err != nil {
		return true, err
	}

	partCtx, partCancel := context.WithTimeout(parent, 30*time.Minute)
	defer partCancel()

	// Heartbeat lease while this worker is actively encoding the slice.
	hbDone := make(chan struct{})
	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-hbDone:
				return
			case <-partCtx.Done():
				return
			case <-ticker.C:
				hbCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				_, _ = h.db.ExecContext(hbCtx, `
					UPDATE class_video_transcode_parts
					SET lease_until=now() + interval '8 minutes', updated_at=now()
					WHERE video_id=$1 AND part_index=$2 AND claimed_by=$3 AND status='claimed'`,
					videoID, partIndex, workerID,
				)
				cancel()
			}
		}
	}()

	started := time.Now()
	src, err := h.videoStore.Open(partCtx, sourceKey)
	var segments []distributedSegmentRecord
	if err == nil {
		segments, err = h.encodeDistributedPart(partCtx, outputKey, folderID, partIndex, startSec, durSec, ivHex, src, distStore)
		src.Close()
	}
	close(hbDone)

	if parent.Err() != nil {
		// Graceful shutdown: release claim immediately so another server can pick it up.
		relCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		_, _ = h.db.ExecContext(relCtx, `
			UPDATE class_video_transcode_parts SET status='pending', lease_until=NULL, updated_at=now()
			WHERE video_id=$1 AND part_index=$2 AND claimed_by=$3 AND status='claimed'`,
			videoID, partIndex, workerID,
		)
		cancel()
		return true, parent.Err()
	}

	if err != nil {
		log.Printf("[class] worker=%s video=%d part=%d/%d failed (attempt %d): %v", workerID, videoID, partIndex+1, totalParts, attempts, err)
		if attempts >= distributedPartMaxAttempts {
			_ = h.failDistributedJob(context.Background(), videoID, partIndex, folderID, err.Error(), distStore)
		} else {
			relCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			_, _ = h.db.ExecContext(relCtx, `
				UPDATE class_video_transcode_parts
				SET status='pending', lease_until=NULL, error_msg=left($3,500), updated_at=now()
				WHERE video_id=$1 AND part_index=$2`,
				videoID, partIndex, err.Error(),
			)
			cancel()
		}
		return true, err
	}

	segJSON, _ := json.Marshal(segments)
	doneCtx, doneCancel := context.WithTimeout(parent, 15*time.Second)
	_, err = h.db.ExecContext(doneCtx, `
		UPDATE class_video_transcode_parts
		SET status='done', segments_json=$3::jsonb, lease_until=NULL, error_msg='', updated_at=now()
		WHERE video_id=$1 AND part_index=$2`,
		videoID, partIndex, string(segJSON),
	)
	doneCancel()
	if err != nil {
		return true, err
	}
	log.Printf("[class] worker=%s video=%d part=%d/%d done (%d segments, %s)", workerID, videoID, partIndex+1, totalParts, len(segments), time.Since(started).Round(time.Millisecond))

	// Update overall progress and finalize the video if all parts are complete.
	if err := h.tryFinalizeDistributedJob(parent, videoID, distStore); err != nil {
		log.Printf("[class] finalize distributed video %d: %v", videoID, err)
		return true, err
	}
	return true, nil
}

// encodeDistributedPart runs FFmpeg on one time slice [startSec, startSec+durSec),
// encrypts each .ts segment with the video's AES-128 key + per-part IV, and
// uploads segments in parallel directly to folderID on Google Drive.
func (h *Handler) encodeDistributedPart(
	ctx context.Context,
	outputKey, folderID string,
	partIndex int,
	startSec, durSec float64,
	ivHex string,
	source videostorage.File,
	distStore videostorage.DistributedHLS,
) ([]distributedSegmentRecord, error) {
	select {
	case transcodeSlot <- struct{}{}:
		defer func() { <-transcodeSlot }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}

	dir, err := os.MkdirTemp("", fmt.Sprintf("hquizlet-hls-p%d-", partIndex))
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)

	if free, diskErr := videoDiskFree(dir); diskErr != nil || free < streamingMinFreeDiskBytes {
		return nil, errors.New("insufficient temporary disk space for video processing")
	}

	keyPath := filepath.Join(dir, "key")
	if err := os.WriteFile(keyPath, hlsKey(h.hlsSecret, outputKey), 0600); err != nil {
		return nil, err
	}
	// 3-line FFmpeg keyinfo format: URI, key file path, explicit 16-byte hex IV.
	keyInfo := fmt.Sprintf("key\n%s\n%s\n", keyPath, ivHex)
	if err := os.WriteFile(filepath.Join(dir, "keyinfo"), []byte(keyInfo), 0600); err != nil {
		return nil, err
	}

	sourceURL, stopProxy, err := startLoopbackVideoProxy(ctx, source, nil)
	if err != nil {
		return nil, err
	}
	defer stopProxy()

	startNumber := partIndex * distributedSegmentStride
	args := []string{
		"-nostdin", "-hide_banner", "-loglevel", "error",
		"-protocol_whitelist", protocolWhitelistForInput(sourceURL),
		"-ss", fmt.Sprintf("%.3f", startSec),
		"-t", fmt.Sprintf("%.3f", durSec),
		"-i", sourceURL,
		"-map", "0:v:0", "-map", "0:a:0?",
		"-c:v", "libx264", "-threads", ffmpegThreads(), "-preset", ffmpegPreset(),
		"-crf", "23", "-pix_fmt", "yuv420p",
		"-vf", "scale=w='trunc(min(1280,iw)/2)*2':h=-2",
		"-force_key_frames", fmt.Sprintf("expr:gte(t,n_forced*%d)", hlsSegmentSeconds),
		"-c:a", "aac", "-b:a", "128k", "-ac", "2",
		"-f", "hls",
		"-hls_time", strconv.Itoa(hlsSegmentSeconds),
		"-hls_playlist_type", "vod",
		"-start_number", strconv.Itoa(startNumber),
		"-hls_key_info_file", filepath.Join(dir, "keyinfo"),
		"-hls_segment_filename", filepath.Join(dir, "segment%06d.ts"),
		filepath.Join(dir, "index.m3u8"),
	}

	var stderr boundedFFmpegLog
	cmd := exec.CommandContext(ctx, "ffmpeg", args...)
	if env := loopbackCommandEnv(sourceURL); env != nil {
		cmd.Env = env
	}
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("FFmpeg part %d failed: %w: %s", partIndex, err, strings.TrimSpace(stderr.String()))
	}

	rawPlaylist, err := os.ReadFile(filepath.Join(dir, "index.m3u8"))
	if err != nil {
		return nil, err
	}
	parsed, err := parsePartPlaylistSegments(string(rawPlaylist))
	if err != nil {
		return nil, err
	}
	if len(parsed) == 0 {
		return nil, nil
	}

	// Upload this part's segments in parallel to the shared Drive subfolder.
	results := make([]distributedSegmentRecord, len(parsed))
	uploadCtx, uploadCancel := context.WithCancel(ctx)
	defer uploadCancel()

	var errOnce sync.Once
	var firstErr error
	type item struct {
		idx int
		seg partPlaylistSegment
	}
	ch := make(chan item, len(parsed))
	for i, s := range parsed {
		ch <- item{idx: i, seg: s}
	}
	close(ch)

	workers := videoUploadConcurrency()
	if workers > len(parsed) {
		workers = len(parsed)
	}
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for it := range ch {
				if uploadCtx.Err() != nil {
					continue
				}
				segPath := filepath.Join(dir, it.seg.Name)
				f, err := os.Open(segPath)
				if err != nil {
					errOnce.Do(func() { firstErr = err; uploadCancel() })
					continue
				}
				info, err := f.Stat()
				if err != nil {
					f.Close()
					errOnce.Do(func() { firstErr = err; uploadCancel() })
					continue
				}
				ref, err := distStore.PutHLSSegmentToFolder(uploadCtx, folderID, it.seg.Name, f, info.Size())
				f.Close()
				if err != nil {
					errOnce.Do(func() { firstErr = err; uploadCancel() })
					continue
				}
				_ = os.Remove(segPath)
				results[it.idx] = distributedSegmentRecord{
					Name:     it.seg.Name,
					FileID:   ref.FileID,
					Size:     ref.Size,
					SHA256:   ref.SHA256,
					Duration: it.seg.Duration,
				}
			}
		}()
	}
	wg.Wait()
	if firstErr != nil {
		return nil, firstErr
	}
	return results, nil
}

func (h *Handler) tryFinalizeDistributedJob(parent context.Context, videoID int64, distStore videostorage.DistributedHLS) error {
	ctx, cancel := context.WithTimeout(parent, 2*time.Minute)
	defer cancel()

	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var sourceKey, outputKey, folderID, status string
	var totalParts int
	err = tx.QueryRowContext(ctx,
		`SELECT source_key, output_key, folder_id, total_parts, status FROM class_video_transcode_jobs WHERE video_id=$1 FOR UPDATE`,
		videoID,
	).Scan(&sourceKey, &outputKey, &folderID, &totalParts, &status)
	if err != nil || status != "active" {
		return err
	}

	var doneCount int
	if err := tx.QueryRowContext(ctx,
		`SELECT count(*) FROM class_video_transcode_parts WHERE video_id=$1 AND status='done'`,
		videoID,
	).Scan(&doneCount); err != nil {
		return err
	}

	if h.videoProgress != nil && totalParts > 0 {
		pct := 5 + 88*doneCount/totalParts
		if pct > 95 {
			pct = 95
		}
		h.videoProgress(ctx, videoID, pct, "encoding")
	}
	if doneCount < totalParts {
		return tx.Commit()
	}

	rows, err := tx.QueryContext(ctx,
		`SELECT part_index, iv_hex, COALESCE(segments_json, '[]'::jsonb) FROM class_video_transcode_parts WHERE video_id=$1 ORDER BY part_index`,
		videoID,
	)
	if err != nil {
		return err
	}
	var parts []stitchedPart
	for rows.Next() {
		var p stitchedPart
		var raw []byte
		if err := rows.Scan(&p.PartIndex, &p.IVHex, &raw); err != nil {
			rows.Close()
			return err
		}
		if err := json.Unmarshal(raw, &p.Segments); err != nil {
			rows.Close()
			return err
		}
		parts = append(parts, p)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()

	playlist, assets, err := stitchDistributedPlaylist(parts)
	if err != nil {
		return h.failDistributedJobTx(ctx, tx, videoID, folderID, err.Error(), distStore)
	}
	if err := distStore.CommitHLSManifest(ctx, outputKey, folderID, playlist, assets); err != nil {
		return err
	}

	if _, err := tx.ExecContext(ctx, `UPDATE class_video_transcode_jobs SET status='done', updated_at=now() WHERE video_id=$1`, videoID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE class_videos SET storage_key=$1, content_type=$2, processing_state='ready', hls_output_key=NULL WHERE id=$3`, outputKey, hlsContentType, videoID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO class_video_deletions(storage_key) VALUES($1) ON CONFLICT DO NOTHING`, sourceKey); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	log.Printf("[class] distributed video %d finalized (%d parts, %d segments)", videoID, len(parts), len(assets))
	return nil
}

func (h *Handler) failDistributedJob(ctx context.Context, videoID int64, partIndex int, folderID, errMsg string, distStore videostorage.DistributedHLS) error {
	cctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	tx, err := h.db.BeginTx(cctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	_, _ = tx.ExecContext(cctx, `UPDATE class_video_transcode_parts SET status='failed', error_msg=left($3,500), updated_at=now() WHERE video_id=$1 AND part_index=$2`, videoID, partIndex, errMsg)
	return h.failDistributedJobTx(cctx, tx, videoID, folderID, errMsg, distStore)
}

func (h *Handler) failDistributedJobTx(ctx context.Context, tx *sql.Tx, videoID int64, folderID, errMsg string, distStore videostorage.DistributedHLS) error {
	_, _ = tx.ExecContext(ctx, `UPDATE class_video_transcode_jobs SET status='failed', updated_at=now() WHERE video_id=$1`, videoID)
	_, _ = tx.ExecContext(ctx, `UPDATE class_videos SET processing_state='failed' WHERE id=$1`, videoID)
	if err := tx.Commit(); err != nil {
		return err
	}
	if folderID != "" {
		_ = distStore.DeleteHLSFolder(context.Background(), folderID)
	}
	log.Printf("[class] distributed video %d marked failed: %s", videoID, errMsg)
	return nil
}
