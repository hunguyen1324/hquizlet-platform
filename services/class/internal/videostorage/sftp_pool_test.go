package videostorage

import (
	"bytes"
	"context"
	"io"
	"strings"
	"testing"
	"time"
)

func TestSFTPPoolReusesConnectionsAcrossPageOpens(t *testing.T) {
	cfg := testSFTPServer(t)
	store, err := NewImages(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	client, done, err := store.connect(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if err := client.Mkdir("/private-videos"); err != nil {
		done()
		t.Fatal(err)
	}
	done()

	payload := bytes.Repeat([]byte("manga-page-bytes"), 16*1024) // 256 KiB
	key := strings.Repeat("b", 32) + ".webp"
	if err := store.Put(ctx, key, bytes.NewReader(payload)); err != nil {
		t.Fatal(err)
	}

	// Sequential reads should reuse the single pooled SSH/SFTP connection.
	for i := 0; i < 6; i++ {
		f, err := store.Open(ctx, key)
		if err != nil {
			t.Fatalf("open %d: %v", i, err)
		}
		got, err := io.ReadAll(f)
		if closeErr := f.Close(); closeErr != nil {
			t.Fatalf("close %d: %v", i, closeErr)
		}
		if err != nil {
			t.Fatalf("read %d: %v", i, err)
		}
		if !bytes.Equal(got, payload) {
			t.Fatalf("read %d mismatch: got %d bytes", i, len(got))
		}
	}

	store.poolMu.Lock()
	idleCount := len(store.idle)
	store.poolMu.Unlock()
	if idleCount != 1 {
		t.Fatalf("expected 1 pooled idle connection, got %d", idleCount)
	}
}

func BenchmarkSFTPOpenReadPooledVsFresh(b *testing.B) {
	cfg := testSFTPServer(&testing.T{})
	store, err := NewImages(cfg)
	if err != nil {
		b.Fatal(err)
	}
	defer store.Close()

	ctx := context.Background()
	client, done, err := store.connect(ctx)
	if err != nil {
		b.Fatal(err)
	}
	_ = client.Mkdir("/private-videos")
	done()

	payload := bytes.Repeat([]byte("0123456789abcdef"), 32*1024) // 512 KiB
	key := strings.Repeat("c", 32) + ".jpg"
	if err := store.Put(ctx, key, bytes.NewReader(payload)); err != nil {
		b.Fatal(err)
	}

	b.Run("Pooled512KiB", func(b *testing.B) {
		b.SetBytes(int64(len(payload)))
		b.ResetTimer()
		for i := 0; i < b.N; i++ {
			f, err := store.Open(ctx, key)
			if err != nil {
				b.Fatal(err)
			}
			_, err = io.Copy(io.Discard, f)
			_ = f.Close()
			if err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("FreshHandshake512KiB", func(b *testing.B) {
		b.SetBytes(int64(len(payload)))
		b.ResetTimer()
		for i := 0; i < b.N; i++ {
			_ = store.Close()
			f, err := store.Open(ctx, key)
			if err != nil {
				b.Fatal(err)
			}
			_, err = io.Copy(io.Discard, f)
			_ = f.Close()
			if err != nil {
				b.Fatal(err)
			}
		}
	})
}
