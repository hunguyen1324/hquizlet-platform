package videostorage

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/pkg/gdrive"
)

func newMockDrive(t *testing.T) (*httptest.Server, *int) {
	t.Helper()
	var mu sync.Mutex
	files := map[string][]byte{}
	keyToID := map[string]string{}
	sessions := map[string]struct {
		key string
		buf bytes.Buffer
	}{}
	nextID := 0
	rangeGets := 0

	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/token":
			json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
		case r.URL.Path == "/drive/v3/about":
			json.NewEncoder(w).Encode(map[string]any{
				"storageQuota": map[string]string{"limit": "16106127360", "usage": "0"},
			})
		case r.URL.Path == "/upload/drive/v3/files" && r.Method == http.MethodPost:
			var meta struct {
				AppProperties map[string]string `json:"appProperties"`
			}
			json.NewDecoder(r.Body).Decode(&meta)
			mu.Lock()
			nextID++
			sid := strconv.Itoa(nextID)
			sessions[sid] = struct {
				key string
				buf bytes.Buffer
			}{key: meta.AppProperties["storage_key"]}
			mu.Unlock()
			w.Header().Set("Location", srv.URL+"/upload/sess/"+sid)
			w.WriteHeader(http.StatusOK)
		case strings.HasPrefix(r.URL.Path, "/upload/sess/") && r.Method == http.MethodPut:
			sid := strings.TrimPrefix(r.URL.Path, "/upload/sess/")
			chunk, _ := io.ReadAll(r.Body)
			cr := r.Header.Get("Content-Range")
			mu.Lock()
			s := sessions[sid]
			s.buf.Write(chunk)
			if strings.HasSuffix(cr, "/*") {
				sessions[sid] = s
				mu.Unlock()
				w.WriteHeader(308)
				return
			}
			nextID++
			fid := "f-" + strconv.Itoa(nextID)
			data := append([]byte(nil), s.buf.Bytes()...)
			files[fid] = data
			keyToID[s.key] = fid
			delete(sessions, sid)
			mu.Unlock()
			json.NewEncoder(w).Encode(map[string]any{
				"id":           fid,
				"name":         s.key,
				"size":         strconv.Itoa(len(data)),
				"modifiedTime": time.Now().UTC().Format(time.RFC3339),
			})
		case r.URL.Path == "/drive/v3/files" && r.Method == http.MethodGet:
			q := r.URL.Query().Get("q")
			mu.Lock()
			var list []map[string]any
			for k, fid := range keyToID {
				if strings.Contains(q, "value='"+k+"'") {
					list = append(list, map[string]any{
						"id":           fid,
						"name":         k,
						"size":         strconv.Itoa(len(files[fid])),
						"modifiedTime": time.Now().UTC().Format(time.RFC3339),
					})
				}
			}
			mu.Unlock()
			json.NewEncoder(w).Encode(map[string]any{"files": list})
		case strings.HasPrefix(r.URL.Path, "/drive/v3/files/") && r.Method == http.MethodGet:
			fid := strings.TrimPrefix(r.URL.Path, "/drive/v3/files/")
			mu.Lock()
			rangeGets++
			data, ok := files[fid]
			mu.Unlock()
			if !ok {
				http.NotFound(w, r)
				return
			}
			rng := strings.TrimPrefix(r.Header.Get("Range"), "bytes=")
			parts := strings.SplitN(rng, "-", 2)
			start, _ := strconv.Atoi(parts[0])
			end := len(data) - 1
			if len(parts) == 2 && parts[1] != "" {
				end, _ = strconv.Atoi(parts[1])
				if end >= len(data) {
					end = len(data) - 1
				}
			}
			w.WriteHeader(http.StatusPartialContent)
			w.Write(data[start : end+1])
		case strings.HasPrefix(r.URL.Path, "/drive/v3/files/") && r.Method == http.MethodDelete:
			fid := strings.TrimPrefix(r.URL.Path, "/drive/v3/files/")
			mu.Lock()
			delete(files, fid)
			for k, v := range keyToID {
				if v == fid {
					delete(keyToID, k)
				}
			}
			mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return srv, &rangeGets
}

type readerAtFile struct{ File }

func (r readerAtFile) ReadAt(p []byte, off int64) (int, error) {
	if _, err := r.Seek(off, io.SeekStart); err != nil {
		return 0, err
	}
	return io.ReadFull(r, p)
}

func TestDriveVideoHLSZipAndChunksAndMangaKeyIsolation(t *testing.T) {
	srv, rangeGets := newMockDrive(t)
	baseCfg := gdrive.Config{
		ClientID:      "cid",
		ClientSecret:  "csec",
		RefreshToken:  "rtok",
		FolderID:      "vid-folder",
		APIBaseURL:    srv.URL + "/drive/v3",
		UploadBaseURL: srv.URL + "/upload/drive/v3",
		TokenURL:      srv.URL + "/token",
	}

	videoStore, err := NewDrive(baseCfg, t.TempDir())
	if err != nil {
		t.Fatalf("NewDrive: %v", err)
	}
	mangaStore, err := NewDriveImages(baseCfg)
	if err != nil {
		t.Fatalf("NewDriveImages: %v", err)
	}

	ctx := context.Background()
	videoKey := "0123456789abcdef0123456789abcdef.mp4"
	mangaKey := "0123456789abcdef0123456789abcdef.png"

	// Key policy isolation
	if err := videoStore.Put(ctx, mangaKey, bytes.NewReader([]byte("x"))); err == nil {
		t.Fatal("video store must reject manga image key")
	}
	if err := mangaStore.Put(ctx, videoKey, bytes.NewReader([]byte("x"))); err == nil {
		t.Fatal("manga store must reject video key")
	}

	// Manga Put/Open/Delete
	pngBytes := []byte("fake-png-content-12345")
	if err := mangaStore.Put(ctx, mangaKey, bytes.NewReader(pngBytes)); err != nil {
		t.Fatalf("manga Put: %v", err)
	}
	mf, err := mangaStore.Open(ctx, mangaKey)
	if err != nil {
		t.Fatalf("manga Open: %v", err)
	}
	gotManga, _ := io.ReadAll(mf)
	mf.Close()
	if !bytes.Equal(gotManga, pngBytes) {
		t.Fatalf("manga bytes mismatch")
	}
	if err := mangaStore.Delete(ctx, mangaKey); err != nil {
		t.Fatalf("manga Delete: %v", err)
	}
	if _, err := mangaStore.Open(ctx, mangaKey); !os.IsNotExist(err) {
		t.Fatalf("expected os.ErrNotExist after delete, got %v", err)
	}

	// Build a realistic uncompressed HLS ZIP bundle (> 256 KiB so tail cache + segment streaming are both exercised)
	var zipBuf bytes.Buffer
	zw := zip.NewWriter(&zipBuf)
	seg0 := bytes.Repeat([]byte("SEGMENT0-DATA-"), 25000) // ~350 KiB
	seg1 := bytes.Repeat([]byte("SEGMENT1-DATA-"), 25000) // ~350 KiB
	for name, body := range map[string][]byte{
		"index.m3u8":        []byte("#EXTM3U\nsegment000000.ts\nsegment000001.ts\n"),
		"segment000000.ts":  seg0,
		"segment000001.ts":  seg1,
	} {
		w, _ := zw.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Store})
		w.Write(body)
	}
	zw.Close()
	bundleBytes := zipBuf.Bytes()

	// Upload via ChunkStore (2 chunks)
	if err := videoStore.CheckSpace(ctx, int64(len(bundleBytes))); err != nil {
		t.Fatalf("CheckSpace: %v", err)
	}
	half := len(bundleBytes) / 2
	if err := videoStore.WriteChunk(ctx, videoKey, 0, bytes.NewReader(bundleBytes[:half])); err != nil {
		t.Fatalf("WriteChunk 1: %v", err)
	}
	if err := videoStore.WriteChunk(ctx, videoKey, int64(half), bytes.NewReader(bundleBytes[half:])); err != nil {
		t.Fatalf("WriteChunk 2: %v", err)
	}
	if err := videoStore.FinishUpload(ctx, videoKey, int64(len(bundleBytes))); err != nil {
		t.Fatalf("FinishUpload: %v", err)
	}

	// Read HLS ZIP segments twice and verify tail cache keeps Range requests minimal
	readSegment := func(name string) []byte {
		f, err := videoStore.Open(ctx, videoKey)
		if err != nil {
			t.Fatalf("Open video: %v", err)
		}
		defer f.Close()
		info, _ := f.Stat()
		zr, err := zip.NewReader(readerAtFile{f}, info.Size())
		if err != nil {
			t.Fatalf("zip.NewReader: %v", err)
		}
		for _, entry := range zr.File {
			if entry.Name == name {
				rc, err := entry.Open()
				if err != nil {
					t.Fatalf("entry.Open: %v", err)
				}
				data, _ := io.ReadAll(rc)
				rc.Close()
				return data
			}
		}
		t.Fatalf("segment %s not found", name)
		return nil
	}

	if got := readSegment("segment000000.ts"); !bytes.Equal(got, seg0) {
		t.Fatalf("seg0 mismatch")
	}
	getsAfterFirst := *rangeGets
	if got := readSegment("segment000001.ts"); !bytes.Equal(got, seg1) {
		t.Fatalf("seg1 mismatch")
	}
	// With warm tail cache + forward-skip stream reuse, reading seg1 should take at most 1 Range GET!
	if delta := *rangeGets - getsAfterFirst; delta > 1 {
		t.Fatalf("expected <= 1 Range GET for second segment with warm tail cache, got %d", delta)
	}
}
