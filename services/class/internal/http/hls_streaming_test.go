package http

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
)

type memoryStreamingHLSStore struct {
	chunkTestStore
	mu        sync.Mutex
	playlists map[string]string
	segments  map[string]map[string][]byte
	aborted   int
}

func newMemoryStreamingHLSStore() *memoryStreamingHLSStore {
	return &memoryStreamingHLSStore{
		playlists: map[string]string{},
		segments:  map[string]map[string][]byte{},
	}
}

func (s *memoryStreamingHLSStore) PublishHLS(context.Context, string, string) error { return nil }

func (s *memoryStreamingHLSStore) OpenHLSAsset(_ context.Context, key, asset string) (io.ReadCloser, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if asset == "index.m3u8" {
		pl, ok := s.playlists[key]
		if !ok {
			return nil, os.ErrNotExist
		}
		return io.NopCloser(strings.NewReader(pl)), nil
	}
	body, ok := s.segments[key][asset]
	if !ok {
		return nil, os.ErrNotExist
	}
	return io.NopCloser(bytes.NewReader(body)), nil
}

func (s *memoryStreamingHLSStore) BeginHLS(_ context.Context, key string) (videostorage.HLSPublisher, error) {
	return &memHLSPublisher{store: s, key: key, segs: map[string][]byte{}}, nil
}

type memHLSPublisher struct {
	store *memoryStreamingHLSStore
	key   string
	mu    sync.Mutex
	segs  map[string][]byte
}

func (p *memHLSPublisher) PutSegment(_ context.Context, name string, r io.Reader, size int64) error {
	raw, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	if int64(len(raw)) != size {
		return io.ErrUnexpectedEOF
	}
	p.mu.Lock()
	p.segs[name] = raw
	p.mu.Unlock()
	return nil
}

func (p *memHLSPublisher) Commit(_ context.Context, playlist string) error {
	p.store.mu.Lock()
	p.store.playlists[p.key] = playlist
	p.store.segments[p.key] = p.segs
	p.store.mu.Unlock()
	return nil
}

func (p *memHLSPublisher) Abort(context.Context) error {
	p.store.mu.Lock()
	p.store.aborted++
	p.store.mu.Unlock()
	return nil
}

func TestBackpressureGatePausesAndResumes(t *testing.T) {
	gate := newHLSBackpressureGate(100)
	gate.SetPending(150)

	unblocked := make(chan struct{})
	go func() {
		if err := gate.Wait(context.Background()); err == nil {
			close(unblocked)
		}
	}()

	select {
	case <-unblocked:
		t.Fatal("gate should block while pending >= cap")
	case <-time.After(30 * time.Millisecond):
	}

	gate.SetPending(50)
	select {
	case <-unblocked:
	case <-time.After(time.Second):
		t.Fatal("gate did not unblock after pending dropped below cap")
	}
}

func TestStreamingHLSUploadAdmissionAllowsLargeVideoOnSmallDisk(t *testing.T) {
	h, m, _ := privateTestHandler(t, "owner")
	h.videoStore = newMemoryStreamingHLSStore()
	h.videoMaxBytes = maxChunkedVideoBytes

	m.ExpectBegin()
	m.ExpectExec("SELECT pg_advisory_xact_lock").WillReturnResult(sqlmock.NewResult(0, 0))
	m.ExpectQuery("SELECT COALESCE\\(sum\\(size_bytes\\),0\\)").WillReturnRows(sqlmock.NewRows([]string{"reserved"}).AddRow(0))
	m.ExpectExec("INSERT INTO class_video_uploads").WillReturnResult(sqlmock.NewResult(1, 1))
	m.ExpectCommit()

	// 800 MiB video: accepted on StreamingHLS store without needing 4.5 GiB local /tmp.
	body := `{"title":"Big Lecture","size":838860800,"contentType":"video/mp4","audience":"all"}`
	r := httptest.NewRequest(http.MethodPost, "/v1/classes/1/videos/uploads", strings.NewReader(body))
	r.Header.Set("X-User-ID", "2")
	w := httptest.NewRecorder()
	h.videoRouter(w, r, 1, []string{"uploads"})
	if w.Code != http.StatusCreated {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	if err := m.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestPutHLSStreamingEndToEnd(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg required")
	}
	h, _, _ := privateTestHandler(t, "owner")
	store := newMemoryStreamingHLSStore()
	h.videoStore = store
	h.videoMaxBytes = maxChunkedVideoBytes
	srcKey := strings.Repeat("a", 32) + ".mp4"
	outKey := strings.Repeat("a", 32) + ".webm"
	if err := store.Put(context.Background(), srcKey, bytes.NewReader(realVideoFixture(t))); err != nil {
		t.Fatalf("seed source: %v", err)
	}
	srcFile, err := store.Open(context.Background(), srcKey)
	if err != nil {
		t.Fatalf("open source: %v", err)
	}
	defer srcFile.Close()

	if err := h.putHLSStreaming(context.Background(), outKey, srcFile, store, nil); err != nil {
		t.Fatalf("putHLSStreaming: %v", err)
	}

	rc, err := store.OpenHLSAsset(context.Background(), outKey, "index.m3u8")
	if err != nil {
		t.Fatalf("OpenHLSAsset index.m3u8: %v", err)
	}
	pl, _ := io.ReadAll(rc)
	rc.Close()
	if !strings.HasPrefix(string(pl), "#EXTM3U") || !strings.Contains(string(pl), "segment000000.ts") {
		t.Fatalf("unexpected playlist:\n%s", pl)
	}
	segRC, err := store.OpenHLSAsset(context.Background(), outKey, "segment000000.ts")
	if err != nil {
		t.Fatalf("OpenHLSAsset segment000000.ts: %v", err)
	}
	segBytes, _ := io.ReadAll(segRC)
	segRC.Close()
	if len(segBytes) == 0 {
		t.Fatal("empty segment")
	}
}
