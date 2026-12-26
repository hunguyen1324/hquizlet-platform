package videostorage

import (
	"bytes"
	"context"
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
	driveTailCacheBytes    = 256 * 1024       // 256 KiB tail covers ZIP EOCD + Central Directory
	driveTailCacheMaxItems = 64               // up to 16 MiB RAM total
	driveMinStreamWindow   = 2 * 1024 * 1024  // 2 MiB: reads ZIP local header + segment in 1 request
	driveMaxStreamWindow   = 8 * 1024 * 1024  // 8 MiB max range window
	driveMaxForwardSkip    = 4096             // reuse open HTTP stream across tiny ZIP header skips
)

type tailEntry struct {
	fileID string
	size   int64
	offset int64
	data   []byte
}

// Drive implements Store (and ChunkStore for video mode) backed by Google Drive API v3.
type Drive struct {
	images     bool
	client     *gdrive.Client
	stagingDir string

	tailMu sync.RWMutex
	tails  map[string]tailEntry
}

// NewDrive creates a Google Drive video storage backend supporting both Store and ChunkStore.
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
	}, nil
}

// NewDriveImages creates a Google Drive storage backend restricted to manga image keys.
func NewDriveImages(cfg gdrive.Config) (*Drive, error) {
	client, err := gdrive.New(cfg)
	if err != nil {
		return nil, err
	}
	return &Drive{
		images: true,
		client: client,
		tails:  make(map[string]tailEntry),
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

func (d *Drive) evictTail(key string) {
	d.tailMu.Lock()
	delete(d.tails, key)
	d.tailMu.Unlock()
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

// Put streams a video or manga image into Google Drive.
func (d *Drive) Put(ctx context.Context, key string, input io.Reader) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	d.evictTail(key)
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

// Delete removes the object from Google Drive and cleans up any staged upload file.
func (d *Drive) Delete(ctx context.Context, key string) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	d.evictTail(key)
	if d.stagingDir != "" {
		_ = os.Remove(filepath.Join(d.stagingDir, key+".upload"))
	}
	return d.client.Delete(ctx, key)
}

// CheckSpace verifies Google Drive storage quota has room for the upload and HLS output.
func (d *Drive) CheckSpace(ctx context.Context, size int64) error {
	return d.client.CheckQuota(ctx, size*2)
}

// WriteChunk appends/overwrites an upload chunk in local staging before finalizing to Google Drive.
func (d *Drive) WriteChunk(_ context.Context, key string, offset int64, input io.Reader) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	if d.stagingDir == "" {
		return errors.New("video staging directory is not configured")
	}
	path := filepath.Join(d.stagingDir, key+".upload")
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if offset < 0 || info.Size() < offset {
		return errors.New("missing previous upload chunk")
	}
	if err = f.Truncate(offset); err != nil {
		return err
	}
	if _, err = f.Seek(offset, io.SeekStart); err != nil {
		return err
	}
	if _, err = io.Copy(f, input); err != nil {
		_ = f.Truncate(offset)
		return err
	}
	return f.Close()
}

// FinishUpload validates the complete staged file and uploads it to Google Drive.
func (d *Drive) FinishUpload(ctx context.Context, key string, size int64) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	if d.stagingDir == "" {
		return errors.New("video staging directory is not configured")
	}
	// Retry safety: if a previous attempt already uploaded the exact size, succeed.
	if st, err := d.client.Stat(ctx, key); err == nil && st.Size == size {
		_ = os.Remove(filepath.Join(d.stagingDir, key+".upload"))
		return nil
	}
	path := filepath.Join(d.stagingDir, key+".upload")
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	info, err := f.Stat()
	if err != nil {
		f.Close()
		return err
	}
	if info.Size() != size {
		f.Close()
		return errors.New("incomplete uploaded video")
	}
	err = d.Put(ctx, key, f)
	f.Close()
	if err != nil {
		return err
	}
	_ = os.Remove(path)
	return nil
}

// AbortUpload removes any local staging file for a cancelled chunked upload.
func (d *Drive) AbortUpload(_ context.Context, key string) error {
	if err := d.validateKey(key); err != nil {
		return err
	}
	if d.stagingDir == "" {
		return nil
	}
	err := os.Remove(filepath.Join(d.stagingDir, key+".upload"))
	if os.IsNotExist(err) {
		return nil
	}
	return err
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
	// If seeking forward by a tiny gap inside an already-open stream (e.g. ZIP
	// local file header -> segment payload), drain the gap instead of opening a
	// second HTTP Range request to Google Drive.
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

	// Serve ZIP tail reads (EOCD & Central Directory) from RAM cache so
	// zip.NewReader does not issue extra Drive API calls per HLS segment.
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
		// Manga images are always read sequentially from start to end.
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
	_ Store      = (*Drive)(nil)
	_ ChunkStore = (*Drive)(nil)
	_ File       = (*driveFile)(nil)
	_ io.Reader  = (*bytes.Reader)(nil)
)
