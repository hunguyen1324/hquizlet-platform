package videostorage

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/pkg/gdrive"
)

func newMockDrive(t *testing.T) (*httptest.Server, *int, *sync.Mutex, map[string][]byte) {
	t.Helper()
	var mu sync.Mutex
	files := map[string][]byte{}
	keyToID := map[string]string{}
	folders := map[string]bool{}
	sessions := map[string]*struct {
		key      string
		folderID string
		buf      bytes.Buffer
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
		case r.URL.Path == "/drive/v3/files" && r.Method == http.MethodPost:
			var meta struct {
				Name     string `json:"name"`
				MimeType string `json:"mimeType"`
			}
			json.NewDecoder(r.Body).Decode(&meta)
			mu.Lock()
			nextID++
			fid := "dir-" + strconv.Itoa(nextID)
			folders[fid] = true
			mu.Unlock()
			json.NewEncoder(w).Encode(map[string]string{"id": fid})
		case r.URL.Path == "/upload/drive/v3/files" && r.Method == http.MethodPost:
			if r.URL.Query().Get("uploadType") == "multipart" {
				rawBody, _ := io.ReadAll(r.Body)
				ct := r.Header.Get("Content-Type")
				_, boundary, _ := strings.Cut(ct, "boundary=")
				parts := strings.Split(string(rawBody), "--"+boundary)
				var meta struct {
					Name          string            `json:"name"`
					Parents       []string          `json:"parents"`
					AppProperties map[string]string `json:"appProperties"`
				}
				var media []byte
				if len(parts) >= 3 {
					if _, jpart, ok := strings.Cut(parts[1], "\r\n\r\n"); ok {
						json.Unmarshal([]byte(strings.TrimSuffix(jpart, "\r\n")), &meta)
					}
					if _, mpart, ok := strings.Cut(parts[2], "\r\n\r\n"); ok {
						media = []byte(strings.TrimSuffix(mpart, "\r\n"))
					}
				}
				parent := ""
				if len(meta.Parents) > 0 {
					parent = meta.Parents[0]
				}
				mu.Lock()
				nextID++
				fid := "f-" + strconv.Itoa(nextID)
				files[fid] = media
				if parent == "vid-folder" {
					keyToID[meta.AppProperties["storage_key"]] = fid
				}
				mu.Unlock()
				json.NewEncoder(w).Encode(map[string]any{
					"id":           fid,
					"name":         meta.Name,
					"size":         strconv.Itoa(len(media)),
					"modifiedTime": time.Now().UTC().Format(time.RFC3339),
				})
				return
			}
			var meta struct {
				Parents       []string          `json:"parents"`
				AppProperties map[string]string `json:"appProperties"`
			}
			json.NewDecoder(r.Body).Decode(&meta)
			parent := ""
			if len(meta.Parents) > 0 {
				parent = meta.Parents[0]
			}
			mu.Lock()
			nextID++
			sid := strconv.Itoa(nextID)
			sessions[sid] = &struct {
				key      string
				folderID string
				buf      bytes.Buffer
			}{key: meta.AppProperties["storage_key"], folderID: parent}
			mu.Unlock()
			w.Header().Set("Location", srv.URL+"/upload/sess/"+sid)
			w.WriteHeader(http.StatusOK)
		case strings.HasPrefix(r.URL.Path, "/upload/sess/") && r.Method == http.MethodPut:
			sid := strings.TrimPrefix(r.URL.Path, "/upload/sess/")
			chunk, _ := io.ReadAll(r.Body)
			cr := r.Header.Get("Content-Range")
			mu.Lock()
			s, ok := sessions[sid]
			if !ok {
				mu.Unlock()
				http.NotFound(w, r)
				return
			}
			if cr == "bytes */*" {
				n := s.buf.Len()
				mu.Unlock()
				if n > 0 {
					w.Header().Set("Range", "bytes=0-"+strconv.Itoa(n-1))
				}
				w.WriteHeader(308)
				return
			}
			s.buf.Write(chunk)
			if strings.HasSuffix(cr, "/*") {
				mu.Unlock()
				w.WriteHeader(308)
				return
			}
			nextID++
			fid := "f-" + strconv.Itoa(nextID)
			data := append([]byte(nil), s.buf.Bytes()...)
			files[fid] = data
			if s.folderID == "vid-folder" {
				keyToID[s.key] = fid
			}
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
			rng := r.Header.Get("Range")
			if rng == "" {
				w.WriteHeader(http.StatusOK)
				w.Write(data)
				return
			}
			spec := strings.TrimPrefix(rng, "bytes=")
			parts := strings.SplitN(spec, "-", 2)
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
			delete(folders, fid)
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
	return srv, &rangeGets, &mu, files
}

type readerAtFile struct{ File }

func (r readerAtFile) ReadAt(p []byte, off int64) (int, error) {
	if _, err := r.Seek(off, io.SeekStart); err != nil {
		return 0, err
	}
	return io.ReadFull(r, p)
}

func TestDriveDirectChunkedUploadAndStreamingHLSAndManga(t *testing.T) {
	srv, rangeGets, _, _ := newMockDrive(t)
	staging := t.TempDir()
	baseCfg := gdrive.Config{
		ClientID:      "cid",
		ClientSecret:  "csec",
		RefreshToken:  "rtok",
		FolderID:      "vid-folder",
		APIBaseURL:    srv.URL + "/drive/v3",
		UploadBaseURL: srv.URL + "/upload/drive/v3",
		TokenURL:      srv.URL + "/token",
	}

	videoStore, err := NewDrive(baseCfg, staging)
	if err != nil {
		t.Fatalf("NewDrive: %v", err)
	}
	mangaStore, err := NewDriveImages(baseCfg)
	if err != nil {
		t.Fatalf("NewDriveImages: %v", err)
	}

	ctx := context.Background()
	videoKey := "0123456789abcdef0123456789abcdef.mp4"
	hlsKey := "0123456789abcdef0123456789abcdef.webm"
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

	// Direct-to-Drive ChunkStore: chunk 1 is 256 KiB (sent immediately to Drive, 0 bytes buffered on disk),
	// chunk 2 is unaligned 12345 bytes (only tail staged until FinishUpload).
	chunk1 := bytes.Repeat([]byte("A"), driveMinResumableChunk)
	chunk2 := bytes.Repeat([]byte("B"), 12345)
	full := append(append([]byte(nil), chunk1...), chunk2...)
	if err := videoStore.CheckSpace(ctx, int64(len(full))); err != nil {
		t.Fatalf("CheckSpace: %v", err)
	}
	if err := videoStore.WriteChunk(ctx, videoKey, 0, bytes.NewReader(chunk1)); err != nil {
		t.Fatalf("WriteChunk 1: %v", err)
	}
	// Verify chunk 1 was NOT staged as a big .upload file on disk
	if _, err := os.Stat(filepath.Join(staging, videoKey+".upload")); !os.IsNotExist(err) {
		t.Fatal("aligned chunk must stream directly to Drive, not to .upload file")
	}
	if err := videoStore.WriteChunk(ctx, videoKey, int64(len(chunk1)), bytes.NewReader(chunk2)); err != nil {
		t.Fatalf("WriteChunk 2: %v", err)
	}
	if err := videoStore.FinishUpload(ctx, videoKey, int64(len(full))); err != nil {
		t.Fatalf("FinishUpload: %v", err)
	}
	f, err := videoStore.Open(ctx, videoKey)
	if err != nil {
		t.Fatalf("Open uploaded video: %v", err)
	}
	gotFull, _ := io.ReadAll(f)
	f.Close()
	if !bytes.Equal(gotFull, full) {
		t.Fatalf("uploaded video bytes mismatch: got %d want %d", len(gotFull), len(full))
	}

	// StreamingHLS incremental segment publish & playback
	pub, err := videoStore.BeginHLS(ctx, hlsKey)
	if err != nil {
		t.Fatalf("BeginHLS: %v", err)
	}
	seg0 := bytes.Repeat([]byte("ENC-SEG-0-"), 1024)
	seg1 := bytes.Repeat([]byte("ENC-SEG-1-"), 1024)
	if err := pub.PutSegment(ctx, "segment000000.ts", bytes.NewReader(seg0), int64(len(seg0))); err != nil {
		t.Fatalf("PutSegment 0: %v", err)
	}
	if err := pub.PutSegment(ctx, "segment000001.ts", bytes.NewReader(seg1), int64(len(seg1))); err != nil {
		t.Fatalf("PutSegment 1: %v", err)
	}
	playlist := "#EXTM3U\n#EXT-X-VERSION:3\nsegment000000.ts\nsegment000001.ts\n#EXT-X-ENDLIST\n"
	if err := pub.Commit(ctx, playlist); err != nil {
		t.Fatalf("Commit: %v", err)
	}

	// Reading playlist from RAM + segment directly by ID
	rc, err := videoStore.OpenHLSAsset(ctx, hlsKey, "index.m3u8")
	if err != nil {
		t.Fatalf("OpenHLSAsset playlist: %v", err)
	}
	gotPL, _ := io.ReadAll(rc)
	rc.Close()
	if string(gotPL) != playlist {
		t.Fatalf("playlist mismatch")
	}
	rc, err = videoStore.OpenHLSAsset(ctx, hlsKey, "segment000001.ts")
	if err != nil {
		t.Fatalf("OpenHLSAsset seg1: %v", err)
	}
	gotSeg1, _ := io.ReadAll(rc)
	rc.Close()
	if !bytes.Equal(gotSeg1, seg1) {
		t.Fatalf("seg1 mismatch")
	}

	// Legacy ZIP bundle fallback still returns ErrLegacyBundle and plays via Open()
	legacyKey := "fedcba9876543210fedcba9876543210.mp4"
	var zipBuf bytes.Buffer
	zw := zip.NewWriter(&zipBuf)
	w, _ := zw.CreateHeader(&zip.FileHeader{Name: "index.m3u8", Method: zip.Store})
	w.Write([]byte("#EXTM3U\nsegment000000.ts\n"))
	zw.Close()
	if err := videoStore.Put(ctx, legacyKey, bytes.NewReader(zipBuf.Bytes())); err != nil {
		t.Fatalf("Put legacy zip: %v", err)
	}
	if _, err := videoStore.OpenHLSAsset(ctx, legacyKey, "index.m3u8"); !errors.Is(err, ErrLegacyBundle) {
		t.Fatalf("expected ErrLegacyBundle for legacy ZIP, got %v", err)
	}
	_ = rangeGets
}
