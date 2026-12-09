package http

import (
	"encoding/json"
	"net/http"
	"regexp"
)

var quizReferenceKey = regexp.MustCompile("^[a-zA-Z0-9_-]{1,100}$")

func (h *Handler) questionVocabulary(w http.ResponseWriter, r *http.Request, setID int64) {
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
			CardIDs []int64 `json:"cardIds"`
			Remove  bool    `json:"remove"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&input); err != nil || len(input.CardIDs) == 0 || len(input.CardIDs) > 1000 {
			WriteError(w, http.StatusBadRequest, "invalid vocabulary links")
			return
		}
		ids, _ := json.Marshal(input.CardIDs)
		var err error
		if input.Remove {
			_, err = h.db.ExecContext(ctx, `
				DELETE FROM quiz_vocabulary_links
				WHERE user_id = $1 AND quiz_set_id = $2 AND question_key = $3
				  AND flashcard_id IN (SELECT value::bigint FROM jsonb_array_elements_text($4::jsonb))
			`, userID, setID, key, string(ids))
		} else {
			_, err = h.db.ExecContext(ctx, `
				INSERT INTO quiz_vocabulary_links (user_id, quiz_set_id, question_key, flashcard_id)
				SELECT $1, $2, $3, c.id
				FROM flashcards c JOIN study_sets s ON s.id = c.study_set_id
				WHERE c.id IN (SELECT value::bigint FROM jsonb_array_elements_text($4::jsonb))
				  AND s.content_type = 'flashcard' AND NOT s.moderation_hidden AND s.user_id = $1
				  AND EXISTS (
					SELECT 1 FROM folder_to_study_sets quiz
					JOIN folders f ON f.id = quiz.folder_id
					JOIN folder_to_study_sets vocab ON vocab.folder_id = f.id
					WHERE quiz.study_set_id = $2 AND f.user_id = $1 AND vocab.study_set_id = c.study_set_id
				  )
				ON CONFLICT DO NOTHING
			`, userID, setID, key, string(ids))
		}
		if err != nil {
			WriteError(w, http.StatusInternalServerError, "could not update vocabulary links")
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	rows, err := h.db.QueryContext(ctx, `
		SELECT flashcard_id FROM quiz_vocabulary_links
		WHERE user_id = $1 AND quiz_set_id = $2 AND question_key = $3
	`, userID, setID, key)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "could not load vocabulary links")
		return
	}
	defer rows.Close()
	ids := []int64{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			WriteError(w, http.StatusInternalServerError, "could not load vocabulary links")
			return
		}
		ids = append(ids, id)
	}
	if rows.Err() != nil {
		WriteError(w, http.StatusInternalServerError, "could not load vocabulary links")
		return
	}
	WriteJSON(w, http.StatusOK, ids)
}
