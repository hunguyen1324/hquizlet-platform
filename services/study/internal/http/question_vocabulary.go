package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/model"
)

var quizReferenceKey = regexp.MustCompile("^[a-zA-Z0-9_-]{1,100}$")

// questionVocabulary handles:
//   GET  /v1/study-sets/{id}/question-vocabulary?question=<key>[&detail=1]
//   POST /v1/study-sets/{id}/question-vocabulary?question=<key>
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
				  AND s.content_type = 'flashcard'
				  AND NOT s.moderation_hidden
				  AND (s.user_id = $1 OR s.visibility = 'public')
				  AND EXISTS (
					SELECT 1 FROM folder_to_study_sets quiz
					JOIN folders f ON f.id = quiz.folder_id
					WHERE quiz.study_set_id = $2 AND f.user_id = $1
					  AND (
						EXISTS (SELECT 1 FROM folder_to_study_sets vocab WHERE vocab.folder_id = f.id AND vocab.study_set_id = c.study_set_id)
						OR EXISTS (SELECT 1 FROM folder_linked_sets linked WHERE linked.folder_id = f.id AND linked.study_set_id = c.study_set_id)
					  )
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

	if r.URL.Query().Get("detail") == "1" {
		rows, err := h.db.QueryContext(ctx, `
			SELECT c.id, c.study_set_id, c.term, c.definition,
			       c.example_sentence, c.hint_explanation, c.synonyms,
			       c.image_url, c.starred, c.position, c.created_at, c.updated_at
			FROM quiz_vocabulary_links qvl
			JOIN flashcards c ON c.id = qvl.flashcard_id
			JOIN study_sets s ON s.id = c.study_set_id
			WHERE qvl.user_id = $1 AND qvl.quiz_set_id = $2 AND qvl.question_key = $3
			  AND NOT s.moderation_hidden
			  AND (s.user_id = $1 OR s.visibility = 'public')
			ORDER BY c.study_set_id ASC, c.position ASC, c.id ASC
		`, userID, setID, key)
		if err != nil {
			WriteError(w, http.StatusInternalServerError, "could not load vocabulary links")
			return
		}
		defer rows.Close()
		cards := []model.Flashcard{}
		for rows.Next() {
			var c model.Flashcard
			if err := rows.Scan(&c.ID, &c.StudySetID, &c.Term, &c.Definition,
				&c.ExampleSentence, &c.HintExplanation, &c.Synonyms,
				&c.ImageURL, &c.Starred, &c.Position, &c.CreatedAt, &c.UpdatedAt); err != nil {
				WriteError(w, http.StatusInternalServerError, "could not load vocabulary links")
				return
			}
			cards = append(cards, c)
		}
		if rows.Err() != nil {
			WriteError(w, http.StatusInternalServerError, "could not load vocabulary links")
			return
		}
		WriteJSON(w, http.StatusOK, cards)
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

// autoAnalyzeVocabulary handles POST /v1/study-sets/{id}/question-vocabulary/auto-analyze
// Mirrors quizlet-clone's quiz.autoAnalyzeVocab: extracts tokens, matches flashcards in
// same-folder + folder-linked flashcard sets, links matches, and optionally creates temp
// flashcards inside "[Temp] <folderTitle>" for unmatched terms.
func (h *Handler) autoAnalyzeVocabulary(w http.ResponseWriter, r *http.Request, setID int64) {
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
		QuestionKey   string `json:"questionKey"`
		QuestionText  string `json:"questionText"`
		CorrectAnswer string `json:"correctAnswer"`
		AudioLanguage string `json:"audioLanguage"`
		CreateTemp    *bool  `json:"createTemp"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10)).Decode(&input); err != nil || !quizReferenceKey.MatchString(input.QuestionKey) {
		WriteError(w, http.StatusBadRequest, "invalid analyze request")
		return
	}

	createTemp := true
	if input.CreateTemp != nil {
		createTemp = *input.CreateTemp
	}

	lang := strings.TrimSpace(input.AudioLanguage)
	if lang == "" {
		_ = h.db.QueryRowContext(ctx, `SELECT term_language FROM study_sets WHERE id = $1`, setID).Scan(&lang)
	}

	phrases, isJapanese, isEnglish := extractVocabPhrases(input.QuestionText, input.CorrectAnswer, lang)
	if isJapanese && len(phrases) > 0 {
		phrases = filterJapaneseProperNouns(ctx, phrases)
	}

	type foundCard struct {
		FlashcardID   int64  `json:"flashcardId"`
		Term          string `json:"term"`
		Definition    string `json:"definition"`
		StudySetID    int64  `json:"studySetId"`
		AlreadyLinked bool   `json:"alreadyLinked"`
	}
	type createdCard struct {
		FlashcardID int64  `json:"flashcardId"`
		Term        string `json:"term"`
		Definition  string `json:"definition"`
		StudySetID  int64  `json:"studySetId"`
	}

	found := []foundCard{}
	created := []createdCard{}
	var tempSetID int64

	if len(phrases) == 0 {
		WriteJSON(w, http.StatusOK, map[string]any{"found": found, "created": created})
		return
	}

	folderSets, err := h.loadFolderSetsForQuiz(ctx, userID, setID)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "could not load folder sets")
		return
	}

	flashcardSetIDs := make([]int64, 0, len(folderSets.Sets))
	for _, s := range folderSets.Sets {
		if s.ContentType == "flashcard" {
			flashcardSetIDs = append(flashcardSetIDs, s.ID)
		}
	}

	alreadyLinked := make(map[int64]bool)
	linkRows, err := h.db.QueryContext(ctx, `
		SELECT flashcard_id FROM quiz_vocabulary_links
		WHERE user_id = $1 AND quiz_set_id = $2 AND question_key = $3
	`, userID, setID, input.QuestionKey)
	if err == nil {
		defer linkRows.Close()
		for linkRows.Next() {
			var cid int64
			if linkRows.Scan(&cid) == nil {
				alreadyLinked[cid] = true
			}
		}
	}

	foundIDs := make(map[int64]bool)
	var setIDsJSON string
	if len(flashcardSetIDs) > 0 {
		raw, _ := json.Marshal(flashcardSetIDs)
		setIDsJSON = string(raw)
	}

	for _, phrase := range phrases {
		matchedAny := false
		if len(flashcardSetIDs) > 0 {
			isMultiWord := strings.Contains(phrase, " ") || strings.Contains(phrase, "-")
			limit := 3
			if isMultiWord {
				limit = 6
			}
			pRunes := []rune(phrase)
			isSingleKanji := len(pRunes) == 1 && isKanjiRune(pRunes[0])

			var rows *sql.Rows
			var qErr error
			if isMultiWord {
				rows, qErr = h.db.QueryContext(ctx, `
					SELECT id, term, definition, study_set_id
					FROM flashcards
					WHERE study_set_id IN (SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb))
					  AND (term ILIKE $2 OR term ILIKE $3)
					LIMIT $4
				`, setIDsJSON, phrase, "%"+phrase+"%", limit)
			} else if isSingleKanji {
				rows, qErr = h.db.QueryContext(ctx, `
					SELECT id, term, definition, study_set_id
					FROM flashcards
					WHERE study_set_id IN (SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb))
					  AND (term ILIKE $2 OR term ILIKE $3 OR term ILIKE $4 OR term ILIKE $5 OR term ILIKE $6)
					LIMIT $7
				`, setIDsJSON, phrase, phrase+"%", "% "+phrase, "% "+phrase+" %", "%("+phrase+")%", limit)
			} else {
				rows, qErr = h.db.QueryContext(ctx, `
					SELECT id, term, definition, study_set_id
					FROM flashcards
					WHERE study_set_id IN (SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb))
					  AND (
						term ILIKE $2
						OR term ILIKE $3
						OR term ILIKE $4
						OR term ILIKE $5
						OR term ILIKE $6
						OR term ILIKE $7
						OR term ILIKE $8
						OR term ILIKE $9
					  )
					LIMIT $10
				`, setIDsJSON,
					phrase,
					phrase+" %",
					"% "+phrase,
					"% "+phrase+" %",
					phrase+"/%",
					"%/"+phrase,
					"("+phrase+")%",
					"%/ "+phrase,
					limit)
			}
			if qErr == nil {
				type candidateRow struct {
					id         int64
					term       string
					definition string
					studySetID int64
				}
				var rawMatches []candidateRow
				for rows.Next() {
					var m candidateRow
					if rows.Scan(&m.id, &m.term, &m.definition, &m.studySetID) == nil {
						rawMatches = append(rawMatches, m)
					}
				}
				rows.Close()

				for _, m := range rawMatches {
					if !matchesTermBoundary(m.term, phrase) {
						continue
					}
					matchedAny = true
					if foundIDs[m.id] {
						continue
					}
					foundIDs[m.id] = true
					wasLinked := alreadyLinked[m.id]
					found = append(found, foundCard{
						FlashcardID:   m.id,
						Term:          m.term,
						Definition:    m.definition,
						StudySetID:    m.studySetID,
						AlreadyLinked: wasLinked,
					})
					if !wasLinked {
						_, _ = h.db.ExecContext(ctx, `
							INSERT INTO quiz_vocabulary_links (user_id, quiz_set_id, question_key, flashcard_id)
							VALUES ($1, $2, $3, $4)
							ON CONFLICT DO NOTHING
						`, userID, setID, input.QuestionKey, m.id)
						alreadyLinked[m.id] = true
					}
				}
			}
		}

		if matchedAny {
			continue
		}

		// Create temp card in "[Temp] <folderTitle>" inside first folder if enabled
		if createTemp && len(folderSets.FolderIDs) > 0 {
			if tempSetID == 0 {
				tID, err := h.getOrCreateFolderTempSet(ctx, folderSets.FolderIDs[0], userID, lang, isJapanese)
				if err != nil {
					continue
				}
				tempSetID = tID
			}

			// Avoid creating duplicate card with exact same term inside temp set
			var existingID int64
			var existingDef string
			err := h.db.QueryRowContext(ctx, `
				SELECT id, definition FROM flashcards
				WHERE study_set_id = $1 AND LOWER(term) = LOWER($2)
				LIMIT 1
			`, tempSetID, phrase).Scan(&existingID, &existingDef)
			if err == nil && existingID > 0 {
				if !foundIDs[existingID] {
					foundIDs[existingID] = true
					wasLinked := alreadyLinked[existingID]
					found = append(found, foundCard{
						FlashcardID:   existingID,
						Term:          phrase,
						Definition:    existingDef,
						StudySetID:    tempSetID,
						AlreadyLinked: wasLinked,
					})
					if !wasLinked {
						_, _ = h.db.ExecContext(ctx, `
							INSERT INTO quiz_vocabulary_links (user_id, quiz_set_id, question_key, flashcard_id)
							VALUES ($1, $2, $3, $4)
							ON CONFLICT DO NOTHING
						`, userID, setID, input.QuestionKey, existingID)
						alreadyLinked[existingID] = true
					}
				}
				continue
			}

			dictRes := lookupTempCardDefinition(ctx, phrase, isJapanese, isEnglish)
			def := dictRes.Definition
			if strings.TrimSpace(def) == "" {
				def = "(Chưa có nghĩa)"
			}
			var nextPos int
			_ = h.db.QueryRowContext(ctx, `
				SELECT COALESCE(MAX(position), -1) + 1 FROM flashcards WHERE study_set_id = $1
			`, tempSetID).Scan(&nextPos)

			var newID int64
			if err := h.db.QueryRowContext(ctx, `
				INSERT INTO flashcards (study_set_id, term, definition, example_sentence, hint_explanation, synonyms, position)
				VALUES ($1, $2, $3, $4, $5, '', $6)
				RETURNING id
			`, tempSetID, phrase, def, dictRes.Example, dictRes.Hint, nextPos).Scan(&newID); err == nil && newID > 0 {
				_, _ = h.db.ExecContext(ctx, `
					INSERT INTO quiz_vocabulary_links (user_id, quiz_set_id, question_key, flashcard_id)
					VALUES ($1, $2, $3, $4)
					ON CONFLICT DO NOTHING
				`, userID, setID, input.QuestionKey, newID)
				alreadyLinked[newID] = true
				created = append(created, createdCard{
					FlashcardID: newID,
					Term:        phrase,
					Definition:  def,
					StudySetID:  tempSetID,
				})
			}
		}
	}

	resp := map[string]any{
		"found":   found,
		"created": created,
	}
	if tempSetID > 0 {
		resp["tempSetId"] = tempSetID
	}
	WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) getOrCreateFolderTempSet(ctx context.Context, folderID, userID int64, lang string, isJapanese bool) (int64, error) {
	var folderTitle string
	err := h.db.QueryRowContext(ctx, `SELECT title FROM folders WHERE id = $1 AND user_id = $2`, folderID, userID).Scan(&folderTitle)
	if err != nil {
		return 0, err
	}
	if strings.TrimSpace(folderTitle) == "" {
		folderTitle = "Folder"
	}
	tempTitle := fmt.Sprintf("[Temp] %s", folderTitle)

	var existingID int64
	err = h.db.QueryRowContext(ctx, `
		SELECT s.id
		FROM study_sets s
		JOIN folder_to_study_sets fs ON fs.study_set_id = s.id
		WHERE fs.folder_id = $1
		  AND s.content_type = 'flashcard'
		  AND s.title = $2
		  AND s.user_id = $3
		  AND NOT s.moderation_hidden
		LIMIT 1
	`, folderID, tempTitle, userID).Scan(&existingID)
	if err == nil && existingID > 0 {
		return existingID, nil
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}

	termLang := lang
	if termLang == "" {
		if isJapanese {
			termLang = "ja-JP"
		} else {
			termLang = "en-US"
		}
	}
	var newID int64
	err = h.db.QueryRowContext(ctx, `
		INSERT INTO study_sets (user_id, title, description, content_type, term_language, definition_language, visibility)
		VALUES ($1, $2, 'Bộ từ vựng tạm — tạo tự động khi phân tích câu hỏi.', 'flashcard', $3, 'vi-VN', 'private')
		RETURNING id
	`, userID, tempTitle, termLang).Scan(&newID)
	if err != nil {
		return 0, err
	}
	_, err = h.db.ExecContext(ctx, `
		INSERT INTO folder_to_study_sets (folder_id, study_set_id)
		VALUES ($1, $2)
		ON CONFLICT DO NOTHING
	`, folderID, newID)
	if err != nil {
		return 0, err
	}
	return newID, nil
}
