package http

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
)

type memoryDistributedHLSStore struct {
	*memoryStreamingHLSStore
	dmu      sync.Mutex
	folders  map[string]map[string][]byte
	nextID   int
	deletedF []string
}

func newMemoryDistributedHLSStore() *memoryDistributedHLSStore {
	return &memoryDistributedHLSStore{
		memoryStreamingHLSStore: newMemoryStreamingHLSStore(),
		folders:                 map[string]map[string][]byte{},
	}
}

func (s *memoryDistributedHLSStore) CreateHLSFolder(_ context.Context, key string) (string, error) {
	s.dmu.Lock()
	defer s.dmu.Unlock()
	s.nextID++
	fid := "folder-" + key
	s.folders[fid] = map[string][]byte{}
	return fid, nil
}

func (s *memoryDistributedHLSStore) PutHLSSegmentToFolder(_ context.Context, folderID, name string, r io.Reader, size int64) (videostorage.HLSAssetRef, error) {
	raw, err := io.ReadAll(r)
	if err != nil {
		return videostorage.HLSAssetRef{}, err
	}
	if int64(len(raw)) != size {
		return videostorage.HLSAssetRef{}, io.ErrUnexpectedEOF
	}
	sum := sha256.Sum256(raw)
	s.dmu.Lock()
	defer s.dmu.Unlock()
	s.nextID++
	fileID := "seg-" + name
	s.folders[folderID][fileID] = raw
	return videostorage.HLSAssetRef{FileID: fileID, Size: size, SHA256: hex.EncodeToString(sum[:])}, nil
}

func (s *memoryDistributedHLSStore) CommitHLSManifest(_ context.Context, key, folderID, playlist string, assets map[string]videostorage.HLSAssetRef) error {
	s.dmu.Lock()
	segs := map[string][]byte{}
	for name, ref := range assets {
		segs[name] = s.folders[folderID][ref.FileID]
	}
	s.dmu.Unlock()
	s.mu.Lock()
	s.playlists[key] = playlist
	s.segments[key] = segs
	s.mu.Unlock()
	return nil
}

func (s *memoryDistributedHLSStore) DeleteHLSFolder(_ context.Context, folderID string) error {
	s.dmu.Lock()
	defer s.dmu.Unlock()
	delete(s.folders, folderID)
	s.deletedF = append(s.deletedF, folderID)
	return nil
}

func TestStitchDistributedPlaylistAndRewriteHLS(t *testing.T) {
	parts := []stitchedPart{
		{
			PartIndex: 1,
			IVHex:     hlsPartIV("out.webm", 1),
			Segments: []distributedSegmentRecord{
				{Name: "segment001000.ts", FileID: "f2", Size: 2048, SHA256: strings.Repeat("b", 64), Duration: 10.0},
			},
		},
		{
			PartIndex: 0,
			IVHex:     hlsPartIV("out.webm", 0),
			Segments: []distributedSegmentRecord{
				{Name: "segment000000.ts", FileID: "f1", Size: 1024, SHA256: strings.Repeat("a", 64), Duration: 9.5},
			},
		},
	}
	playlist, assets, err := stitchDistributedPlaylist(parts)
	if err != nil {
		t.Fatalf("stitch: %v", err)
	}
	if len(assets) != 2 {
		t.Fatalf("expected 2 assets, got %d", len(assets))
	}
	if !strings.Contains(playlist, "#EXT-X-DISCONTINUITY") {
		t.Fatalf("expected discontinuity between parts:\n%s", playlist)
	}
	if strings.Index(playlist, "segment000000.ts") > strings.Index(playlist, "segment001000.ts") {
		t.Fatalf("parts out of order:\n%s", playlist)
	}
	rewritten, err := rewriteHLS(playlist, "test-ticket")
	if err != nil {
		t.Fatalf("rewriteHLS rejected stitched playlist: %v\n%s", err, playlist)
	}
	if strings.Count(rewritten, "asset=key") != 2 {
		t.Fatalf("expected both per-part keys rewritten:\n%s", rewritten)
	}
}

func TestDistributedMultiPartFFmpegParallelEncodeAndStitch(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg required")
	}
	// Generate a 4-second VP9 WebM clip (forces re-encoding) and split into 2 parallel parts.
	srcPath := filepath.Join(t.TempDir(), "src.webm")
	cmd := exec.Command("ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=320x240:r=15", "-t", "4", "-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", srcPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("generate fixture: %v %s", err, out)
	}
	raw, err := os.ReadFile(srcPath)
	if err != nil {
		t.Fatal(err)
	}

	h, _, _ := privateTestHandler(t, "owner")
	store := newMemoryDistributedHLSStore()
	h.videoStore = store
	h.videoMaxBytes = maxChunkedVideoBytes

	srcKey := strings.Repeat("c", 32) + ".webm"
	outKey := strings.Repeat("c", 32) + ".mp4"
	if err := store.Put(context.Background(), srcKey, bytes.NewReader(raw)); err != nil {
		t.Fatal(err)
	}
	folderID, err := store.CreateHLSFolder(context.Background(), outKey)
	if err != nil {
		t.Fatal(err)
	}

	// Simulate 2 separate VPS nodes encoding Part 0 ([0..2s]) and Part 1 ([2..4s]).
	parts := make([]stitchedPart, 2)
	for i := 0; i < 2; i++ {
		f, err := store.Open(context.Background(), srcKey)
		if err != nil {
			t.Fatal(err)
		}
		iv := hlsPartIV(outKey, i)
		segs, err := h.encodeDistributedPart(context.Background(), outKey, folderID, i, float64(i*2), 2.0, iv, f, store)
		f.Close()
		if err != nil {
			t.Fatalf("encode part %d: %v", i, err)
		}
		if len(segs) == 0 {
			t.Fatalf("part %d produced 0 segments", i)
		}
		parts[i] = stitchedPart{PartIndex: i, IVHex: iv, Segments: segs}
	}

	playlist, assets, err := stitchDistributedPlaylist(parts)
	if err != nil {
		t.Fatalf("stitch: %v", err)
	}
	if err := store.CommitHLSManifest(context.Background(), outKey, folderID, playlist, assets); err != nil {
		t.Fatalf("commit: %v", err)
	}
	if _, err := rewriteHLS(playlist, "tok"); err != nil {
		t.Fatalf("rewriteHLS: %v", err)
	}
	rc, err := store.OpenHLSAsset(context.Background(), outKey, parts[1].Segments[0].Name)
	if err != nil {
		t.Fatalf("OpenHLSAsset part 1 seg: %v", err)
	}
	data, _ := io.ReadAll(rc)
	rc.Close()
	if len(data) == 0 {
		t.Fatal("empty segment from part 1")
	}
}
