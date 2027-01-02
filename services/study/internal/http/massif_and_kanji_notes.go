package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type massifSegment struct {
	Text string `json:"text"`
	Hit  bool   `json:"hit"`
}

type massifResult struct {
	Sentence string          `json:"sentence"`
	Segments []massifSegment `json:"segments"`
	Source   string          `json:"source"`
	URL      string          `json:"url"`
}

type massifCacheEntry struct {
	results   []massifResult
	expiresAt time.Time
}

var (
	massifHTTPClient = &http.Client{Timeout: 8 * time.Second}
	massifCacheMu    sync.RWMutex
	massifCache     = map[string]massifCacheEntry{}
	massifHTMLTagRe = regexp.MustCompile(`<[^>]+>`)
)

// parseMassifHighlighted converts Massif's highlighted_html (<em>...</em>) into safe structured segments.
func parseMassifHighlighted(rawHTML, fallback string) (string, []massifSegment) {
	plain := strings.TrimSpace(massifHTMLTagRe.ReplaceAllString(fallback, ""))
	if rawHTML == "" {
		if plain == "" {
			return "", nil
		}
		return plain, []massifSegment{{Text: plain, Hit: false}}
	}

	var segments []massifSegment
	rest := rawHTML
	for len(rest) > 0 {
		openIdx := strings.Index(rest, "<em>")
		if openIdx == -1 {
			clean := massifHTMLTagRe.ReplaceAllString(rest, "")
			if clean != "" {
				segments = append(segments, massifSegment{Text: clean, Hit: false})
			}
			break
		}
		if openIdx > 0 {
			before := massifHTMLTagRe.ReplaceAllString(rest[:openIdx], "")
			if before != "" {
				segments = append(segments, massifSegment{Text: before, Hit: false})
			}
		}
		afterOpen := rest[openIdx+4:]
		closeIdx := strings.Index(afterOpen, "</em>")
		if closeIdx == -1 {
			clean := massifHTMLTagRe.ReplaceAllString(afterOpen, "")
			if clean != "" {
				segments = append(segments, massifSegment{Text: clean, Hit: true})
			}
			break
		}
		hitText := massifHTMLTagRe.ReplaceAllString(afterOpen[:closeIdx], "")
		if hitText != "" {
			segments = append(segments, massifSegment{Text: hitText, Hit: true})
		}
		rest = afterOpen[closeIdx+5:]
	}
	if plain == "" {
		var sb strings.Builder
		for _, seg := range segments {
			sb.WriteString(seg.Text)
		}
		plain = strings.TrimSpace(sb.String())
	}
	if len(segments) == 0 && plain != "" {
		segments = []massifSegment{{Text: plain, Hit: false}}
	}
	return plain, segments
}

// massifExamples handles GET /v1/massif?q=<japanese_term>
func (h *Handler) massifExamples(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" {
		WriteJSON(w, http.StatusOK, map[string]any{"results": []massifResult{}})
		return
	}
	if utf8.RuneCountInString(q) > 80 {
		q = string([]rune(q)[:80])
	}

	now := time.Now()
	massifCacheMu.RLock()
	if entry, ok := massifCache[q]; ok && entry.expiresAt.After(now) {
		massifCacheMu.RUnlock()
		WriteJSON(w, http.StatusOK, map[string]any{"results": entry.results})
		return
	}
	massifCacheMu.RUnlock()

	endpoint := "https://massif.la/ja/search?q=" + url.QueryEscape(q) + "&fmt=json"
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, endpoint, nil)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "failed to build massif request")
		return
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; hquizlet/1.0)")
	req.Header.Set("Accept", "application/json")

	resp, err := massifHTTPClient.Do(req)
	if err != nil {
		WriteError(w, http.StatusBadGateway, "không kết nối được Massif")
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		WriteJSON(w, http.StatusOK, map[string]any{"results": []massifResult{}})
		return
	}

	var raw struct {
		Results []struct {
			Text            string `json:"text"`
			HighlightedHTML string `json:"highlighted_html"`
			SampleSource    struct {
				Title string `json:"title"`
				URL   string `json:"url"`
			} `json:"sample_source"`
		} `json:"results"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, resp.Body, 2<<20)).Decode(&raw); err != nil {
		WriteError(w, http.StatusBadGateway, "dữ liệu Massif không hợp lệ")
		return
	}

	limit := 10
	if len(raw.Results) < limit {
		limit = len(raw.Results)
	}
	results := make([]massifResult, 0, limit)
	for _, item := range raw.Results[:limit] {
		sentence, segments := parseMassifHighlighted(item.HighlightedHTML, item.Text)
		if sentence == "" {
			continue
		}
		results = append(results, massifResult{
			Sentence: sentence,
			Segments: segments,
			Source:   strings.TrimSpace(item.SampleSource.Title),
			URL:      strings.TrimSpace(item.SampleSource.URL),
		})
	}

	massifCacheMu.Lock()
	if len(massifCache) >= 500 {
		for k, v := range massifCache {
			if v.expiresAt.Before(now) || len(massifCache) >= 450 {
				delete(massifCache, k)
			}
		}
	}
	massifCache[q] = massifCacheEntry{results: results, expiresAt: now.Add(time.Hour)}
	massifCacheMu.Unlock()

	WriteJSON(w, http.StatusOK, map[string]any{"results": results})
}

// getKanjiNotes handles GET /v1/me/kanji-notes?char=改
func (h *Handler) getKanjiNotes(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromHeader(r)
	if uid == 0 {
		WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	if h.db == nil {
		WriteJSON(w, http.StatusOK, map[string]any{"note": ""})
		return
	}
	kanji := strings.TrimSpace(r.URL.Query().Get("char"))
	if kanji == "" || utf8.RuneCountInString(kanji) > 4 {
		WriteError(w, http.StatusBadRequest, "invalid kanji")
		return
	}
	var note string
	err := h.db.QueryRowContext(r.Context(),
		`SELECT note FROM user_kanji_notes WHERE user_id = $1 AND kanji = $2`,
		uid, kanji,
	).Scan(&note)
	if errors.Is(err, sql.ErrNoRows) {
		WriteJSON(w, http.StatusOK, map[string]any{"kanji": kanji, "note": ""})
		return
	}
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "không tải được gợi ý ghi nhớ")
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"kanji": kanji, "note": note})
}

// putKanjiNotes handles PUT /v1/me/kanji-notes with body { "kanji": "改", "note": "..." }
func (h *Handler) putKanjiNotes(w http.ResponseWriter, r *http.Request) {
	uid := userIDFromHeader(r)
	if uid == 0 {
		WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	if h.db == nil {
		WriteError(w, http.StatusServiceUnavailable, "database unavailable")
		return
	}
	var body struct {
		Kanji string `json:"kanji"`
		Note  string `json:"note"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&body); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	kanji := strings.TrimSpace(body.Kanji)
	if kanji == "" || utf8.RuneCountInString(kanji) > 4 {
		WriteError(w, http.StatusBadRequest, "invalid kanji")
		return
	}
	note := strings.TrimSpace(body.Note)
	if utf8.RuneCountInString(note) > 4000 {
		WriteError(w, http.StatusBadRequest, "gợi ý ghi nhớ tối đa 4000 ký tự")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()

	if note == "" {
		_, err := h.db.ExecContext(ctx, `DELETE FROM user_kanji_notes WHERE user_id = $1 AND kanji = $2`, uid, kanji)
		if err != nil {
			WriteError(w, http.StatusInternalServerError, "không xóa được gợi ý ghi nhớ")
			return
		}
		WriteJSON(w, http.StatusOK, map[string]any{"kanji": kanji, "note": ""})
		return
	}

	_, err := h.db.ExecContext(ctx, `
		INSERT INTO user_kanji_notes (user_id, kanji, note, updated_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (user_id, kanji)
		DO UPDATE SET note = EXCLUDED.note, updated_at = now()
	`, uid, kanji, note)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "không lưu được gợi ý ghi nhớ")
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"kanji": kanji, "note": note})
}
