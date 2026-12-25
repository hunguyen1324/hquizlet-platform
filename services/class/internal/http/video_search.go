package http

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/youtubecaptions"
)

type videoSubtitleMatch struct {
	VideoID   int64   `json:"videoId"`
	ClassID   int64   `json:"classId"`
	ClassName string  `json:"className"`
	Title     string  `json:"title"`
	Source    string  `json:"source"`
	YouTubeID string  `json:"youtubeId,omitempty"`
	Kind      string  `json:"kind"`
	Language  string  `json:"language"`
	Start     float64 `json:"start"`
	End       float64 `json:"end"`
	Text      string  `json:"text"`
}

func extractVideoCueMatches(cues []youtubecaptions.Cue, term string, maxPerVideo int) []youtubecaptions.Cue {
	needle := strings.ToLower(strings.TrimSpace(term))
	if needle == "" || maxPerVideo <= 0 {
		return nil
	}
	out := make([]youtubecaptions.Cue, 0, maxPerVideo)
	for _, cue := range cues {
		text := strings.TrimSpace(cue.Text)
		if text == "" {
			continue
		}
		if strings.Contains(strings.ToLower(text), needle) {
			out = append(out, youtubecaptions.Cue{
				Start: cue.Start,
				End:   cue.End,
				Text:  text,
			})
			if len(out) >= maxPerVideo {
				break
			}
		}
	}
	return out
}

// searchClassVideoSubtitles handles GET /v1/classes/videos/search?q=<term>&limit=12
// Searches uploaded subtitle cues across all class videos the authenticated learner can watch,
// returning exact start/end timestamps so flashcards can play the matching spoken video segment.
func (h *Handler) searchClassVideoSubtitles(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, max-age=30")
	uid := userIDFromHeader(r)
	if uid < 1 {
		WriteError(w, 401, "authentication required")
		return
	}

	clean := cleanMangaSearchTerm(r.URL.Query().Get("q"))
	if len([]rune(clean)) == 0 {
		WriteJSON(w, 200, map[string]any{"query": "", "matches": []videoSubtitleMatch{}})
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

	viewerJSON, _ := json.Marshal([]int64{uid})
	pattern := "%" + escapeSQLLike(clean) + "%"

	rows, err := h.db.QueryContext(r.Context(), `
		SELECT v.id, v.class_id, c.name, v.title,
		       CASE WHEN v.storage_key IS NULL THEN 'youtube' ELSE 'sftp' END AS source,
		       COALESCE(v.youtube_id, ''),
		       s.kind, s.language, s.cues
		FROM class_video_subtitles s
		JOIN class_videos v ON v.id = s.video_id
		JOIN classes c ON c.id = v.class_id
		LEFT JOIN class_members cm ON cm.class_id = v.class_id AND cm.user_id = $1
		WHERE (
			c.owner_user_id = $1
			OR (
				cm.user_id IS NOT NULL
				AND (cm.role IN ('owner', 'teacher') OR v.audience = 'all' OR v.viewer_ids @> $2::jsonb)
			)
		)
		AND (v.storage_key IS NULL OR v.processing_state = 'ready')
		AND s.cues::text ILIKE $3 ESCAPE '\'
		ORDER BY (s.kind = 'original') DESC, v.created_at DESC, v.id DESC
		LIMIT $4`,
		uid, string(viewerJSON), pattern, limit*2,
	)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	defer rows.Close()

	matches := make([]videoSubtitleMatch, 0, limit)
	for rows.Next() && len(matches) < limit {
		var vid, cid int64
		var className, title, source, ytID, kind, lang string
		var rawCues []byte
		if err = rows.Scan(&vid, &cid, &className, &title, &source, &ytID, &kind, &lang, &rawCues); err != nil {
			writeServiceError(w, r, err)
			return
		}
		var cues []youtubecaptions.Cue
		if json.Unmarshal(rawCues, &cues) != nil {
			continue
		}
		for _, cue := range extractVideoCueMatches(cues, clean, 3) {
			matches = append(matches, videoSubtitleMatch{
				VideoID:   vid,
				ClassID:   cid,
				ClassName: className,
				Title:     title,
				Source:    source,
				YouTubeID: ytID,
				Kind:      kind,
				Language:  lang,
				Start:     cue.Start,
				End:       cue.End,
				Text:      cue.Text,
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

	WriteJSON(w, 200, map[string]any{
		"query":   clean,
		"matches": matches,
	})
}
