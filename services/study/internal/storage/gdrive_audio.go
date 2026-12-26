package storage

import (
	"bytes"
	"context"
	"errors"
	"io"

	"github.com/hunguyen1324/hquizlet-platform/pkg/gdrive"
)

// GoogleDriveAudioStore stores and byte-range streams protected quiz audio
// files in a private Google Drive folder.
type GoogleDriveAudioStore struct {
	client *gdrive.Client
}

// NewGoogleDriveAudioStore creates a Google Drive-backed AudioBackup and ObjectRangeStore.
func NewGoogleDriveAudioStore(cfg gdrive.Config) (*GoogleDriveAudioStore, error) {
	client, err := gdrive.New(cfg)
	if err != nil {
		return nil, err
	}
	return &GoogleDriveAudioStore{client: client}, nil
}

// PutAudio uploads one immutable quiz audio payload to Google Drive.
func (g *GoogleDriveAudioStore) PutAudio(ctx context.Context, key string, data []byte, mime string) error {
	_, err := g.client.Put(ctx, key, mime, bytes.NewReader(data))
	return err
}

// Stat returns the byte length of the stored audio object.
func (g *GoogleDriveAudioStore) Stat(ctx context.Context, key string) (int64, error) {
	info, err := g.client.Stat(ctx, key)
	if err != nil {
		if errors.Is(err, gdrive.ErrNotFound) {
			return 0, ErrObjectNotFound
		}
		return 0, err
	}
	return info.Size, nil
}

// Get streams [start, start+length) from Google Drive; negative length reads to EOF.
func (g *GoogleDriveAudioStore) Get(ctx context.Context, key string, start, length int64) (io.ReadCloser, error) {
	rc, err := g.client.GetRange(ctx, key, start, length)
	if err != nil {
		if errors.Is(err, gdrive.ErrNotFound) {
			return nil, ErrObjectNotFound
		}
		return nil, err
	}
	return rc, nil
}
