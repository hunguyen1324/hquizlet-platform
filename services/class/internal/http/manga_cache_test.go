package http

import (
	"bytes"
	"context"
	"encoding/binary"
	"io"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
)

type stubStoreFile struct {
	*bytes.Reader
}

func (f stubStoreFile) Close() error              { return nil }
func (f stubStoreFile) Stat() (os.FileInfo, error) { return nil, nil }

type countingStore struct {
	opens atomic.Int32
	delay time.Duration
	data  map[string][]byte
}

func (s *countingStore) Put(context.Context, string, io.Reader) error { return nil }
func (s *countingStore) Delete(context.Context, string) error         { return nil }
func (s *countingStore) Open(_ context.Context, key string) (videostorage.File, error) {
	s.opens.Add(1)
	if s.delay > 0 {
		time.Sleep(s.delay)
	}
	return stubStoreFile{bytes.NewReader(s.data[key])}, nil
}

func TestMangaImageCacheDeduplicatesAndEvictsLRU(t *testing.T) {
	store := &countingStore{
		delay: 20 * time.Millisecond,
		data: map[string][]byte{
			"a.jpg": bytes.Repeat([]byte("a"), 1024),
			"b.jpg": bytes.Repeat([]byte("b"), 1024),
			"c.jpg": bytes.Repeat([]byte("c"), 1024),
		},
	}
	cache := newMangaImageCache(2048)

	// 12 concurrent readers for the same key should trigger only 1 storage Open.
	var wg sync.WaitGroup
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			got, _, err := cache.GetOrLoad(context.Background(), store, "a.jpg")
			if err != nil || len(got) != 1024 {
				t.Errorf("unexpected result len=%d err=%v", len(got), err)
			}
		}()
	}
	wg.Wait()
	if store.opens.Load() != 1 {
		t.Fatalf("expected 1 storage open with singleflight, got %d", store.opens.Load())
	}

	// Second read hits RAM cache directly.
	if _, hit, err := cache.GetOrLoad(context.Background(), store, "a.jpg"); err != nil || !hit {
		t.Fatalf("expected cache hit, hit=%v err=%v", hit, err)
	}

	// Fill cache beyond 2048 bytes: b.jpg + c.jpg should evict a.jpg.
	_, _, _ = cache.GetOrLoad(context.Background(), store, "b.jpg")
	_, _, _ = cache.GetOrLoad(context.Background(), store, "c.jpg")
	if _, ok := cache.Get("a.jpg"); ok {
		t.Fatal("expected a.jpg to be evicted by LRU bound")
	}
	if _, ok := cache.Get("b.jpg"); !ok {
		t.Fatal("expected b.jpg to remain cached")
	}
}

func TestDecodeMangaImageMetaWebPVariants(t *testing.T) {
	// VP8X (extended WebP): 1200 x 1700
	vp8x := make([]byte, 30)
	copy(vp8x[0:4], "RIFF")
	copy(vp8x[8:12], "WEBP")
	copy(vp8x[12:16], "VP8X")
	wMinus1 := uint32(1200 - 1)
	hMinus1 := uint32(1700 - 1)
	vp8x[24], vp8x[25], vp8x[26] = byte(wMinus1), byte(wMinus1>>8), byte(wMinus1>>16)
	vp8x[27], vp8x[28], vp8x[29] = byte(hMinus1), byte(hMinus1>>8), byte(hMinus1>>16)
	w, h, ext, mime, ok := decodeMangaImageMeta(vp8x)
	if !ok || w != 1200 || h != 1700 || ext != "webp" || mime != "image/webp" {
		t.Fatalf("VP8X mismatch: w=%d h=%d ext=%s mime=%s ok=%v", w, h, ext, mime, ok)
	}

	// VP8L (lossless WebP): 800 x 1280
	vp8l := make([]byte, 25)
	copy(vp8l[0:4], "RIFF")
	copy(vp8l[8:12], "WEBP")
	copy(vp8l[12:16], "VP8L")
	vp8l[20] = 0x2f
	bits := uint32(800-1) | (uint32(1280-1) << 14)
	binary.LittleEndian.PutUint32(vp8l[21:25], bits)
	w, h, ext, mime, ok = decodeMangaImageMeta(vp8l)
	if !ok || w != 800 || h != 1280 || ext != "webp" || mime != "image/webp" {
		t.Fatalf("VP8L mismatch: w=%d h=%d ext=%s mime=%s ok=%v", w, h, ext, mime, ok)
	}

	// VP8 (lossy WebP): 960 x 1440
	vp8 := make([]byte, 30)
	copy(vp8[0:4], "RIFF")
	copy(vp8[8:12], "WEBP")
	copy(vp8[12:16], "VP8 ")
	vp8[20] = 0x00
	vp8[23], vp8[24], vp8[25] = 0x9d, 0x01, 0x2a
	binary.LittleEndian.PutUint16(vp8[26:28], 960)
	binary.LittleEndian.PutUint16(vp8[28:30], 1440)
	w, h, ext, mime, ok = decodeMangaImageMeta(vp8)
	if !ok || w != 960 || h != 1440 || ext != "webp" || mime != "image/webp" {
		t.Fatalf("VP8 mismatch: w=%d h=%d ext=%s mime=%s ok=%v", w, h, ext, mime, ok)
	}
}
