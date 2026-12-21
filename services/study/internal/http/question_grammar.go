package http

import (
	"encoding/json"
	"net/http"
)

type grammarExamplePayload struct {
	Sentence    string `json:"sentence"`
	Reading     string `json:"reading,omitempty"`
	Translation string `json:"translation,omitempty"`
}

type grammarPointPayload struct {
	Title    string                  `json:"title"`
	Meaning  string                  `json:"meaning"`
	Usage    string                  `json:"usage,omitempty"`
	Examples []grammarExamplePayload `json:"examples,omitempty"`
}

type linkedGrammarPoint struct {
	GrammarSetID    int64                   `json:"grammarSetId"`
	GrammarSetTitle string                  `json:"grammarSetTitle"`
	PointIndex      int                     `json:"pointIndex"`
	Title           string                  `json:"title"`
	Meaning         string                  `json:"meaning"`
	Usage           string                  `json:"usage,omitempty"`
	Examples        []grammarExamplePayload `json:"examples,omitempty"`
}

type grammarLinkRef struct {
	GrammarSetID int64 `json:"grammarSetId"`
	PointIndex   int   `json:"pointIndex"`
}

// questionGrammar handles GET/POST /v1/study-sets/{id}/question-grammar?question=<key>
func (h *Handler) questionGrammar(w http.ResponseWriter, r *http.Request, setID int64) {
	if r.Method != http.MethodGet && r.Method != http.MethodPost {
		w.Header().Set("Allow", "GET, POST")
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	userID := userIDFromHeader(r)
	ctx := r.Context()
	if err := h.progress.Authorize(ctx, userID, setID); err != nil {
		WriteServiceError(w, err)
		return
	}
	key := r.URL.Query().Get("question")
	if !quizReferenceKey.MatchString(key) {
		WriteError(w, http.StatusBadRequest, "invalid question key")
		return
	}

	if r.Method == http.MethodPost {
		var input struct {
			Links  []grammarLinkRef `json:"links"`
			Remove bool             `json:"remove"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&input); err != nil || len(input.Links) == 0 || len(input.Links) > 200 {
			WriteError(w, http.StatusBadRequest, "invalid grammar links")
			return
		}
		for _, ref := range input.Links {
			if ref.GrammarSetID <= 0 || ref.PointIndex < 0 {
				WriteError(w, http.StatusBadRequest, "invalid grammar link reference")
				return
			}
		}

		if input.Remove {
			for _, ref := range input.Links {
				if _, err := h.db.ExecContext(ctx, `
					DELETE FROM quiz_grammar_links
					WHERE user_id = $1 AND quiz_set_id = $2 AND question_key = $3
					  AND grammar_set_id = $4 AND point_index = $5
				`, userID, setID, key, ref.GrammarSetID, ref.PointIndex); err != nil {
					WriteError(w, http.StatusInternalServerError, "could not remove grammar link")
					return
				}
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}

		for _, ref := range input.Links {
			if _, err := h.db.ExecContext(ctx, `
				INSERT INTO quiz_grammar_links (user_id, quiz_set_id, question_key, grammar_set_id, point_index)
				SELECT $1, $2, $3, s.id, $5
				FROM study_sets s
				WHERE s.id = $4
				  AND s.content_type = 'grammar'
				  AND NOT s.moderation_hidden
				  AND (s.user_id = $1 OR s.visibility = 'public')
				  AND jsonb_typeof(s.grammar_points) = 'array'
				  AND jsonb_array_length(s.grammar_points) > $5
				  AND EXISTS (
					SELECT 1
					FROM folder_to_study_sets quiz
					JOIN folders f ON f.id = quiz.folder_id
					WHERE quiz.study_set_id = $2 AND f.user_id = $1
					  AND (
						EXISTS (SELECT 1 FROM folder_to_study_sets g WHERE g.folder_id = f.id AND g.study_set_id = s.id)
						OR EXISTS (SELECT 1 FROM folder_linked_sets gl WHERE gl.folder_id = f.id AND gl.study_set_id = s.id)
					  )
				  )
				ON CONFLICT DO NOTHING
			`, userID, setID, key, ref.GrammarSetID, ref.PointIndex); err != nil {
				WriteError(w, http.StatusInternalServerError, "could not save grammar link")
				return
			}
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}

	rows, err := h.db.QueryContext(ctx, `
		SELECT gl.grammar_set_id, s.title, gl.point_index, s.grammar_points
		FROM quiz_grammar_links gl
		JOIN study_sets s ON s.id = gl.grammar_set_id
		WHERE gl.user_id = $1 AND gl.quiz_set_id = $2 AND gl.question_key = $3
		  AND NOT s.moderation_hidden
		  AND (s.user_id = $1 OR s.visibility = 'public')
		ORDER BY gl.created_at ASC, gl.grammar_set_id ASC, gl.point_index ASC
	`, userID, setID, key)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "could not load grammar links")
		return
	}
	defer rows.Close()

	result := []linkedGrammarPoint{}
	parsedCache := map[int64][]grammarPointPayload{}
	for rows.Next() {
		var setIDVal int64
		var setTitle string
		var pointIdx int
		var rawPoints []byte
		if err := rows.Scan(&setIDVal, &setTitle, &pointIdx, &rawPoints); err != nil {
			WriteError(w, http.StatusInternalServerError, "could not load grammar links")
			return
		}
		points, ok := parsedCache[setIDVal]
		if !ok {
			_ = json.Unmarshal(rawPoints, &points)
			parsedCache[setIDVal] = points
		}
		if pointIdx < 0 || pointIdx >= len(points) {
			continue
		}
		pt := points[pointIdx]
		result = append(result, linkedGrammarPoint{
			GrammarSetID:    setIDVal,
			GrammarSetTitle: setTitle,
			PointIndex:      pointIdx,
			Title:           pt.Title,
			Meaning:         pt.Meaning,
			Usage:           pt.Usage,
			Examples:        pt.Examples,
		})
	}
	if rows.Err() != nil {
		WriteError(w, http.StatusInternalServerError, "could not load grammar links")
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

// autoAnalyzeGrammar handles POST /v1/study-sets/{id}/question-grammar/auto-analyze
func (h *Handler) autoAnalyzeGrammar(w http.ResponseWriter, r *http.Request, setID int64) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	userID := userIDFromHeader(r)
	ctx := r.Context()
	if err := h.progress.Authorize(ctx, userID, setID); err != nil {
		WriteServiceError(w, err)
		return
	}
	var input struct {
		QuestionKey       string `json:"questionKey"`
		QuestionText      string `json:"questionText"`
		CorrectAnswer     string `json:"correctAnswer"`
		AnswerExplanation string `json:"answerExplanation"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10)).Decode(&input); err != nil || !quizReferenceKey.MatchString(input.QuestionKey) {
		WriteError(w, http.StatusBadRequest, "invalid analyze request")
		return
	}

	sources := []string{
		stripQuestionHTML(input.QuestionText),
		stripQuestionHTML(input.CorrectAnswer),
		stripQuestionHTML(input.AnswerExplanation),
	}

	folderSets, err := h.loadFolderSetsForQuiz(ctx, userID, setID)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "could not load folder grammar sets")
		return
	}
	grammarSetIDs := make([]int64, 0)
	for _, s := range folderSets.Sets {
		if s.ContentType == "grammar" {
			grammarSetIDs = append(grammarSetIDs, s.ID)
		}
	}
	type foundGrammar struct {
		GrammarSetID    int64  `json:"grammarSetId"`
		GrammarSetTitle string `json:"grammarSetTitle"`
		PointIndex      int    `json:"pointIndex"`
		Title           string `json:"title"`
		Meaning         string `json:"meaning"`
		AlreadyLinked   bool   `json:"alreadyLinked"`
	}
	if len(grammarSetIDs) == 0 {
		WriteJSON(w, http.StatusOK, map[string]any{"found": []foundGrammar{}})
		return
	}

	// Existing grammar links for this question
	existing := make(map[string]bool)
	exRows, err := h.db.QueryContext(ctx, `
		SELECT grammar_set_id, point_index FROM quiz_grammar_links
		WHERE user_id = $1 AND quiz_set_id = $2 AND question_key = $3
	`, userID, setID, input.QuestionKey)
	if err == nil {
		defer exRows.Close()
		for exRows.Next() {
			var gsID int64
			var pIdx int
			if exRows.Scan(&gsID, &pIdx) == nil {
				existing[grammarLinkKey(gsID, pIdx)] = true
			}
		}
	}

	idsJSON, _ := json.Marshal(grammarSetIDs)
	rows, err := h.db.QueryContext(ctx, `
		SELECT id, title, grammar_points
		FROM study_sets
		WHERE id IN (SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb))
		  AND content_type = 'grammar'
		  AND NOT moderation_hidden
	`, string(idsJSON))
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "could not scan grammar sets")
		return
	}
	defer rows.Close()

	found := []foundGrammar{}
	for rows.Next() {
		var gsID int64
		var gsTitle string
		var rawPoints []byte
		if err := rows.Scan(&gsID, &gsTitle, &rawPoints); err != nil {
			WriteError(w, http.StatusInternalServerError, "could not read grammar sets")
			return
		}
		var points []grammarPointPayload
		if err := json.Unmarshal(rawPoints, &points); err != nil {
			continue
		}
		for idx, pt := range points {
			if !matchesGrammarPoint(pt.Title, sources) {
				continue
			}
			already := existing[grammarLinkKey(gsID, idx)]
			if !already {
				_, _ = h.db.ExecContext(ctx, `
					INSERT INTO quiz_grammar_links (user_id, quiz_set_id, question_key, grammar_set_id, point_index)
					VALUES ($1, $2, $3, $4, $5)
					ON CONFLICT DO NOTHING
				`, userID, setID, input.QuestionKey, gsID, idx)
				existing[grammarLinkKey(gsID, idx)] = true
			}
			found = append(found, foundGrammar{
				GrammarSetID:    gsID,
				GrammarSetTitle: gsTitle,
				PointIndex:      idx,
				Title:           pt.Title,
				Meaning:         pt.Meaning,
				AlreadyLinked:   already,
			})
		}
	}
	WriteJSON(w, http.StatusOK, map[string]any{"found": found})
}

func grammarLinkKey(setID int64, idx int) string {
	return jsonIntPair(setID, idx)
}

func jsonIntPair(a int64, b int) string {
	raw, _ := json.Marshal([2]int64{a, int64(b)})
	return string(raw)
}
