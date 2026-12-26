package gdrive

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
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
)

type fakeDriveServer struct {
	mu           sync.Mutex
	tokenCalls   int
	activeToken  string
	nextID       int
	files        map[string]*fakeDriveFile
	uploads      map[string]*fakeUploadSession
	quotaLimit   int64
	quotaUsage   int64
	failFirstGet bool
}

type fakeDriveFile struct {
	id         string
	name       string
	folderID   string
	storageKey string
	data       []byte
	modTime    time.Time
}

type fakeUploadSession struct {
	name       string
	folderID   string
	storageKey string
	buf        bytes.Buffer
}

func newFakeDriveServer(t *testing.T) (*fakeDriveServer, *httptest.Server) {
	t.Helper()
	f := &fakeDriveServer{
		activeToken: "tok-1",
		files:       map[string]*fakeDriveFile{},
		uploads:     map[string]*fakeUploadSession{},
		quotaLimit:  15 * 1024 * 1024 * 1024,
		quotaUsage:  1024 * 1024,
	}
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/token":
			f.mu.Lock()
			f.tokenCalls++
			tok := fmt.Sprintf("tok-%d", f.tokenCalls)
			f.activeToken = tok
			f.mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]any{
				"access_token": tok,
				"expires_in":   3600,
			})
			return
		}

		f.mu.Lock()
		expectedAuth := "Bearer " + f.activeToken
		f.mu.Unlock()
		if r.Header.Get("Authorization") != expectedAuth {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}

		switch {
		case r.URL.Path == "/drive/v3/about":
			f.mu.Lock()
			limit, usage := f.quotaLimit, f.quotaUsage
			f.mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]any{
				"storageQuota": map[string]string{
					"limit": strconv.FormatInt(limit, 10),
					"usage": strconv.FormatInt(usage, 10),
				},
			})

		case r.URL.Path == "/upload/drive/v3/files" && r.Method == http.MethodPost:
			var meta struct {
				Name          string            `json:"name"`
				Parents       []string          `json:"parents"`
				AppProperties map[string]string `json:"appProperties"`
			}
			if err := json.NewDecoder(r.Body).Decode(&meta); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			f.mu.Lock()
			f.nextID++
			sid := fmt.Sprintf("sess-%d", f.nextID)
			parent := ""
			if len(meta.Parents) > 0 {
				parent = meta.Parents[0]
			}
			f.uploads[sid] = &fakeUploadSession{
				name:       meta.Name,
				folderID:   parent,
				storageKey: meta.AppProperties["storage_key"],
			}
			f.mu.Unlock()
			w.Header().Set("Location", srv.URL+"/upload/session/"+sid)
			w.WriteHeader(http.StatusOK)

		case strings.HasPrefix(r.URL.Path, "/upload/session/") && r.Method == http.MethodPut:
			sid := strings.TrimPrefix(r.URL.Path, "/upload/session/")
			chunk, _ := io.ReadAll(r.Body)
			cr := r.Header.Get("Content-Range")
			f.mu.Lock()
			sess, ok := f.uploads[sid]
			if !ok {
				f.mu.Unlock()
				http.NotFound(w, r)
				return
			}
			sess.buf.Write(chunk)
			final := !strings.HasSuffix(cr, "/*")
			if !final {
				f.mu.Unlock()
				w.WriteHeader(308)
				return
			}
			f.nextID++
			fid := fmt.Sprintf("file-%d", f.nextID)
			data := append([]byte(nil), sess.buf.Bytes()...)
			now := time.Now().UTC()
			f.files[fid] = &fakeDriveFile{
				id:         fid,
				name:       sess.name,
				folderID:   sess.folderID,
				storageKey: sess.storageKey,
				data:       data,
				modTime:    now,
			}
			delete(f.uploads, sid)
			f.mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(driveFileResource{
				ID:           fid,
				Name:         sess.name,
				Size:         strconv.Itoa(len(data)),
				ModifiedTime: now.Format(time.RFC3339),
			})

		case r.URL.Path == "/drive/v3/files" && r.Method == http.MethodGet:
			q := r.URL.Query().Get("q")
			f.mu.Lock()
			var list []driveFileResource
			for _, file := range f.files {
				if strings.Contains(q, "'"+file.folderID+"'") && strings.Contains(q, "value='"+file.storageKey+"'") {
					list = append(list, driveFileResource{
						ID:           file.id,
						Name:         file.name,
						Size:         strconv.Itoa(len(file.data)),
						ModifiedTime: file.modTime.Format(time.RFC3339),
					})
				}
			}
			f.mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]any{"files": list})

		case strings.HasPrefix(r.URL.Path, "/drive/v3/files/") && r.Method == http.MethodGet:
			fid := strings.TrimPrefix(r.URL.Path, "/drive/v3/files/")
			f.mu.Lock()
			if f.failFirstGet {
				f.failFirstGet = false
				f.mu.Unlock()
				http.NotFound(w, r)
				return
			}
			file, ok := f.files[fid]
			f.mu.Unlock()
			if !ok {
				http.NotFound(w, r)
				return
			}
			rng := r.Header.Get("Range")
			if rng == "" {
				w.WriteHeader(http.StatusOK)
				w.Write(file.data)
				return
			}
			spec := strings.TrimPrefix(rng, "bytes=")
			parts := strings.SplitN(spec, "-", 2)
			start, _ := strconv.Atoi(parts[0])
			end := len(file.data) - 1
			if parts[1] != "" {
				end, _ = strconv.Atoi(parts[1])
				if end >= len(file.data) {
					end = len(file.data) - 1
				}
			}
			w.WriteHeader(http.StatusPartialContent)
			w.Write(file.data[start : end+1])

		case strings.HasPrefix(r.URL.Path, "/drive/v3/files/") && r.Method == http.MethodDelete:
			fid := strings.TrimPrefix(r.URL.Path, "/drive/v3/files/")
			f.mu.Lock()
			delete(f.files, fid)
			f.mu.Unlock()
			w.WriteHeader(http.StatusNoContent)

		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return f, srv
}

func TestClientPutStatRangeDelete(t *testing.T) {
	fake, srv := newFakeDriveServer(t)
	client, err := New(Config{
		ClientID:      "cid",
		ClientSecret:  "csec",
		RefreshToken:  "rtok",
		FolderID:      "folder-1",
		APIBaseURL:    srv.URL + "/drive/v3",
		UploadBaseURL: srv.URL + "/upload/drive/v3",
		TokenURL:      srv.URL + "/token",
		ChunkSize:     minResumableChunk, // 256 KiB to force multi-chunk upload
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}

	// Build a 600 KiB payload (> 2 chunks)
	payload := bytes.Repeat([]byte("0123456789abcdef"), 38400) // 614400 bytes
	ctx := context.Background()

	info, err := client.Put(ctx, "quiz-audio/test1", "audio/mpeg", bytes.NewReader(payload))
	if err != nil {
		t.Fatalf("Put: %v", err)
	}
	if info.Size != int64(len(payload)) {
		t.Fatalf("size=%d want %d", info.Size, len(payload))
	}

	// Stat should work on cache miss too
	client.cacheDelete("quiz-audio/test1")
	st, err := client.Stat(ctx, "quiz-audio/test1")
	if err != nil || st.Size != int64(len(payload)) {
		t.Fatalf("Stat after evict: %+v, err=%v", st, err)
	}

	// Partial byte range
	rc, err := client.GetRange(ctx, "quiz-audio/test1", 1000, 32)
	if err != nil {
		t.Fatalf("GetRange: %v", err)
	}
	got, _ := io.ReadAll(rc)
	rc.Close()
	if !bytes.Equal(got, payload[1000:1032]) {
		t.Fatalf("range mismatch: got %q want %q", got, payload[1000:1032])
	}

	// Stale cached fileID triggers 404 retry and recovers
	fake.mu.Lock()
	fake.failFirstGet = true
	fake.mu.Unlock()
	rc, err = client.GetRange(ctx, "quiz-audio/test1", 0, 16)
	if err != nil {
		t.Fatalf("GetRange retry: %v", err)
	}
	got, _ = io.ReadAll(rc)
	rc.Close()
	if !bytes.Equal(got, payload[:16]) {
		t.Fatalf("retry range mismatch")
	}

	// Replacing key deletes superseded version
	if _, err := client.Put(ctx, "quiz-audio/test1", "audio/mpeg", bytes.NewReader([]byte("new"))); err != nil {
		t.Fatalf("Put replace: %v", err)
	}
	fake.mu.Lock()
	count := len(fake.files)
	fake.mu.Unlock()
	if count != 1 {
		t.Fatalf("expected 1 file after replace, got %d", count)
	}

	// Delete & verify ErrNotFound
	if err := client.Delete(ctx, "quiz-audio/test1"); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := client.Stat(ctx, "quiz-audio/test1"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound after delete, got %v", err)
	}
	// Idempotent delete
	if err := client.Delete(ctx, "quiz-audio/test1"); err != nil {
		t.Fatalf("idempotent delete: %v", err)
	}
}

func TestClientCheckQuotaAndServiceAccount(t *testing.T) {
	fake, srv := newFakeDriveServer(t)

	// Generate an ephemeral RSA key for service account JWT testing.
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("rsa key: %v", err)
	}
	pemBlock := pem.EncodeToMemory(&pem.Block{
		Type:  "RSA PRIVATE KEY",
		Bytes: x509.MarshalPKCS1PrivateKey(priv),
	})
	credPath := filepath.Join(t.TempDir(), "sa.json")
	raw, _ := json.Marshal(serviceAccountKey{
		ClientEmail: "sa@test.iam.gserviceaccount.com",
		PrivateKey:  string(pemBlock),
		TokenURI:    srv.URL + "/token",
	})
	if err := os.WriteFile(credPath, raw, 0600); err != nil {
		t.Fatalf("write sa.json: %v", err)
	}

	client, err := New(Config{
		CredentialsFile: credPath,
		FolderID:        "shared-folder",
		APIBaseURL:      srv.URL + "/drive/v3",
		UploadBaseURL:   srv.URL + "/upload/drive/v3",
	})
	if err != nil {
		t.Fatalf("New SA: %v", err)
	}

	if err := client.CheckQuota(context.Background(), 1024); err != nil {
		t.Fatalf("CheckQuota within limit: %v", err)
	}
	if err := client.CheckQuota(context.Background(), 20*1024*1024*1024); err == nil {
		t.Fatal("expected quota error for 20 GiB request")
	}

	// Unlimited Shared Drive (limit == 0) always passes
	fake.mu.Lock()
	fake.quotaLimit = 0
	fake.mu.Unlock()
	if err := client.CheckQuota(context.Background(), 100*1024*1024*1024); err != nil {
		t.Fatalf("unlimited quota should pass: %v", err)
	}
}
