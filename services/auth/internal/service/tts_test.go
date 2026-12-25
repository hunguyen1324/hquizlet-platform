package service

import (
	"testing"
	"time"
)

func TestTTSCacheEvictsLRUAndExpiresTTL(t *testing.T) {
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)
	svc := newTTSServiceWithLimits(10, time.Hour)
	svc.now = func() time.Time { return now }

	svc.cacheSet("k1", []byte("12345")) // 5 bytes
	svc.cacheSet("k2", []byte("67890")) // 10 bytes total
	// Touch k1 so k2 becomes least-recently-used.
	if got, ok := svc.cacheGet("k1"); !ok || string(got) != "12345" {
		t.Fatalf("expected hit for k1, got %q %v", got, ok)
	}

	// Inserting k3 (5 bytes) must evict k2 and keep total <= 10 bytes.
	svc.cacheSet("k3", []byte("abcde"))
	if _, ok := svc.cacheGet("k2"); ok {
		t.Fatalf("expected k2 to be evicted as LRU")
	}
	if _, ok := svc.cacheGet("k1"); !ok {
		t.Fatalf("expected k1 to remain in cache")
	}
	entries, bytes := svc.CacheStats()
	if entries != 2 || bytes != 10 {
		t.Fatalf("unexpected cache stats: entries=%d bytes=%d", entries, bytes)
	}

	// Oversized entry (> maxCacheBytes) should be skipped without wiping cache.
	svc.cacheSet("huge", make([]byte, 20))
	entries, bytes = svc.CacheStats()
	if entries != 2 || bytes != 10 {
		t.Fatalf("oversized entry should not change cache: entries=%d bytes=%d", entries, bytes)
	}

	// Advance past TTL: k1 should expire and decrement bytes.
	now = now.Add(2 * time.Hour)
	if _, ok := svc.cacheGet("k1"); ok {
		t.Fatalf("expected k1 to be expired after TTL")
	}
	entries, bytes = svc.CacheStats()
	if entries != 1 || bytes != 5 {
		t.Fatalf("expected expired k1 to be purged: entries=%d bytes=%d", entries, bytes)
	}
}
