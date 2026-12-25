package http

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"unicode"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/manga"
)

var (
	mangaSearchParenRe = regexp.MustCompile(`\([^()]*\)|（[^（）]*）|\[[^\[\]]*\]|「[^「」]*」`)
	mangaSpaceRe       = regexp.MustCompile(`\s+`)
)

type mangaSentenceMatch struct {
	VolumeID   int64      `json:"volumeId"`
	ClassID    int64      `json:"classId"`
	Title      string     `json:"title"`
	Volume     string     `json:"volume"`
	PageIndex  int        `json:"pageIndex"`
	PageNumber int        `json:"pageNumber"`
	BlockIndex int        `json:"blockIndex"`
	Sentence   string     `json:"sentence"`
	Box        [4]float64 `json:"box"`
}

type mangaBlockMatch struct {
	BlockIndex int
	Sentence   string
	Box        [4]float64
}

// cleanMangaSearchTerm strips parenthetical glosses (e.g. "退学 (nghỉ học)")
// so flashcards containing translations still match raw Japanese/English OCR text.
func cleanMangaSearchTerm(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	cleaned := strings.TrimSpace(mangaSpaceRe.ReplaceAllString(mangaSearchParenRe.ReplaceAllString(trimmed, " "), " "))
	if cleaned == "" {
		cleaned = trimmed
	}
	// If the term contains explicit alternative separators ("A / B" or "A・B"), take the first headword.
	for _, sep := range []string{" / ", "/", "；", ";"} {
		if idx := strings.Index(cleaned, sep); idx > 0 {
			candidate := strings.TrimSpace(cleaned[:idx])
			if candidate != "" {
				cleaned = candidate
				break
			}
		}
	}
	runes := []rune(cleaned)
	if len(runes) > 80 {
		cleaned = string(runes[:80])
	}
	return cleaned
}

func isCJKRune(r rune) bool {
	return unicode.In(r, unicode.Han, unicode.Hiragana, unicode.Katakana)
}

// joinMangaBlockLines joins OCR speech-bubble lines naturally:
// no extra space between Japanese/CJK lines, single space for Latin/Vietnamese text.
func joinMangaBlockLines(lines []string) string {
	var b strings.Builder
	var lastRune rune
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		runes := []rune(line)
		if b.Len() > 0 {
			if !(isCJKRune(lastRune) || isCJKRune(runes[0])) {
				b.WriteByte(' ')
			}
		}
		b.WriteString(line)
		lastRune = runes[len(runes)-1]
	}
	return b.String()
}

// extractMangaBlockMatches finds all OCR blocks on a page containing term (case-insensitive).
func extractMangaBlockMatches(blocks []manga.Block, term string) []mangaBlockMatch {
	needle := strings.ToLower(strings.TrimSpace(term))
	if needle == "" {
		return nil
	}
	out := make([]mangaBlockMatch, 0, 2)
	for i, block := range blocks {
		sentence := joinMangaBlockLines(block.Lines)
		if sentence == "" {
			continue
		}
		if strings.Contains(strings.ToLower(sentence), needle) {
			out = append(out, mangaBlockMatch{
				BlockIndex: i,
				Sentence:   sentence,
				Box:        block.Box,
			})
		}
	}
	return out
}

func escapeSQLLike(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, `%`, `\%`)
	s = strings.ReplaceAll(s, `_`, `\_`)
	return s
}

// searchMangaSentences handles GET /v1/manga/search?q=<term>&limit=12
// Searches across all manga volumes accessible to the authenticated user
// (their own volumes, shared personal volumes, and shared volumes in classes they joined).
func (h *Handler) searchMangaSentences(w http.ResponseWriter, r *http.Request, uid int64) {
	rawQuery := r.URL.Query().Get("q")
	clean := cleanMangaSearchTerm(rawQuery)
	if len([]rune(clean)) == 0 {
		WriteJSON(w, 200, map[string]any{"query": "", "matches": []mangaSentenceMatch{}})
		return
	}

	limit := 12
	if rawLimit := r.URL.Query().Get("limit"); rawLimit != "" {
		if parsed, err := strconv.Atoi(rawLimit); err == nil && parsed > 0 {
			if parsed > 40 {
				parsed = 40
			}
			limit = parsed
		}
	}

	pattern := "%" + escapeSQLLike(clean) + "%"
	// Also match CJK terms that may wrap across two JSON string elements inside a speech bubble
	// by checking the first rune + last rune in the same page when clean is >= 2 CJK runes.
	cleanRunes := []rune(clean)
	useWrapFallback := len(cleanRunes) >= 2 && isCJKRune(cleanRunes[0]) && isCJKRune(cleanRunes[len(cleanRunes)-1])
	wrapPattern := pattern
	if useWrapFallback {
		wrapPattern = "%" + escapeSQLLike(string(cleanRunes[0])) + "%" + escapeSQLLike(string(cleanRunes[len(cleanRunes)-1])) + "%"
	}

	rows, err := h.db.QueryContext(r.Context(), `
		SELECT v.id, COALESCE(v.class_id, 0), v.title, v.volume, p.page_index, p.blocks_json
		FROM manga_pages p
		JOIN manga_volumes v ON v.id = p.volume_id
		WHERE (
			v.owner_user_id = $1
			OR (v.class_id IS NULL AND v.visibility = 'shared' AND v.status = 'ready')
			OR (
				v.class_id IS NOT NULL
				AND v.visibility = 'shared'
				AND v.status = 'ready'
				AND EXISTS (SELECT 1 FROM class_members cm WHERE cm.class_id = v.class_id AND cm.user_id = $1)
			)
		)
		AND (p.blocks_json::text ILIKE $2 ESCAPE '\' OR ($3 AND p.blocks_json::text ILIKE $4 ESCAPE '\'))
		ORDER BY (v.owner_user_id = $1) DESC, v.updated_at DESC, p.page_index ASC
		LIMIT $5`,
		uid, pattern, useWrapFallback, wrapPattern, limit*3,
	)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	defer rows.Close()

	matches := make([]mangaSentenceMatch, 0, limit)
	for rows.Next() && len(matches) < limit {
		var volID, classID int64
		var title, volume string
		var pageIndex int
		var rawBlocks []byte
		if err = rows.Scan(&volID, &classID, &title, &volume, &pageIndex, &rawBlocks); err != nil {
			writeServiceError(w, r, err)
			return
		}
		var blocks []manga.Block
		if json.Unmarshal(rawBlocks, &blocks) != nil {
			continue
		}
		for _, bm := range extractMangaBlockMatches(blocks, clean) {
			matches = append(matches, mangaSentenceMatch{
				VolumeID:   volID,
				ClassID:    classID,
				Title:      title,
				Volume:     volume,
				PageIndex:  pageIndex,
				PageNumber: pageIndex + 1,
				BlockIndex: bm.BlockIndex,
				Sentence:   bm.Sentence,
				Box:        bm.Box,
			})
			if len(matches) >= limit {
				break
			}
		}
	}
	if err = rows.Err(); err != nil {
		writeServiceError(w, r, err)
		return
	}

	w.Header().Set("Cache-Control", "private, max-age=30")
	WriteJSON(w, 200, map[string]any{
		"query":   clean,
		"matches": matches,
	})
}
