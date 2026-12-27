package videostorage

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/pkg/gdrive"
)

const (
	driveTailCacheBytes    = 256 * 1024      // 256 KiB tail covers legacy ZIP EOCD + Central Directory
	driveTailCacheMaxItems = 64              // up to 16 MiB RAM total
	driveMinStreamWindow   = 2 * 1024 * 1024 // 2 MiB: reads ZIP local header + segment in 1 request
	driveMaxStreamWindow   = 8 * 1024 * 1024 // 8 MiB max range window
	driveMaxForwardSkip    = 4096            // reuse open HTTP stream across tiny ZIP header skips
	driveMinResumableChunk = 256 * 1024      // Google Drive resumable chunk alignment requirement
	driveHLSManifestFormat = "hquizlet-gdrive-hls-v1"
)

// StreamingHLS is an optional Store capability that accepts encrypted HLS
// segments incrementally while FFmpeg is still running so the app server only
// needs a tiny bounded temp directory regardless of video size.
type StreamingHLS interface {
	HLSAssets
	BeginHLS(ctx context.Context, key string) (HLSPublisher, error)
}

// HLSAssetRef points to one uploaded HLS segment stored in Google Drive.
type HLSAssetRef struct {
	FileID string `json:"fileId"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

// DistributedHLS extends StreamingHLS so multiple independent worker servers
// can encode disjoint time slices of a single video in parallel, upload .ts
// segments into a shared Drive subfolder, and commit one stitched manifest.
type DistributedHLS interface {
	StreamingHLS
	CreateHLSFolder(ctx context.Context, key string) (string, error)
	PutHLSSegmentToFolder(ctx context.Context, folderID, name string, r io.Reader, size int64) (HLSAssetRef, error)
	CommitHLSManifest(ctx context.Context, key, folderID, playlist string, assets map[string]HLSAssetRef) error
	DeleteHLSFolder(ctx context.Context, folderID string) error
}

// HLSPublisher uploads HLS segments one by one and commits the playlist manifest.
type HLSPublisher interface {
	PutSegment(ctx context.Context, name string, r io.Reader, size int64) error
	Commit(ctx context.Context, playlist string) error
	Abort(ctx context.Context) error
}

type tailEntry struct {
	fileID string
	size   int64
	offset int64
	data   []byte
}

type driveHLSAsset = HLSAssetRef

type driveHLSManifest struct {
	Format   string                 `json:"format"`
	FolderID string                 `json:"folderId"`
	Playlist string                 `json:"playlist"`
	Assets   map[string]HLSAssetRef `json:"assets"`
}

type driveUploadSessionState struct {
	SessionURI  string `json:"sessionUri"`
	SentBytes   int64  `json:"sentBytes"`
	TailOffset  int64  `json:"tailOffset"`
	TailSize    int64  `json:"tailSize"`
	ContentType string `json:"contentType"`
}

// Drive implements Store, ChunkStore, and StreamingHLS backed by Google Drive API v3.
type Drive struct {
	images     bool
	client     *gdrive.Client
	stagingDir string

	tailMu sync.RWMutex
	tails  map[string]tailEntry

	manifestMu sync.RWMutex
	manifests  map[string]*driveHLSManifest
}

// NewDrive creates a Google Drive video storage backend supporting Store, ChunkStore, and StreamingHLS.
func NewDrive(cfg gdrive.Config, stagingDir string) (*Drive, error) {
	client, err := gdrive.New(cfg)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(stagingDir) == "" {
		stagingDir = filepath.Join(os.TempDir(), "hquizlet-video-staging")
	}
	if err := os.MkdirAll(stagingDir, 0700); err != nil {
		return nil, fmt.Errorf("create video staging dir: %w", err)
	}
	return &Drive{
		client:     client,
		stagingDir: stagingDir,
		tails:      make(map[string]tailEntry),
		manifests:  make(map[string]*driveHLSManifest),
	}, nil
}

// NewDriveImages creates a Google Drive storage backend restricted to manga image keys.
func NewDriveImages(cfg gdrive.Config) (*Drive, error) {
	client, err := gdrive.New(cfg)
	if err != nil {
		return nil, err
	}
	return &Drive{
		images:    true,
		client:    client,
		tails:     make(map[string]tailEntry),
		manifests: make(map[string]*driveHLSManifest),
	}, nil
}

func (d *Drive) validateKey(key string) error {
	if (!d.images && !keyPattern.MatchString(key)) || (d.images && !mangaImageKeyPattern.MatchString(key)) {
		return errors.New("invalid video storage key")
	}
	return nil
}

func contentTypeForKey(key string) string {
	switch {
	case strings.HasSuffix(key, ".mp4"):
		return "video/mp4"
	case strings.HasSuffix(key, ".webm"):
		return "video/webm"
	case strings.HasSuffix(key, ".jpg"):
		return "image/jpeg"
	case strings.HasSuffix(key, ".png"):
		return "image/png"
	case strings.HasSuffix(key, ".webp"):
		return "image/webp"
	default:
		return "application/octet-stream"
	}
}

func (d *Drive) evictCaches(key string) {
	d.tailMu.Lock()
	delete(d.tails, key)
	d.tailMu.Unlock()
	d.manifestMu.Lock()
	delete(d.manifests, key)
	d.manifestMu.Unlock()
}

func (d *Drive) getTail(key, fileID string, size int64) (tailEntry, bool) {
	d.tailMu.RLock()
	e, ok := d.tails[key]
	d.tailMu.RUnlock()
	if !ok || e.fileID != fileID || e.size != size {
		return tailEntry{}, false
	}
	return e, true
}

func (d *Drive) putTail(key string, e tailEntry) {
	d.tailMu.Lock()
	if len(d.tails) >= driveTailCacheMaxItems {
		d.tails = make(map[string]tailEntry)
	}
	d.tails[key] = e
	d.tailMu.Unlock()
}

func (d *Drive) getManifestCached(key string) (*driveHLSManifest, bool) {
	d.manifestMu.RLock()
	m, ok := d.manifests[key]
	d.manifestMu.RUnlock()
	return m, ok
}

func (d *Drive) putManifestCached(key string, m *driveHLSManifest) {
	d.manifestMu.Lock()
	if len(d.manifests) >= 128 {
		d.manifests = make(map[string]*driveHLSManifest)
	}
	d.manifests[key] = m
	d.manifestMu.Unlock()
}

// Put streams a video or manga image into Google Drive.
func (d *Drive) Put(ctx context.Context, key string, input io.Reader) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	d.evictCaches(key)
	_, err := d.client.Put(ctx, key, contentTypeForKey(key), input)
	return err
}

// Open returns a seekable File backed by HTTP Range requests against Google Drive.
func (d *Drive) Open(ctx context.Context, key string) (File, error) {
	if err := d.validateKey(key); err != nil {
		return nil, err
	}
	info, err := d.client.Stat(ctx, key)
	if err != nil {
		if errors.Is(err, gdrive.ErrNotFound) {
			return nil, os.ErrNotExist
		}
		return nil, err
	}
	return &driveFile{
		store: d,
		ctx:   ctx,
		key:   key,
		info:  info,
		fresh: true,
	}, nil
}

// Delete removes the object from Google Drive, its HLS segment subfolder if
// applicable, and any local upload session metadata.
func (d *Drive) Delete(ctx context.Context, key string) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	if !d.images {
		if m, err := d.loadManifest(ctx, key); err == nil && m.FolderID != "" {
			_ = d.client.DeleteByID(ctx, m.FolderID)
		}
	}
	d.evictCaches(key)
	d.cleanSessionFiles(key)
	return d.client.Delete(ctx, key)
}

// CheckSpace verifies Google Drive storage quota has room for the upload and HLS output.
func (d *Drive) CheckSpace(ctx context.Context, size int64) error {
	return d.client.CheckQuota(ctx, size*2)
}

func (d *Drive) sessionPath(key string) string {
	return filepath.Join(d.stagingDir, key+".session")
}

func (d *Drive) tailPath(key string) string {
	return filepath.Join(d.stagingDir, key+".tail")
}

func (d *Drive) cleanSessionFiles(key string) {
	if d.stagingDir == "" {
		return
	}
	_ = os.Remove(d.sessionPath(key))
	_ = os.Remove(d.tailPath(key))
	_ = os.Remove(filepath.Join(d.stagingDir, key+".upload"))
}

func (d *Drive) loadSession(key string) (driveUploadSessionState, error) {
	raw, err := os.ReadFile(d.sessionPath(key))
	if err != nil {
		return driveUploadSessionState{}, err
	}
	var st driveUploadSessionState
	if err := json.Unmarshal(raw, &st); err != nil {
		return driveUploadSessionState{}, err
	}
	return st, nil
}

func (d *Drive) saveSession(key string, st driveUploadSessionState) error {
	raw, err := json.Marshal(st)
	if err != nil {
		return err
	}
	tmp := d.sessionPath(key) + ".tmp"
	if err := os.WriteFile(tmp, raw, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, d.sessionPath(key))
}

// WriteChunk streams 256 KiB-aligned upload chunks directly to a Google Drive
// resumable upload session so the app server never buffers the full video on disk.
// Only an unaligned final tail (< 8 MiB) is held briefly until FinishUpload.
func (d *Drive) WriteChunk(ctx context.Context, key string, offset int64, input io.Reader) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	if d.stagingDir == "" {
		return errors.New("video staging directory is not configured")
	}
	if offset < 0 {
		return errors.New("negative chunk offset")
	}
	chunk, err := io.ReadAll(input)
	if err != nil {
		return err
	}
	if len(chunk) == 0 {
		return nil
	}
	ct := contentTypeForKey(key)

	var st driveUploadSessionState
	if offset == 0 {
		// Start a fresh Google Drive resumable upload session on offset 0.
		d.cleanSessionFiles(key)
		uri, err := d.client.StartResumableUpload(ctx, key, ct)
		if err != nil {
			return err
		}
		st = driveUploadSessionState{SessionURI: uri, ContentType: ct}
	} else {
		st, err = d.loadSession(key)
		if err != nil {
			return fmt.Errorf("load upload session: %w", err)
		}
		if st.SentBytes < offset {
			return errors.New("missing previous upload chunk")
		}
	}

	// If the chunk is a multiple of 256 KiB (all standard 8 MiB chunks), send it
	// immediately to Google Drive without writing anything to app disk.
	if len(chunk)%driveMinResumableChunk == 0 {
		sendOffset := offset
		payload := chunk
		if st.SentBytes > offset {
			// Handle chunk retry idempotently by querying Drive's actual offset.
			remoteOff, done, qerr := d.client.QueryResumableOffset(ctx, st.SessionURI)
			if qerr == nil {
				if done || remoteOff >= offset+int64(len(chunk)) {
					return nil
				}
				if remoteOff > offset {
					delta := remoteOff - offset
					if delta%driveMinResumableChunk == 0 && delta < int64(len(chunk)) {
						sendOffset = remoteOff
						payload = chunk[delta:]
					}
				}
			}
		}
		if _, _, err := d.client.UploadResumableChunk(ctx, st.SessionURI, st.ContentType, sendOffset, payload, -1); err != nil {
			return err
		}
		st.SentBytes = offset + int64(len(chunk))
		st.TailOffset = 0
		st.TailSize = 0
		_ = os.Remove(d.tailPath(key))
		return d.saveSession(key, st)
	}

	// Unaligned chunk (only possible on the final < 8 MiB chunk): hold only this
	// small tail until FinishUpload knows the exact total file size.
	if err := os.WriteFile(d.tailPath(key), chunk, 0600); err != nil {
		return err
	}
	st.TailOffset = offset
	st.TailSize = int64(len(chunk))
	return d.saveSession(key, st)
}

// FinishUpload finalizes the Google Drive resumable upload session.
func (d *Drive) FinishUpload(ctx context.Context, key string, size int64) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	if d.stagingDir == "" {
		return errors.New("video staging directory is not configured")
	}
	// Retry safety: if a previous FinishUpload already succeeded, return nil.
	if st, err := d.client.Stat(ctx, key); err == nil && st.Size == size {
		d.cleanSessionFiles(key)
		return nil
	}
	st, err := d.loadSession(key)
	if err != nil {
		return err
	}

	var tail []byte
	var finalOffset int64
	if st.TailSize > 0 {
		if st.TailOffset+st.TailSize != size || st.TailOffset != st.SentBytes {
			return errors.New("incomplete uploaded video")
		}
		tail, err = os.ReadFile(d.tailPath(key))
		if err != nil {
			return err
		}
		if int64(len(tail)) != st.TailSize {
			return errors.New("incomplete uploaded video")
		}
		finalOffset = st.TailOffset
	} else {
		if st.SentBytes != size {
			return errors.New("incomplete uploaded video")
		}
		finalOffset = size
	}

	info, _, err := d.client.UploadResumableChunk(ctx, st.SessionURI, st.ContentType, finalOffset, tail, size)
	if err != nil {
		return err
	}
	d.client.CacheAndCleanupKey(ctx, key, info)
	d.evictCaches(key)
	d.cleanSessionFiles(key)
	return nil
}

// AbortUpload removes local upload session files for a cancelled upload.
func (d *Drive) AbortUpload(_ context.Context, key string) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	d.cleanSessionFiles(key)
	return nil
}

const driveMultipartSegmentLimit = 16 * 1024 * 1024

// CreateHLSFolder creates a dedicated subfolder inside GDRIVE_VIDEO_FOLDER_ID
// where one or more workers can upload encrypted .ts segments for key.
func (d *Drive) CreateHLSFolder(ctx context.Context, key string) (string, error) {
	if err := d.validateKey(key); err != nil {
		return "", err
	}
	var rnd [4]byte
	_, _ = rand.Read(rnd[:])
	folderName := fmt.Sprintf("%s.hls-%s", key, hex.EncodeToString(rnd[:]))
	return d.client.EnsureFolder(ctx, folderName)
}

// PutHLSSegmentToFolder uploads one encrypted .ts segment into folderID using
// single-request multipart upload for segments <= 16 MiB (2x fewer round trips).
func (d *Drive) PutHLSSegmentToFolder(ctx context.Context, folderID, name string, r io.Reader, size int64) (HLSAssetRef, error) {
	if !segmentPattern.MatchString(name) {
		return HLSAssetRef{}, errors.New("invalid HLS segment name")
	}
	if size <= 0 || size > 32*1024*1024 {
		return HLSAssetRef{}, errors.New("HLS segment must be between 1 byte and 32 MiB")
	}
	if size <= driveMultipartSegmentLimit {
		data, err := io.ReadAll(io.LimitReader(r, size+1))
		if err != nil {
			return HLSAssetRef{}, err
		}
		if int64(len(data)) != size {
			return HLSAssetRef{}, io.ErrUnexpectedEOF
		}
		sum := sha256.Sum256(data)
		info, err := d.client.PutInFolderMultipart(ctx, folderID, name, name, "video/mp2t", data)
		if err != nil {
			return HLSAssetRef{}, fmt.Errorf("upload HLS segment %s: %w", name, err)
		}
		return HLSAssetRef{
			FileID: info.ID,
			Size:   size,
			SHA256: hex.EncodeToString(sum[:]),
		}, nil
	}
	hasher := sha256.New()
	info, err := d.client.PutInFolder(ctx, folderID, name, name, "video/mp2t", io.TeeReader(r, hasher))
	if err != nil {
		return HLSAssetRef{}, fmt.Errorf("upload HLS segment %s: %w", name, err)
	}
	return HLSAssetRef{
		FileID: info.ID,
		Size:   size,
		SHA256: hex.EncodeToString(hasher.Sum(nil)),
	}, nil
}

// CommitHLSManifest persists the stitched HLS manifest JSON under key.
func (d *Drive) CommitHLSManifest(ctx context.Context, key, folderID, playlist string, assets map[string]HLSAssetRef) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	if len(playlist) > 1024*1024 || !strings.HasPrefix(playlist, "#EXTM3U") {
		return errors.New("invalid HLS playlist")
	}
	if len(assets) == 0 {
		return errors.New("no HLS segments uploaded")
	}
	copied := make(map[string]HLSAssetRef, len(assets))
	for k, v := range assets {
		copied[k] = v
	}
	m := &driveHLSManifest{
		Format:   driveHLSManifestFormat,
		FolderID: folderID,
		Playlist: playlist,
		Assets:   copied,
	}
	raw, err := json.Marshal(m)
	if err != nil {
		return err
	}
	if len(raw) > 4*1024*1024 {
		return errors.New("HLS manifest too large")
	}
	if old, err := d.loadManifest(ctx, key); err == nil && old.FolderID != "" && old.FolderID != folderID {
		defer d.client.DeleteByID(context.Background(), old.FolderID)
	}
	if _, err := d.client.Put(ctx, key, "application/json", bytes.NewReader(raw)); err != nil {
		return err
	}
	d.evictCaches(key)
	d.putManifestCached(key, m)
	return nil
}

// DeleteHLSFolder removes a temporary or aborted HLS segment subfolder in 1 API call.
func (d *Drive) DeleteHLSFolder(ctx context.Context, folderID string) error {
	if folderID == "" {
		return nil
	}
	return d.client.DeleteByID(ctx, folderID)
}

// BeginHLS opens an incremental HLS publisher backed by a dedicated Google Drive subfolder.
func (d *Drive) BeginHLS(ctx context.Context, key string) (HLSPublisher, error) {
	folderID, err := d.CreateHLSFolder(ctx, key)
	if err != nil {
		return nil, err
	}
	return &driveHLSPublisher{
		drive:    d,
		key:      key,
		folderID: folderID,
		assets:   make(map[string]HLSAssetRef),
	}, nil
}

type driveHLSPublisher struct {
	drive    *Drive
	key      string
	folderID string
	mu       sync.Mutex
	assets   map[string]HLSAssetRef
}

func (p *driveHLSPublisher) PutSegment(ctx context.Context, name string, r io.Reader, size int64) error {
	ref, err := p.drive.PutHLSSegmentToFolder(ctx, p.folderID, name, r, size)
	if err != nil {
		return err
	}
	p.mu.Lock()
	p.assets[name] = ref
	p.mu.Unlock()
	return nil
}

func (p *driveHLSPublisher) Commit(ctx context.Context, playlist string) error {
	p.mu.Lock()
	assets := make(map[string]HLSAssetRef, len(p.assets))
	for k, v := range p.assets {
		assets[k] = v
	}
	p.mu.Unlock()
	return p.drive.CommitHLSManifest(ctx, p.key, p.folderID, playlist, assets)
}

func (p *driveHLSPublisher) Abort(ctx context.Context) error {
	return p.drive.DeleteHLSFolder(ctx, p.folderID)
}

// PublishHLS implements HLSAssets for batch directory publication when callers
// already generated segments on disk.
func (d *Drive) PublishHLS(ctx context.Context, key, dir string) error {
	playlist, err := os.ReadFile(filepath.Join(dir, "index.m3u8"))
	if err != nil {
		return err
	}
	pub, err := d.BeginHLS(ctx, key)
	if err != nil {
		return err
	}
	ok := false
	defer func() {
		if !ok {
			cleanupCtx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
			defer cancel()
			_ = pub.Abort(cleanupCtx)
		}
	}()
	names := []string{}
	for _, line := range strings.Split(string(playlist), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if !segmentPattern.MatchString(line) {
			return errors.New("invalid HLS segment name")
		}
		names = append(names, line)
	}
	for i, name := range names {
		f, err := os.Open(filepath.Join(dir, name))
		if err != nil {
			return err
		}
		info, err := f.Stat()
		if err != nil {
			f.Close()
			return err
		}
		err = pub.PutSegment(ctx, name, f, info.Size())
		f.Close()
		if err != nil {
			return err
		}
		reportPublishProgress(ctx, i+1, len(names))
	}
	if err := pub.Commit(ctx, string(playlist)); err != nil {
		return err
	}
	ok = true
	return nil
}

func (d *Drive) loadManifest(ctx context.Context, key string) (*driveHLSManifest, error) {
	if err := d.validateKey(key); err != nil {
		return nil, err
	}
	if m, ok := d.getManifestCached(key); ok {
		return m, nil
	}
	info, err := d.client.Stat(ctx, key)
	if err != nil {
		if errors.Is(err, gdrive.ErrNotFound) {
			return nil, os.ErrNotExist
		}
		return nil, err
	}
	// Legacy ZIP bundles are larger or start with "PK".
	rc, err := d.client.GetRangeByID(ctx, info.ID, 0, min(info.Size, 2*1024*1024+1))
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	header := make([]byte, 2)
	if _, err := io.ReadFull(rc, header); err != nil {
		return nil, err
	}
	if string(header) == "PK" {
		return nil, ErrLegacyBundle
	}
	raw, err := io.ReadAll(io.LimitReader(io.MultiReader(bytes.NewReader(header), rc), 2*1024*1024+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > 2*1024*1024 {
		return nil, errors.New("HLS manifest too large")
	}
	m := &driveHLSManifest{}
	if err := json.Unmarshal(raw, m); err != nil {
		return nil, ErrLegacyBundle
	}
	if m.Format != driveHLSManifestFormat || len(m.Assets) == 0 || !strings.HasPrefix(m.Playlist, "#EXTM3U") {
		return nil, ErrLegacyBundle
	}
	d.putManifestCached(key, m)
	return m, nil
}

// OpenHLSAsset streams index.m3u8 from RAM or a single .ts segment directly
// from Google Drive by file ID (zero extra lookup calls, zero full-segment RAM buffer).
func (d *Drive) OpenHLSAsset(ctx context.Context, key, asset string) (io.ReadCloser, error) {
	m, err := d.loadManifest(ctx, key)
	if err != nil {
		return nil, err
	}
	if asset == "index.m3u8" {
		return io.NopCloser(strings.NewReader(m.Playlist)), nil
	}
	a, ok := m.Assets[asset]
	if !ok {
		return nil, os.ErrNotExist
	}
	return d.client.GetRangeByID(ctx, a.FileID, 0, -1)
}

type driveFile struct {
	store  *Drive
	ctx    context.Context
	key    string
	info   gdrive.ObjectInfo
	pos    int64
	window int64
	fresh  bool
	body   io.ReadCloser
	left   int64
	closed bool
}

func (f *driveFile) Stat() (os.FileInfo, error) {
	return driveFileInfo{name: f.key, size: f.info.Size, modTime: f.info.ModTime}, nil
}

func (f *driveFile) Seek(offset int64, whence int) (int64, error) {
	var abs int64
	switch whence {
	case io.SeekStart:
		abs = offset
	case io.SeekCurrent:
		abs = f.pos + offset
	case io.SeekEnd:
		abs = f.info.Size + offset
	default:
		return 0, errors.New("videostorage: invalid whence")
	}
	if abs < 0 {
		return 0, errors.New("videostorage: negative position")
	}
	if abs == f.pos {
		return abs, nil
	}
	if f.body != nil && abs > f.pos && abs-f.pos <= driveMaxForwardSkip && abs-f.pos < f.left {
		skip := abs - f.pos
		if n, err := io.CopyN(io.Discard, f.body, skip); err == nil && n == skip {
			f.pos = abs
			f.left -= skip
			return abs, nil
		}
	}
	f.drop()
	f.pos = abs
	f.fresh = true
	return abs, nil
}

func (f *driveFile) Read(p []byte) (int, error) {
	if f.closed {
		return 0, errors.New("videostorage: read on closed file")
	}
	if len(p) == 0 {
		return 0, nil
	}
	if f.pos >= f.info.Size {
		return 0, io.EOF
	}

	if !f.store.images && f.info.Size > 0 {
		tailStart := f.info.Size - driveTailCacheBytes
		if tailStart < 0 {
			tailStart = 0
		}
		if f.pos >= tailStart && f.body == nil {
			tail, err := f.ensureTail(tailStart)
			if err == nil && f.pos >= tail.offset {
				rel := f.pos - tail.offset
				if rel < int64(len(tail.data)) {
					n := copy(p, tail.data[rel:])
					f.pos += int64(n)
					return n, nil
				}
			}
		}
	}

	for {
		if f.pos >= f.info.Size {
			return 0, io.EOF
		}
		if f.body == nil {
			if err := f.openWindow(int64(len(p))); err != nil {
				return 0, err
			}
		}
		n, err := f.body.Read(p)
		if n > 0 {
			f.pos += int64(n)
			f.left -= int64(n)
		}
		if err != nil && !errors.Is(err, io.EOF) {
			f.drop()
			return n, err
		}
		if f.left <= 0 || errors.Is(err, io.EOF) {
			f.drop()
		}
		if n > 0 {
			return n, nil
		}
	}
}

func (f *driveFile) ensureTail(tailStart int64) (tailEntry, error) {
	if e, ok := f.store.getTail(f.key, f.info.ID, f.info.Size); ok {
		return e, nil
	}
	length := f.info.Size - tailStart
	rc, err := f.store.client.GetRange(f.ctx, f.key, tailStart, length)
	if err != nil {
		return tailEntry{}, err
	}
	data, err := io.ReadAll(io.LimitReader(rc, length+1))
	rc.Close()
	if err != nil {
		return tailEntry{}, err
	}
	e := tailEntry{
		fileID: f.info.ID,
		size:   f.info.Size,
		offset: tailStart,
		data:   data,
	}
	f.store.putTail(f.key, e)
	return e, nil
}

func (f *driveFile) openWindow(want int64) error {
	var w int64
	if f.store.images {
		w = f.info.Size - f.pos
	} else {
		w = want
		if w < driveMinStreamWindow {
			w = driveMinStreamWindow
		}
		if !f.fresh && f.window*2 > w {
			w = f.window * 2
		}
		if w > driveMaxStreamWindow {
			w = driveMaxStreamWindow
		}
	}
	remaining := f.info.Size - f.pos
	if w > remaining {
		w = remaining
	}
	rc, err := f.store.client.GetRange(f.ctx, f.key, f.pos, w)
	if err != nil {
		return err
	}
	f.body = rc
	f.left = w
	f.window = w
	f.fresh = false
	return nil
}

func (f *driveFile) drop() {
	if f.body != nil {
		f.body.Close()
		f.body = nil
	}
	f.left = 0
}

func (f *driveFile) Close() error {
	f.drop()
	f.closed = true
	return nil
}

type driveFileInfo struct {
	name    string
	size    int64
	modTime time.Time
}

func (i driveFileInfo) Name() string       { return i.name }
func (i driveFileInfo) Size() int64        { return i.size }
func (i driveFileInfo) Mode() os.FileMode  { return 0600 }
func (i driveFileInfo) ModTime() time.Time { return i.modTime }
func (i driveFileInfo) IsDir() bool        { return false }
func (i driveFileInfo) Sys() any           { return nil }

// Ensure interface compliance at compile time.
var (
	_ Store          = (*Drive)(nil)
	_ ChunkStore     = (*Drive)(nil)
	_ HLSAssets      = (*Drive)(nil)
	_ StreamingHLS   = (*Drive)(nil)
	_ DistributedHLS = (*Drive)(nil)
	_ File           = (*driveFile)(nil)
)
