package videostorage

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"testing"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/pkg/gdrive"
)

type memLegacyStore struct {
	files map[string][]byte
}

func (m *memLegacyStore) Put(_ context.Context, key string, r io.Reader) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	m.files[key] = data
	return nil
}

func (m *memLegacyStore) Open(_ context.Context, key string) (File, error) {
	data, ok := m.files[key]
	if !ok {
		return nil, os.ErrNotExist
	}
	return &memLegacyFile{Reader: bytes.NewReader(data), name: key, size: int64(len(data))}, nil
}

func (m *memLegacyStore) Delete(_ context.Context, key string) error {
	delete(m.files, key)
	return nil
}

type memLegacyFile struct {
	*bytes.Reader
	name string
	size int64
}

func (f *memLegacyFile) Close() error { return nil }
func (f *memLegacyFile) Stat() (os.FileInfo, error) {
	return driveFileInfo{name: f.name, size: f.size, modTime: time.Now()}, nil
}

func TestFallbackStoreWritesToDriveAndReadsLegacySFTP(t *testing.T) {
	srv, _, _, _ := newMockDrive(t)
	cfg := gdrive.Config{
		ClientID:      "cid",
		ClientSecret:  "csec",
		RefreshToken:  "rtok",
		FolderID:      "vid-folder",
		APIBaseURL:    srv.URL + "/drive/v3",
		UploadBaseURL: srv.URL + "/upload/drive/v3",
		TokenURL:      srv.URL + "/token",
	}

	driveImages, err := NewDriveImages(cfg)
	if err != nil {
		t.Fatalf("NewDriveImages: %v", err)
	}
	legacy := &memLegacyStore{files: map[string][]byte{
		"11111111111111111111111111111111.png": []byte("legacy-manga-page"),
	}}
	fb := NewFallback(driveImages, legacy)

	ctx := context.Background()
	// Reading old manga page falls back to legacy SFTP store seamlessly.
	f, err := fb.Open(ctx, "11111111111111111111111111111111.png")
	if err != nil {
		t.Fatalf("Open legacy: %v", err)
	}
	got, _ := io.ReadAll(f)
	f.Close()
	if string(got) != "legacy-manga-page" {
		t.Fatalf("got %q want legacy-manga-page", got)
	}

	// New writes go to primary Google Drive, never to legacy store.
	newKey := "22222222222222222222222222222222.png"
	if err := fb.Put(ctx, newKey, bytes.NewReader([]byte("new-drive-page"))); err != nil {
		t.Fatalf("Put new: %v", err)
	}
	if _, existsInLegacy := legacy.files[newKey]; existsInLegacy {
		t.Fatal("new writes must go to primary Google Drive, not legacy")
	}
	nf, err := fb.Open(ctx, newKey)
	if err != nil {
		t.Fatalf("Open new: %v", err)
	}
	gotNew, _ := io.ReadAll(nf)
	nf.Close()
	if string(gotNew) != "new-drive-page" {
		t.Fatalf("got %q want new-drive-page", gotNew)
	}

	// Delete removes from legacy too.
	if err := fb.Delete(ctx, "11111111111111111111111111111111.png"); err != nil {
		t.Fatalf("Delete legacy: %v", err)
	}
	if _, err := fb.Open(ctx, "11111111111111111111111111111111.png"); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("expected os.ErrNotExist after delete, got %v", err)
	}
}
