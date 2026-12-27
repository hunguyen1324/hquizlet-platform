package videostorage

import (
	"context"
	"errors"
	"io"
	"os"
)

// FallbackStore routes all new uploads (Put, ChunkStore, StreamingHLS) to
// primary (Google Drive) while transparently falling back to legacy (SFTP /
// Sharded SFTP) when reading older manga images or videos created before
// migrating to Google Drive.
type FallbackStore struct {
	primary *Drive
	legacy  Store
}

// NewFallback wraps a primary Drive store with a read/delete fallback store.
func NewFallback(primary *Drive, legacy Store) *FallbackStore {
	return &FallbackStore{primary: primary, legacy: legacy}
}

func (f *FallbackStore) Put(ctx context.Context, key string, input io.Reader) error {
	return f.primary.Put(ctx, key, input)
}

func (f *FallbackStore) Open(ctx context.Context, key string) (File, error) {
	file, err := f.primary.Open(ctx, key)
	if err == nil {
		return file, nil
	}
	if f.legacy != nil && errors.Is(err, os.ErrNotExist) {
		return f.legacy.Open(ctx, key)
	}
	return nil, err
}

func (f *FallbackStore) Delete(ctx context.Context, key string) error {
	err := f.primary.Delete(ctx, key)
	if f.legacy != nil {
		if lerr := f.legacy.Delete(ctx, key); lerr != nil && !errors.Is(lerr, os.ErrNotExist) && err == nil {
			err = lerr
		}
	}
	return err
}

func (f *FallbackStore) CheckSpace(ctx context.Context, size int64) error {
	return f.primary.CheckSpace(ctx, size)
}

func (f *FallbackStore) WriteChunk(ctx context.Context, key string, offset int64, input io.Reader) error {
	return f.primary.WriteChunk(ctx, key, offset, input)
}

func (f *FallbackStore) FinishUpload(ctx context.Context, key string, size int64) error {
	return f.primary.FinishUpload(ctx, key, size)
}

func (f *FallbackStore) AbortUpload(ctx context.Context, key string) error {
	return f.primary.AbortUpload(ctx, key)
}

func (f *FallbackStore) BeginHLS(ctx context.Context, key string) (HLSPublisher, error) {
	return f.primary.BeginHLS(ctx, key)
}

func (f *FallbackStore) CreateHLSFolder(ctx context.Context, key string) (string, error) {
	return f.primary.CreateHLSFolder(ctx, key)
}

func (f *FallbackStore) PutHLSSegmentToFolder(ctx context.Context, folderID, name string, r io.Reader, size int64) (HLSAssetRef, error) {
	return f.primary.PutHLSSegmentToFolder(ctx, folderID, name, r, size)
}

func (f *FallbackStore) CommitHLSManifest(ctx context.Context, key, folderID, playlist string, assets map[string]HLSAssetRef) error {
	return f.primary.CommitHLSManifest(ctx, key, folderID, playlist, assets)
}

func (f *FallbackStore) DeleteHLSFolder(ctx context.Context, folderID string) error {
	return f.primary.DeleteHLSFolder(ctx, folderID)
}

func (f *FallbackStore) PublishHLS(ctx context.Context, key, dir string) error {
	return f.primary.PublishHLS(ctx, key, dir)
}

func (f *FallbackStore) OpenHLSAsset(ctx context.Context, key, asset string) (io.ReadCloser, error) {
	rc, err := f.primary.OpenHLSAsset(ctx, key, asset)
	if err == nil {
		return rc, nil
	}
	if f.legacy != nil && errors.Is(err, os.ErrNotExist) {
		if legacyHLS, ok := f.legacy.(HLSAssets); ok {
			return legacyHLS.OpenHLSAsset(ctx, key, asset)
		}
		// Let hls.go fall through to Open() -> legacy SFTP ZIP bundle.
		return nil, ErrLegacyBundle
	}
	return nil, err
}

var (
	_ Store          = (*FallbackStore)(nil)
	_ ChunkStore     = (*FallbackStore)(nil)
	_ HLSAssets      = (*FallbackStore)(nil)
	_ StreamingHLS   = (*FallbackStore)(nil)
	_ DistributedHLS = (*FallbackStore)(nil)
)
