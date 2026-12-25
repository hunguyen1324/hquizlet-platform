package http

import (
	"bytes"
	"container/list"
	"context"
	"encoding/binary"
	"image"
	"io"
	"sync"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
)

const defaultMangaCacheBytes = 64 << 20 // 64 MiB bounded RAM cache for immutable manga pages

type mangaCacheEntry struct {
	key  string
	data []byte
}

type mangaInflight struct {
	done chan struct{}
	data []byte
	err  error
}

// mangaImageCache keeps recently viewed immutable manga page images in a
// bounded LRU cache and deduplicates concurrent SFTP fetches per image key.
// Callers MUST authorize the user before consulting the cache.
type mangaImageCache struct {
	mu       sync.Mutex
	maxBytes int64
	curBytes int64
	order    *list.List
	items    map[string]*list.Element
	inflight map[string]*mangaInflight
}

func newMangaImageCache(maxBytes int64) *mangaImageCache {
	if maxBytes <= 0 {
		maxBytes = defaultMangaCacheBytes
	}
	return &mangaImageCache{
		maxBytes: maxBytes,
		order:    list.New(),
		items:    make(map[string]*list.Element),
		inflight: make(map[string]*mangaInflight),
	}
}

func (c *mangaImageCache) Get(key string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[key]; ok {
		c.order.MoveToFront(el)
		return el.Value.(*mangaCacheEntry).data, true
	}
	return nil, false
}

func (c *mangaImageCache) Put(key string, data []byte) {
	size := int64(len(data))
	if size <= 0 || size > maxMangaImage || size > c.maxBytes {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[key]; ok {
		entry := el.Value.(*mangaCacheEntry)
		c.curBytes -= int64(len(entry.data))
		entry.data = data
		c.curBytes += size
		c.order.MoveToFront(el)
	} else {
		el := c.order.PushFront(&mangaCacheEntry{key: key, data: data})
		c.items[key] = el
		c.curBytes += size
	}
	for c.curBytes > c.maxBytes && c.order.Len() > 0 {
		back := c.order.Back()
		entry := back.Value.(*mangaCacheEntry)
		c.curBytes -= int64(len(entry.data))
		delete(c.items, entry.key)
		c.order.Remove(back)
	}
}

func (c *mangaImageCache) Delete(key string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[key]; ok {
		entry := el.Value.(*mangaCacheEntry)
		c.curBytes -= int64(len(entry.data))
		delete(c.items, key)
		c.order.Remove(el)
	}
}

// GetOrLoad returns cached bytes or fetches once from store, deduplicating
// concurrent callers for the same immutable image key.
func (c *mangaImageCache) GetOrLoad(ctx context.Context, store videostorage.Store, key string) (data []byte, hit bool, err error) {
	if cached, ok := c.Get(key); ok {
		return cached, true, nil
	}

	c.mu.Lock()
	if cached, ok := c.items[key]; ok {
		c.order.MoveToFront(cached)
		out := cached.Value.(*mangaCacheEntry).data
		c.mu.Unlock()
		return out, true, nil
	}
	if call, ok := c.inflight[key]; ok {
		c.mu.Unlock()
		select {
		case <-call.done:
			return call.data, false, call.err
		case <-ctx.Done():
			return nil, false, ctx.Err()
		}
	}
	call := &mangaInflight{done: make(chan struct{})}
	c.inflight[key] = call
	c.mu.Unlock()

	go func() {
		// Detach from a single caller's cancellation? Use background bounded timeout
		// only if we want shared fetches to finish, or use caller ctx with safety.
		// Using context.WithoutCancel keeps another waiting reader from failing if
		// the first tab navigates away mid-load.
		loadCtx := context.WithoutCancel(ctx)
		file, openErr := store.Open(loadCtx, key)
		if openErr != nil {
			call.err = openErr
		} else {
			raw, readErr := io.ReadAll(io.LimitReader(file, maxMangaImage+1))
			_ = file.Close()
			if readErr != nil {
				call.err = readErr
			} else {
				call.data = raw
				c.Put(key, raw)
			}
		}
		c.mu.Lock()
		delete(c.inflight, key)
		c.mu.Unlock()
		close(call.done)
	}()

	select {
	case <-call.done:
		return call.data, false, call.err
	case <-ctx.Done():
		return nil, false, ctx.Err()
	}
}

// decodeMangaImageMeta detects JPEG, PNG, and RIFF WebP (VP8/VP8L/VP8X) dimensions
// without external CGO/codec dependencies.
func decodeMangaImageMeta(data []byte) (width, height int, ext, mime string, ok bool) {
	if w, h, isWebP := decodeWebPDimensions(data); isWebP {
		return w, h, "webp", "image/webp", true
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return 0, 0, "", "", false
	}
	switch format {
	case "jpeg":
		return cfg.Width, cfg.Height, "jpg", "image/jpeg", true
	case "png":
		return cfg.Width, cfg.Height, "png", "image/png", true
	default:
		return 0, 0, "", "", false
	}
}

func decodeWebPDimensions(data []byte) (int, int, bool) {
	if len(data) < 25 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return 0, 0, false
	}
	chunk := string(data[12:16])
	switch chunk {
	case "VP8 ":
		if len(data) < 30 || (data[20]&0x01) != 0 || data[23] != 0x9d || data[24] != 0x01 || data[25] != 0x2a {
			return 0, 0, false
		}
		w := int(binary.LittleEndian.Uint16(data[26:28]) & 0x3fff)
		h := int(binary.LittleEndian.Uint16(data[28:30]) & 0x3fff)
		return w, h, w > 0 && h > 0
	case "VP8L":
		if len(data) < 25 || data[20] != 0x2f {
			return 0, 0, false
		}
		bits := binary.LittleEndian.Uint32(data[21:25])
		w := int(bits&0x3fff) + 1
		h := int((bits>>14)&0x3fff) + 1
		return w, h, w > 0 && h > 0
	case "VP8X":
		if len(data) < 30 {
			return 0, 0, false
		}
		w := int(uint32(data[24])|uint32(data[25])<<8|uint32(data[26])<<16) + 1
		h := int(uint32(data[27])|uint32(data[28])<<8|uint32(data[29])<<16) + 1
		return w, h, w > 0 && h > 0
	default:
		return 0, 0, false
	}
}
