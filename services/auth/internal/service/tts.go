package service

import (
	"container/list"
	"crypto/sha256"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"sync"
	"time"
)

const defaultTTSCacheMaxBytes = 48 << 20 // 48 MiB upper bound to prevent unbounded RAM growth

// Language represents a supported TTS language.
type Language struct {
	Code string `json:"code"`
	Name string `json:"name"`
	Flag string `json:"flag"`
}

// Languages is the list of supported TTS languages.
var Languages = []Language{
	{Code: "en-US", Name: "English (US)", Flag: "🇺🇸"},
	{Code: "vi-VN", Name: "Tiếng Việt", Flag: "🇻🇳"},
	{Code: "ja-JP", Name: "日本語", Flag: "🇯🇵"},
	{Code: "ko-KR", Name: "한국어", Flag: "🇰🇷"},
	{Code: "zh-CN", Name: "中文 (简体)", Flag: "🇨🇳"},
	{Code: "zh-TW", Name: "中文 (繁體)", Flag: "🇹🇼"},
	{Code: "fr-FR", Name: "Français", Flag: "🇫🇷"},
	{Code: "de-DE", Name: "Deutsch", Flag: "🇩🇪"},
	{Code: "es-ES", Name: "Español", Flag: "🇪🇸"},
	{Code: "th-TH", Name: "ไทย", Flag: "🇹🇭"},
	{Code: "id-ID", Name: "Bahasa Indonesia", Flag: "🇮🇩"},
}

type ttsCacheEntry struct {
	key       string
	audio     []byte
	expiresAt time.Time
}

// TTSService handles text-to-speech operations with a bounded LRU + TTL cache.
type TTSService struct {
	googleKey     string
	cacheMu       sync.Mutex
	cache         map[string]*list.Element
	lru           *list.List
	cacheBytes    int64
	maxCacheBytes int64
	cacheTTL      time.Duration
	now           func() time.Time
}

// NewTTSService creates a new TTS service with a 48 MiB bounded LRU cache and 24h TTL.
func NewTTSService() *TTSService {
	return newTTSServiceWithLimits(defaultTTSCacheMaxBytes, 24*time.Hour)
}

func newTTSServiceWithLimits(maxBytes int64, ttl time.Duration) *TTSService {
	if maxBytes <= 0 {
		maxBytes = defaultTTSCacheMaxBytes
	}
	if ttl <= 0 {
		ttl = 24 * time.Hour
	}
	return &TTSService{
		googleKey:     os.Getenv("GOOGLE_TTS_KEY"),
		cache:         make(map[string]*list.Element),
		lru:           list.New(),
		maxCacheBytes: maxBytes,
		cacheTTL:      ttl,
		now:           time.Now,
	}
}

func (s *TTSService) cacheGet(key string) ([]byte, bool) {
	s.cacheMu.Lock()
	defer s.cacheMu.Unlock()

	elem, ok := s.cache[key]
	if !ok {
		return nil, false
	}
	entry := elem.Value.(*ttsCacheEntry)
	if !s.now().Before(entry.expiresAt) {
		s.evictElementLocked(elem)
		return nil, false
	}
	s.lru.MoveToFront(elem)
	return entry.audio, true
}

func (s *TTSService) cacheSet(key string, audio []byte) {
	size := int64(len(audio))
	if size == 0 || size > s.maxCacheBytes {
		return
	}

	s.cacheMu.Lock()
	defer s.cacheMu.Unlock()

	if elem, ok := s.cache[key]; ok {
		old := elem.Value.(*ttsCacheEntry)
		s.cacheBytes -= int64(len(old.audio))
		old.audio = audio
		old.expiresAt = s.now().Add(s.cacheTTL)
		s.cacheBytes += size
		s.lru.MoveToFront(elem)
	} else {
		elem := s.lru.PushFront(&ttsCacheEntry{
			key:       key,
			audio:     audio,
			expiresAt: s.now().Add(s.cacheTTL),
		})
		s.cache[key] = elem
		s.cacheBytes += size
	}

	// Evict least-recently-used entries until back within memory budget.
	for s.cacheBytes > s.maxCacheBytes {
		oldest := s.lru.Back()
		if oldest == nil {
			break
		}
		s.evictElementLocked(oldest)
	}
}

func (s *TTSService) evictElementLocked(elem *list.Element) {
	entry := elem.Value.(*ttsCacheEntry)
	s.lru.Remove(elem)
	delete(s.cache, entry.key)
	s.cacheBytes -= int64(len(entry.audio))
	if s.cacheBytes < 0 {
		s.cacheBytes = 0
	}
}

// CacheStats returns the current entry count and total bytes held by the TTS LRU cache.
func (s *TTSService) CacheStats() (entries int, bytes int64) {
	s.cacheMu.Lock()
	defer s.cacheMu.Unlock()
	return len(s.cache), s.cacheBytes
}

// GetAudio returns audio bytes for the given text and language.
// It checks the bounded LRU cache first, then tries Google Cloud TTS,
// and falls back to espeak if no API key is configured.
func (s *TTSService) GetAudio(text, lang string) ([]byte, error) {
	if text == "" {
		return nil, fmt.Errorf("text is required")
	}

	key := s.cacheKey(text, lang)
	if cached, ok := s.cacheGet(key); ok {
		return cached, nil
	}

	var audio []byte
	var err error

	if s.googleKey != "" {
		audio, err = s.googleTTS(text, lang)
		if err != nil {
			log.Printf("[tts] google TTS failed, falling back to espeak: %v", err)
			audio, err = s.espeakFallback(text, lang)
		}
	} else {
		log.Printf("[tts] no GOOGLE_TTS_KEY configured, using espeak fallback")
		audio, err = s.espeakFallback(text, lang)
	}

	if err != nil {
		return nil, err
	}

	s.cacheSet(key, audio)
	return audio, nil
}

// cacheKey generates a SHA-256 cache key from text + lang.
func (s *TTSService) cacheKey(text, lang string) string {
	h := sha256.Sum256([]byte(text + "|" + lang))
	return fmt.Sprintf("%x", h)
}

// googleTTS calls Google Cloud Text-to-Speech API.
func (s *TTSService) googleTTS(text, lang string) ([]byte, error) {
	return nil, fmt.Errorf("google TTS not implemented yet")
}

// espeakFallback uses the espeak command-line tool to generate speech.
func (s *TTSService) espeakFallback(text, lang string) ([]byte, error) {
	voiceMap := map[string]string{
		"en-US": "en-us",
		"vi-VN": "vi",
		"ja-JP": "ja",
		"ko-KR": "ko",
		"zh-CN": "cmn",
		"zh-TW": "cmn",
		"fr-FR": "fr",
		"de-DE": "de",
		"es-ES": "es",
		"th-TH": "th",
		"id-ID": "id",
	}

	voice := voiceMap[lang]
	if voice == "" {
		voice = "en-us"
	}

	cmd := exec.Command("espeak", "-v", voice, "-w", "/dev/stdout", text)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, fmt.Errorf("failed to create espeak pipe: %w", err)
	}

	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("failed to start espeak: %w", err)
	}

	audio, err := io.ReadAll(stdout)
	if err != nil {
		cmd.Process.Kill()
		return nil, fmt.Errorf("failed to read espeak output: %w", err)
	}

	if err := cmd.Wait(); err != nil {
		return nil, fmt.Errorf("espeak failed: %w", err)
	}

	return audio, nil
}
