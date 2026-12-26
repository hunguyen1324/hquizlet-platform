package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/pkg/gdrive"
)

func TestGoogleDriveAudioStoreRoundTripAndServeContent(t *testing.T) {
	var mu sync.Mutex
	files := map[string][]byte{}
	keyToID := map[string]string{}
	sessions := map[string]struct {
		key string
		buf bytes.Buffer
	}{}
	nextID := 0

	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/token":
			json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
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
			mu.Lock()
			s := sessions[sid]
			s.buf.Write(chunk)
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
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	store, err := NewGoogleDriveAudioStore(gdrive.Config{
		ClientID:      "cid",
		ClientSecret:  "csec",
		RefreshToken:  "rtok",
		FolderID:      "audio-folder",
		APIBaseURL:    srv.URL + "/drive/v3",
		UploadBaseURL: srv.URL + "/upload/drive/v3",
		TokenURL:      srv.URL + "/token",
	})
	if err != nil {
		t.Fatalf("NewGoogleDriveAudioStore: %v", err)
	}

	ctx := context.Background()
	if _, err := store.Stat(ctx, "quiz-audio/missing"); !errors.Is(err, ErrObjectNotFound) {
		t.Fatalf("expected ErrObjectNotFound, got %v", err)
	}

	audio := bytes.Repeat([]byte("MP3AUDIO"), 1024)
	if err := store.PutAudio(ctx, "quiz-audio/abc", audio, "audio/mpeg"); err != nil {
		t.Fatalf("PutAudio: %v", err)
	}

	rc, err := newRangeReader(ctx, store, "quiz-audio/abc")
	if err != nil {
		t.Fatalf("newRangeReader: %v", err)
	}
	defer rc.Close()

	req := httptest.NewRequest(http.MethodGet, "/v1/quiz-audio", nil)
	req.Header.Set("Range", "bytes=100-199")
	rec := httptest.NewRecorder()
	http.ServeContent(rec, req, "abc.mp3", time.Time{}, rc)
	if rec.Code != http.StatusPartialContent {
		t.Fatalf("status=%d want 206", rec.Code)
	}
	if !bytes.Equal(rec.Body.Bytes(), audio[100:200]) {
		t.Fatalf("body mismatch")
	}
}
