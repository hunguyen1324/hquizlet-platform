package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"math"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

type convertCardRow struct {
	ID              int64
	Term            string
	Definition      string
	ExampleSentence string
	HintExplanation string
	Synonyms        string
	ImageURL        sql.NullString
}

type convertQuizQuestionRow struct {
	ID                int64
	Position          int
	QuestionText      string
	QuestionType      string
	CorrectAnswer     sql.NullString
	TimeInSeconds     sql.NullInt64
	AnswerExplanation sql.NullString
	ImageURL          sql.NullString
	Options           []convertOptionRow
}

type convertOptionRow struct {
	Text      string
	Position  int
	IsCorrect bool
}

var htmlTagStripRe = regexp.MustCompile(`<[^>]+>`)

func stripHTMLTags(raw string) string {
	clean := htmlTagStripRe.ReplaceAllString(raw, " ")
	return strings.Join(strings.Fields(clean), " ")
}

func normalizeCompare(s string) string {
	return strings.ToLower(strings.Join(strings.Fields(strings.TrimSpace(s)), " "))
}

func parseSynonyms(raw string) map[string]bool {
	out := map[string]bool{}
	for _, part := range strings.FieldsFunc(raw, func(r rune) bool {
		return r == ',' || r == ';' || r == '/' || r == '|'
	}) {
		if norm := normalizeCompare(part); norm != "" {
			out[norm] = true
		}
	}
	return out
}

// buildSmartDistractors selects up to want realistic distractor strings from pool:
// - never duplicates the correct answer or card synonyms
// - balances character length with the correct answer
// - deterministic tie-breaking based on card ID + candidate text
func buildSmartDistractors(source convertCardRow, correct string, pool []convertCardRow, pickTerm bool, want int) []string {
	if want <= 0 {
		return nil
	}
	correctNorm := normalizeCompare(correct)
	correctLen := utf8.RuneCountInString(correct)
	blocked := parseSynonyms(source.Synonyms)
	blocked[correctNorm] = true
	if normTerm := normalizeCompare(source.Term); normTerm != "" {
		blocked[normTerm] = true
	}
	if normDef := normalizeCompare(source.Definition); normDef != "" {
		blocked[normDef] = true
	}

	type scored struct {
		text string
		diff int
		tie  uint32
	}
	seen := map[string]bool{}
	var candidates []scored
	for _, other := range pool {
		if other.ID == source.ID {
			continue
		}
		val := strings.TrimSpace(other.Definition)
		if pickTerm {
			val = strings.TrimSpace(other.Term)
		}
		if val == "" {
			continue
		}
		norm := normalizeCompare(val)
		if blocked[norm] || seen[norm] {
			continue
		}
		// Skip if other's synonyms overlap with our correct answer
		otherSyns := parseSynonyms(other.Synonyms)
		if otherSyns[correctNorm] {
			continue
		}
		seen[norm] = true
		diff := int(math.Abs(float64(utf8.RuneCountInString(val) - correctLen)))
		h := fnv.New32a()
		_, _ = h.Write([]byte(fmt.Sprintf("%d:%s", source.ID, norm)))
		candidates = append(candidates, scored{text: val, diff: diff, tie: h.Sum32()})
	}

	sort.Slice(candidates, func(i, j int) bool {
		if candidates[i].diff != candidates[j].diff {
			return candidates[i].diff < candidates[j].diff
		}
		return candidates[i].tie < candidates[j].tie
	})

	out := make([]string, 0, want)
	for i := 0; i < len(candidates) && len(out) < want; i++ {
		out = append(out, candidates[i].text)
	}
	return out
}

// buildClozePrompt turns an example sentence containing term into a fill-in-the-blank prompt.
func buildClozePrompt(term, definition, example string) (prompt string, usedCloze bool) {
	cleanTerm := strings.TrimSpace(term)
	cleanEx := strings.TrimSpace(example)
	if cleanTerm != "" && cleanEx != "" {
		re, err := regexp.Compile("(?i)" + regexp.QuoteMeta(cleanTerm))
		if err == nil && re.MatchString(cleanEx) {
			masked := re.ReplaceAllString(cleanEx, "_____")
			if strings.TrimSpace(definition) != "" {
				return fmt.Sprintf("Điền từ còn thiếu: %s (Gợi ý: %s)", masked, strings.TrimSpace(definition)), true
			}
			return fmt.Sprintf("Điền từ còn thiếu: %s", masked), true
		}
	}
	return fmt.Sprintf("Nhập thuật ngữ tương ứng với: %s", strings.TrimSpace(definition)), false
}

// resolveQuizCorrectText extracts the human-readable correct answer text (never raw "A"/"B" when options exist).
func resolveQuizCorrectText(q convertQuizQuestionRow) string {
	raw := strings.TrimSpace(q.CorrectAnswer.String)
	if q.QuestionType == "true_false" {
		if strings.EqualFold(raw, "true") {
			return "Đúng"
		}
		if strings.EqualFold(raw, "false") {
			return "Sai"
		}
	}
	if len(q.Options) > 0 {
		var correctTexts []string
		for _, opt := range q.Options {
			if opt.IsCorrect && strings.TrimSpace(opt.Text) != "" {
				correctTexts = append(correctTexts, strings.TrimSpace(opt.Text))
			}
		}
		if len(correctTexts) > 0 {
			return strings.Join(correctTexts, "; ")
		}
		// Match letter A/B/C/D if is_correct wasn't flagged
		if len(raw) == 1 {
			idx := int(strings.ToUpper(raw)[0] - 'A')
			if idx >= 0 && idx < len(q.Options) && strings.TrimSpace(q.Options[idx].Text) != "" {
				return strings.TrimSpace(q.Options[idx].Text)
			}
		}
		for _, opt := range q.Options {
			if strings.EqualFold(strings.TrimSpace(opt.Text), raw) {
				return strings.TrimSpace(opt.Text)
			}
		}
	}
	return raw
}

func deterministicOptionOrder(seed int64, correct string, distractors []string) ([]convertOptionRow, int) {
	type opt struct {
		text      string
		isCorrect bool
		key       uint32
	}
	items := make([]opt, 0, 1+len(distractors))
	add := func(text string, ok bool) {
		h := fnv.New32a()
		_, _ = h.Write([]byte(fmt.Sprintf("%d:%s", seed, text)))
		items = append(items, opt{text: text, isCorrect: ok, key: h.Sum32()})
	}
	add(correct, true)
	for _, d := range distractors {
		add(d, false)
	}
	sort.Slice(items, func(i, j int) bool { return items[i].key < items[j].key })

	out := make([]convertOptionRow, len(items))
	correctIdx := 0
	for i, it := range items {
		out[i] = convertOptionRow{Text: it.text, Position: i, IsCorrect: it.isCorrect}
		if it.isCorrect {
			correctIdx = i
		}
	}
	return out, correctIdx
}

// POST /v1/study-sets/{id}/convert/to-quiz
func (h *Handler) convertFlashcardsToQuiz(w http.ResponseWriter, r *http.Request, setID int64) {
	if r.Method != http.MethodPost {
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	userID := userIDFromHeader(r)
	if userID <= 0 {
		WriteError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	ctx := r.Context()
	if err := h.progress.Authorize(ctx, userID, setID); err != nil {
		WriteServiceError(w, err)
		return
	}

	var in struct {
		Title         string `json:"title"`
		Direction     string `json:"direction"` // term_to_def | def_to_term | mixed | cloze
		QuestionCount int    `json:"questionCount"`
		TimeInSeconds int    `json:"timeInSeconds"`
		Visibility    string `json:"visibility"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10)).Decode(&in)
	}

	var srcTitle, srcTermLang, srcDefLang, srcContentType string
	if err := h.db.QueryRowContext(ctx,
		`SELECT title, term_language, definition_language, content_type FROM study_sets WHERE id=$1 AND NOT moderation_hidden`,
		setID,
	).Scan(&srcTitle, &srcTermLang, &srcDefLang, &srcContentType); err != nil {
		WriteError(w, http.StatusNotFound, "không tìm thấy học phần gốc")
		return
	}
	if srcContentType != "flashcard" && srcContentType != "" {
		WriteError(w, http.StatusBadRequest, "chỉ có thể chuyển đổi từ bộ Flashcard sang Quiz")
		return
	}

	rows, err := h.db.QueryContext(ctx, `
		SELECT id, term, definition, example_sentence, hint_explanation, synonyms, image_url
		FROM flashcards
		WHERE study_set_id = $1
		ORDER BY position ASC, id ASC
		LIMIT 500
	`, setID)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	defer rows.Close()
	var cards []convertCardRow
	for rows.Next() {
		var c convertCardRow
		if err := rows.Scan(&c.ID, &c.Term, &c.Definition, &c.ExampleSentence, &c.HintExplanation, &c.Synonyms, &c.ImageURL); err != nil {
			WriteServiceError(w, err)
			return
		}
		if strings.TrimSpace(c.Term) != "" && strings.TrimSpace(c.Definition) != "" {
			cards = append(cards, c)
		}
	}
	if len(cards) == 0 {
		WriteError(w, http.StatusUnprocessableEntity, "bộ Flashcard chưa có thẻ hợp lệ để tạo Quiz")
		return
	}

	direction := in.Direction
	switch direction {
	case "term_to_def", "def_to_term", "mixed", "cloze":
	default:
		direction = "term_to_def"
	}
	limit := in.QuestionCount
	if limit <= 0 || limit > len(cards) {
		limit = len(cards)
	}
	if limit > 200 {
		limit = 200
	}
	timeSec := in.TimeInSeconds
	if timeSec < 5 || timeSec > 300 {
		timeSec = 20
	}
	vis := in.Visibility
	if vis != "public" {
		vis = "private"
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = fmt.Sprintf("Quiz · %s", srcTitle)
	}
	if utf8.RuneCountInString(title) > 200 {
		title = string([]rune(title)[:200])
	}

	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	defer tx.Rollback()

	var newSetID int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO study_sets(user_id, title, description, content_type, term_language, definition_language, visibility, source_set_id)
		VALUES($1, $2, $3, 'quiz', $4, $5, $6, $7)
		RETURNING id
	`, userID, title, fmt.Sprintf("Bộ Quiz liên kết được tạo tự động từ Flashcard \"%s\".", srcTitle), srcTermLang, srcDefLang, vis, setID).Scan(&newSetID)
	if err != nil {
		WriteServiceError(w, err)
		return
	}

	createdCount := 0
	for i := 0; i < limit; i++ {
		card := cards[i]
		qType := "multiple_choice"
		prompt := card.Term
		answer := card.Definition
		pickTerm := false

		switch direction {
		case "def_to_term":
			prompt = card.Definition
			answer = card.Term
			pickTerm = true
		case "mixed":
			if i%3 == 1 {
				prompt = card.Definition
				answer = card.Term
				pickTerm = true
			} else if i%3 == 2 && strings.TrimSpace(card.ExampleSentence) != "" {
				qType = "written"
				prompt, _ = buildClozePrompt(card.Term, card.Definition, card.ExampleSentence)
				answer = card.Term
			}
		case "cloze":
			qType = "written"
			prompt, _ = buildClozePrompt(card.Term, card.Definition, card.ExampleSentence)
			answer = card.Term
		}

		var opts []convertOptionRow
		if qType == "multiple_choice" {
			distractors := buildSmartDistractors(card, answer, cards, pickTerm, 3)
			if len(distractors) == 0 {
				qType = "written"
			} else {
				opts, _ = deterministicOptionOrder(card.ID+int64(i)*31, answer, distractors)
			}
		}

		explanation := strings.TrimSpace(card.HintExplanation)
		if explanation == "" && strings.TrimSpace(card.ExampleSentence) != "" {
			explanation = "Ví dụ: " + strings.TrimSpace(card.ExampleSentence)
		}

		var qID int64
		err = tx.QueryRowContext(ctx, `
			INSERT INTO quiz_question(
				study_set_id, position, question_text, question_type, correct_answer,
				time_in_seconds, answer_explanation, image_url, source_flashcard_id, sync_mode
			) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'linked')
			RETURNING id
		`, newSetID, i, prompt, qType, answer, timeSec, nullIfEmpty(explanation), card.ImageURL, card.ID).Scan(&qID)
		if err != nil {
			WriteServiceError(w, err)
			return
		}

		for _, opt := range opts {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO quiz_question_option(question_id, text, position, is_correct)
				VALUES($1,$2,$3,$4)
			`, qID, opt.Text, opt.Position, opt.IsCorrect); err != nil {
				WriteServiceError(w, err)
				return
			}
		}

		if _, err := tx.ExecContext(ctx, `
			INSERT INTO question_flashcard_links(quiz_set_id, question_id, question_key, flashcard_id, link_type, created_by)
			VALUES($1, $2, $3, $4, 'generated_from_card', $5)
			ON CONFLICT DO NOTHING
		`, newSetID, qID, fmt.Sprintf("q-%d", qID), card.ID, userID); err != nil {
			WriteServiceError(w, err)
			return
		}
		createdCount++
	}

	if err := tx.Commit(); err != nil {
		WriteServiceError(w, err)
		return
	}

	WriteJSON(w, http.StatusCreated, map[string]any{
		"studySetId":  newSetID,
		"title":       title,
		"itemCount":   createdCount,
		"sourceSetId": setID,
		"contentType": "quiz",
	})
}

// POST /v1/study-sets/{id}/convert/to-flashcards
func (h *Handler) convertQuizToFlashcards(w http.ResponseWriter, r *http.Request, setID int64) {
	if r.Method != http.MethodPost {
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	userID := userIDFromHeader(r)
	if userID <= 0 {
		WriteError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	ctx := r.Context()
	if err := h.progress.Authorize(ctx, userID, setID); err != nil {
		WriteServiceError(w, err)
		return
	}

	var in struct {
		Title      string `json:"title"`
		Strategy   string `json:"strategy"` // qa | vocab
		Visibility string `json:"visibility"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10)).Decode(&in)
	}

	var srcTitle, srcTermLang, srcDefLang, srcContentType string
	if err := h.db.QueryRowContext(ctx,
		`SELECT title, term_language, definition_language, content_type FROM study_sets WHERE id=$1 AND NOT moderation_hidden`,
		setID,
	).Scan(&srcTitle, &srcTermLang, &srcDefLang, &srcContentType); err != nil {
		WriteError(w, http.StatusNotFound, "không tìm thấy bộ Quiz gốc")
		return
	}
	if srcContentType != "quiz" {
		WriteError(w, http.StatusBadRequest, "chỉ có thể chuyển đổi từ bộ Quiz sang Flashcard")
		return
	}

	strategy := in.Strategy
	if strategy != "vocab" {
		strategy = "qa"
	}
	vis := in.Visibility
	if vis != "public" {
		vis = "private"
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = fmt.Sprintf("Flashcard · %s", srcTitle)
	}
	if utf8.RuneCountInString(title) > 200 {
		title = string([]rune(title)[:200])
	}

	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	defer tx.Rollback()

	var newSetID int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO study_sets(user_id, title, description, content_type, term_language, definition_language, visibility, source_set_id)
		VALUES($1, $2, $3, 'flashcard', $4, $5, $6, $7)
		RETURNING id
	`, userID, title, fmt.Sprintf("Bộ Flashcard liên kết được trích xuất từ Quiz \"%s\".", srcTitle), srcTermLang, srcDefLang, vis, setID).Scan(&newSetID)
	if err != nil {
		WriteServiceError(w, err)
		return
	}

	createdCount := 0
	if strategy == "vocab" {
		err = tx.QueryRowContext(ctx, `
			WITH linked_ids AS (
				SELECT DISTINCT flashcard_id FROM question_flashcard_links WHERE quiz_set_id = $1
				UNION
				SELECT DISTINCT flashcard_id FROM quiz_vocabulary_links WHERE quiz_set_id = $1
				UNION
				SELECT DISTINCT source_flashcard_id FROM quiz_question WHERE study_set_id = $1 AND source_flashcard_id IS NOT NULL
			), copied AS (
				INSERT INTO flashcards(study_set_id, term, definition, example_sentence, hint_explanation, synonyms, image_url, position)
				SELECT $2, f.term, f.definition, f.example_sentence, f.hint_explanation, f.synonyms, f.image_url,
				       (row_number() OVER (ORDER BY f.id) - 1)::int
				FROM flashcards f
				JOIN linked_ids l ON l.flashcard_id = f.id
				RETURNING id
			)
			SELECT count(*) FROM copied
		`, setID, newSetID).Scan(&createdCount)
		if err != nil {
			WriteServiceError(w, err)
			return
		}
	}

	// Direct Q&A extraction (default, or fallback when vocab links were empty)
	if createdCount == 0 {
		questions, err := h.loadQuizQuestionsWithOptions(ctx, setID, 200)
		if err != nil {
			WriteServiceError(w, err)
			return
		}
		for i, q := range questions {
			term := stripHTMLTags(q.QuestionText)
			def := stripHTMLTags(resolveQuizCorrectText(q))
			if term == "" || def == "" {
				continue
			}
			hint := stripHTMLTags(q.AnswerExplanation.String)
			var cardID int64
			if err := tx.QueryRowContext(ctx, `
				INSERT INTO flashcards(study_set_id, term, definition, hint_explanation, image_url, position, source_question_id)
				VALUES($1, $2, $3, $4, $5, $6, $7)
				RETURNING id
			`, newSetID, term, def, hint, q.ImageURL, i, q.ID).Scan(&cardID); err != nil {
				WriteServiceError(w, err)
				return
			}
			_, _ = tx.ExecContext(ctx, `
				INSERT INTO question_flashcard_links(quiz_set_id, question_id, question_key, flashcard_id, link_type, created_by)
				VALUES($1, $2, $3, $4, 'extracted_from_question', $5)
				ON CONFLICT DO NOTHING
			`, setID, q.ID, fmt.Sprintf("q-%d", q.ID), cardID, userID)
			createdCount++
		}
	}

	if createdCount == 0 {
		WriteError(w, http.StatusUnprocessableEntity, "bộ Quiz chưa có câu hỏi hợp lệ để tạo Flashcard")
		return
	}

	if err := tx.Commit(); err != nil {
		WriteServiceError(w, err)
		return
	}

	WriteJSON(w, http.StatusCreated, map[string]any{
		"studySetId":  newSetID,
		"title":       title,
		"itemCount":   createdCount,
		"sourceSetId": setID,
		"contentType": "flashcard",
	})
}

func (h *Handler) loadQuizQuestionsWithOptions(ctx context.Context, setID int64, limit int) ([]convertQuizQuestionRow, error) {
	qRows, err := h.db.QueryContext(ctx, `
		SELECT id, position, question_text, question_type, correct_answer, time_in_seconds, answer_explanation, image_url
		FROM quiz_question
		WHERE study_set_id = $1
		ORDER BY position ASC, id ASC
		LIMIT $2
	`, setID, limit)
	if err != nil {
		return nil, err
	}
	defer qRows.Close()

	var questions []convertQuizQuestionRow
	indexByID := map[int64]int{}
	for qRows.Next() {
		var q convertQuizQuestionRow
		if err := qRows.Scan(&q.ID, &q.Position, &q.QuestionText, &q.QuestionType, &q.CorrectAnswer, &q.TimeInSeconds, &q.AnswerExplanation, &q.ImageURL); err != nil {
			return nil, err
		}
		indexByID[q.ID] = len(questions)
		questions = append(questions, q)
	}
	if len(questions) == 0 {
		return questions, nil
	}

	optRows, err := h.db.QueryContext(ctx, `
		SELECT o.question_id, o.text, o.position, o.is_correct
		FROM quiz_question_option o
		JOIN quiz_question q ON q.id = o.question_id
		WHERE q.study_set_id = $1
		ORDER BY o.question_id ASC, o.position ASC, o.id ASC
	`, setID)
	if err != nil {
		return nil, err
	}
	defer optRows.Close()
	for optRows.Next() {
		var qID int64
		var opt convertOptionRow
		if err := optRows.Scan(&qID, &opt.Text, &opt.Position, &opt.IsCorrect); err != nil {
			return nil, err
		}
		if idx, ok := indexByID[qID]; ok {
			questions[idx].Options = append(questions[idx].Options, opt)
		}
	}
	return questions, nil
}

// GET /internal/study-sets/{id}/live-questions
// Returns questions for Live Game from EITHER a Flashcard set OR a Quiz set.
func (h *Handler) getLiveQuestionsInternal(w http.ResponseWriter, r *http.Request, setID int64) {
	userID := userIDFromHeader(r)
	ctx := r.Context()

	var ownerID int64
	var title, contentType, visibility string
	err := h.db.QueryRowContext(ctx, `
		SELECT user_id, title, content_type, visibility
		FROM study_sets
		WHERE id = $1 AND NOT moderation_hidden
	`, setID).Scan(&ownerID, &title, &contentType, &visibility)
	if err != nil {
		WriteError(w, http.StatusNotFound, "study set not found")
		return
	}
	if ownerID != userID && visibility != "public" {
		if err := h.progress.Authorize(ctx, userID, setID); err != nil {
			WriteServiceError(w, err)
			return
		}
	}

	type liveQuestionPayload struct {
		FlashcardID  int64    `json:"flashcardId"`
		QuestionID   int64    `json:"questionId,omitempty"`
		Term         string   `json:"term"`
		Definition   string   `json:"definition"`
		Choices      []string `json:"choices"`
		CorrectIndex int      `json:"correctIndex"`
	}

	resp := map[string]any{
		"id":          setID,
		"userId":      ownerID,
		"title":       title,
		"contentType": contentType,
	}

	if contentType == "quiz" {
		rawQuestions, err := h.loadQuizQuestionsWithOptions(ctx, setID, 100)
		if err != nil {
			WriteServiceError(w, err)
			return
		}
		liveQs := make([]liveQuestionPayload, 0, len(rawQuestions))
		for _, q := range rawQuestions {
			prompt := stripHTMLTags(q.QuestionText)
			if prompt == "" {
				continue
			}
			var choices []string
			correctIdx := -1
			if q.QuestionType == "true_false" {
				choices = []string{"Đúng", "Sai"}
				if strings.EqualFold(strings.TrimSpace(q.CorrectAnswer.String), "false") {
					correctIdx = 1
				} else {
					correctIdx = 0
				}
			} else if len(q.Options) >= 2 {
				rawAns := strings.TrimSpace(q.CorrectAnswer.String)
				for i, opt := range q.Options {
					txt := stripHTMLTags(opt.Text)
					choices = append(choices, txt)
					if opt.IsCorrect && correctIdx == -1 {
						correctIdx = i
					}
				}
				if correctIdx == -1 && len(rawAns) == 1 {
					idx := int(strings.ToUpper(rawAns)[0] - 'A')
					if idx >= 0 && idx < len(choices) {
						correctIdx = idx
					}
				}
				if correctIdx == -1 {
					for i, c := range choices {
						if strings.EqualFold(c, stripHTMLTags(rawAns)) {
							correctIdx = i
							break
						}
					}
				}
				if correctIdx == -1 {
					correctIdx = 0
				}
			} else {
				continue
			}
			liveQs = append(liveQs, liveQuestionPayload{
				QuestionID:   q.ID,
				Term:         prompt,
				Definition:   choices[correctIdx],
				Choices:      choices,
				CorrectIndex: correctIdx,
			})
		}
		resp["questions"] = liveQs
		WriteJSON(w, http.StatusOK, resp)
		return
	}

	// Flashcard set: return flashcards for quiz engine generation
	set, err := h.sets.GetAllCardsForInternal(ctx, setID, userID)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	resp["flashcards"] = set.Flashcards
	WriteJSON(w, http.StatusOK, resp)
}

// GET /v1/me/review-queue — Personalized student review queue across Flashcards, SR & Quiz mistakes
func (h *Handler) personalReviewQueue(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	userID := userIDFromHeader(r)
	if userID <= 0 {
		WriteError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	ctx := r.Context()

	type reviewCard struct {
		FlashcardID   int64  `json:"flashcardId"`
		StudySetID    int64  `json:"studySetId"`
		StudySetTitle string `json:"studySetTitle"`
		Term          string `json:"term"`
		Definition    string `json:"definition"`
		WrongCount    int    `json:"wrongCount"`
		MasteryLevel  int    `json:"masteryLevel"`
		Reason        string `json:"reason"` // due | weak
	}
	type missedQuestion struct {
		StudySetID       int64    `json:"studySetId"`
		StudySetTitle    string   `json:"studySetTitle"`
		QuestionKey      string   `json:"questionKey"`
		QuestionText     string   `json:"questionText"`
		WrongCount       int      `json:"wrongCount"`
		TotalAttempts    int      `json:"totalAttempts"`
		LinkedVocabTerms []string `json:"linkedVocabTerms"`
	}

	dueCards := []reviewCard{}
	dueRows, err := h.db.QueryContext(ctx, `
		SELECT DISTINCT ON (f.id)
			f.id, f.study_set_id, s.title, f.term, f.definition,
			COALESCE(p.wrong_count, 0), COALESCE(p.mastery_level, 0)
		FROM flashcards f
		JOIN study_sets s ON s.id = f.study_set_id AND NOT s.moderation_hidden
		LEFT JOIN spaced_repetition sr ON sr.flashcard_id = f.id AND sr.user_id = $1
		LEFT JOIN student_item_progress p ON p.item_type = 'flashcard' AND p.item_id = f.id AND p.user_id = $1
		WHERE (sr.due_at IS NOT NULL AND sr.due_at <= now())
		   OR (p.next_review_at IS NOT NULL AND p.next_review_at <= now())
		ORDER BY f.id, COALESCE(p.wrong_count, 0) DESC
		LIMIT 30
	`, userID)
	if err == nil {
		defer dueRows.Close()
		for dueRows.Next() {
			var c reviewCard
			c.Reason = "due"
			if dueRows.Scan(&c.FlashcardID, &c.StudySetID, &c.StudySetTitle, &c.Term, &c.Definition, &c.WrongCount, &c.MasteryLevel) == nil {
				dueCards = append(dueCards, c)
			}
		}
	}

	weakCards := []reviewCard{}
	weakRows, err := h.db.QueryContext(ctx, `
		SELECT f.id, f.study_set_id, s.title, f.term, f.definition,
		       SUM(r.attempts - r.correct::int)::int AS wrong_cnt,
		       COALESCE(MAX(p.mastery_level), 0)::int
		FROM learning_sessions l
		JOIN learning_card_results r ON r.session_id = l.id
		JOIN flashcards f ON f.id = r.flashcard_id
		JOIN study_sets s ON s.id = f.study_set_id AND NOT s.moderation_hidden
		LEFT JOIN student_item_progress p ON p.item_type = 'flashcard' AND p.item_id = f.id AND p.user_id = $1
		WHERE l.user_id = $1
		GROUP BY f.id, f.study_set_id, s.title, f.term, f.definition
		HAVING SUM(r.attempts - r.correct::int) > 0
		ORDER BY SUM(r.attempts - r.correct::int) DESC, f.id DESC
		LIMIT 30
	`, userID)
	if err == nil {
		defer weakRows.Close()
		for weakRows.Next() {
			var c reviewCard
			c.Reason = "weak"
			if weakRows.Scan(&c.FlashcardID, &c.StudySetID, &c.StudySetTitle, &c.Term, &c.Definition, &c.WrongCount, &c.MasteryLevel) == nil {
				weakCards = append(weakCards, c)
			}
		}
	}

	missed := []missedQuestion{}
	qRows, err := h.db.QueryContext(ctx, `
		SELECT a.study_set_id, s.title, a.question_key,
		       (array_agg(a.question_text ORDER BY a.id DESC))[1] AS q_text,
		       COUNT(*) FILTER (WHERE NOT a.correct)::int AS wrong_cnt,
		       COUNT(*)::int AS total_cnt,
		       COALESCE(
		         (SELECT json_agg(DISTINCT f.term) FROM (
		            SELECT v.flashcard_id FROM quiz_vocabulary_links v WHERE v.quiz_set_id = a.study_set_id AND v.question_key = a.question_key
		            UNION
		            SELECT l.flashcard_id FROM question_flashcard_links l WHERE l.quiz_set_id = a.study_set_id AND (l.question_key = a.question_key OR 'q-'||l.question_id = split_part(a.question_key, '-sub-', 1))
		            UNION
		            SELECT qq.source_flashcard_id FROM quiz_question qq WHERE qq.study_set_id = a.study_set_id AND 'q-'||qq.id = split_part(a.question_key, '-sub-', 1) AND qq.source_flashcard_id IS NOT NULL
		          ) links JOIN flashcards f ON f.id = links.flashcard_id),
		         '[]'::json
		       )
		FROM quiz_question_attempts a
		JOIN study_sets s ON s.id = a.study_set_id AND NOT s.moderation_hidden
		WHERE a.user_id = $1
		GROUP BY a.study_set_id, s.title, a.question_key
		HAVING BOOL_OR(NOT a.correct)
		ORDER BY COUNT(*) FILTER (WHERE NOT a.correct) DESC, a.study_set_id DESC
		LIMIT 30
	`, userID)
	if err == nil {
		defer qRows.Close()
		for qRows.Next() {
			var mq missedQuestion
			var termsJSON []byte
			if qRows.Scan(&mq.StudySetID, &mq.StudySetTitle, &mq.QuestionKey, &mq.QuestionText, &mq.WrongCount, &mq.TotalAttempts, &termsJSON) == nil {
				_ = json.Unmarshal(termsJSON, &mq.LinkedVocabTerms)
				if mq.LinkedVocabTerms == nil {
					mq.LinkedVocabTerms = []string{}
				}
				mq.QuestionText = stripHTMLTags(mq.QuestionText)
				missed = append(missed, mq)
			}
		}
	}

	WriteJSON(w, http.StatusOK, map[string]any{
		"summary": map[string]int{
			"dueCardsCount":        len(dueCards),
			"weakCardsCount":       len(weakCards),
			"missedQuestionsCount": len(missed),
			"totalToReview":        len(dueCards) + len(weakCards) + len(missed),
		},
		"dueCards":        dueCards,
		"weakCards":       weakCards,
		"missedQuestions": missed,
	})
}

// POST /v1/me/review-queue/create-set — Create a personal Flashcard or Quiz review set from the student's own mistakes/due items
func (h *Handler) createPersonalReviewSet(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	userID := userIDFromHeader(r)
	if userID <= 0 {
		WriteError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	ctx := r.Context()

	var in struct {
		Title        string  `json:"title"`
		Mode         string  `json:"mode"` // flashcard | quiz
		FlashcardIDs []int64 `json:"flashcardIds"`
		Questions    []struct {
			StudySetID  int64  `json:"studySetId"`
			QuestionKey string `json:"questionKey"`
		} `json:"questions"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	if len(in.FlashcardIDs)+len(in.Questions) == 0 {
		WriteError(w, http.StatusBadRequest, "vui lòng chọn ít nhất một mục để tạo bộ ôn tập")
		return
	}
	mode := in.Mode
	if mode != "quiz" {
		mode = "flashcard"
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		if mode == "quiz" {
			title = fmt.Sprintf("Ôn lại câu sai (%s)", time.Now().Format("02/01"))
		} else {
			title = fmt.Sprintf("Flashcard ôn lỗi sai (%s)", time.Now().Format("02/01"))
		}
	}

	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	defer tx.Rollback()

	var newSetID int64
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO study_sets(user_id, title, description, content_type, visibility)
		VALUES($1, $2, 'Bộ ôn tập cá nhân tạo tự động từ lỗi sai và thẻ đến hạn.', $3, 'private')
		RETURNING id
	`, userID, title, mode).Scan(&newSetID); err != nil {
		WriteServiceError(w, err)
		return
	}

	createdCount := 0
	if mode == "quiz" {
		seenQ := map[int64]bool{}
		for _, qRef := range in.Questions {
			qID := parseQuestionIDFromKey(qRef.QuestionKey)
			if qID <= 0 || seenQ[qID] {
				continue
			}
			// Verify the user actually attempted this question
			var attempted bool
			_ = tx.QueryRowContext(ctx, `
				SELECT EXISTS(SELECT 1 FROM quiz_question_attempts WHERE user_id=$1 AND study_set_id=$2 AND question_key=$3)
			`, userID, qRef.StudySetID, qRef.QuestionKey).Scan(&attempted)
			if !attempted {
				continue
			}
			seenQ[qID] = true

			var copiedID int64
			err := tx.QueryRowContext(ctx, `
				INSERT INTO quiz_question(study_set_id, position, question_text, question_type, correct_answer, time_in_seconds, audio_url, answer_explanation, paragraph_text, sub_questions, tags, image_url, srt_text, source_flashcard_id)
				SELECT $1, $2, question_text, question_type, correct_answer, time_in_seconds, audio_url, answer_explanation, paragraph_text, sub_questions, tags, image_url, srt_text, source_flashcard_id
				FROM quiz_question WHERE id = $3 AND study_set_id = $4
				RETURNING id
			`, newSetID, createdCount, qID, qRef.StudySetID).Scan(&copiedID)
			if err != nil {
				continue
			}
			_, _ = tx.ExecContext(ctx, `
				INSERT INTO quiz_question_option(question_id, text, position, is_correct)
				SELECT $1, text, position, is_correct FROM quiz_question_option WHERE question_id = $2
			`, copiedID, qID)
			createdCount++
		}
	} else {
		// Copy selected flashcards (verified via user's own progress / SR / ownership)
		seenCard := map[int64]bool{}
		addCardByID := func(cid int64) {
			if cid <= 0 || seenCard[cid] {
				return
			}
			seenCard[cid] = true
			var inserted int64
			err := tx.QueryRowContext(ctx, `
				INSERT INTO flashcards(study_set_id, term, definition, example_sentence, hint_explanation, synonyms, image_url, position)
				SELECT $1, f.term, f.definition, f.example_sentence, f.hint_explanation, f.synonyms, f.image_url, $2
				FROM flashcards f
				JOIN study_sets s ON s.id = f.study_set_id AND NOT s.moderation_hidden
				WHERE f.id = $3
				RETURNING id
			`, newSetID, createdCount, cid).Scan(&inserted)
			if err == nil && inserted > 0 {
				createdCount++
			}
		}

		for _, cid := range in.FlashcardIDs {
			var allowed bool
			_ = tx.QueryRowContext(ctx, `
				SELECT EXISTS(
					SELECT 1 FROM flashcards f
					JOIN study_sets s ON s.id = f.study_set_id AND NOT s.moderation_hidden
					WHERE f.id = $1 AND (
						s.user_id = $2 OR s.visibility = 'public'
						OR EXISTS(SELECT 1 FROM spaced_repetition sr WHERE sr.user_id = $2 AND sr.flashcard_id = f.id)
						OR EXISTS(SELECT 1 FROM learning_sessions l JOIN learning_card_results r ON r.session_id = l.id WHERE l.user_id = $2 AND r.flashcard_id = f.id)
					)
				)
			`, cid, userID).Scan(&allowed)
			if allowed {
				addCardByID(cid)
			}
		}

		// For missed quiz questions: first pull linked flashcards; if none exist, extract direct Q&A flashcard!
		for _, qRef := range in.Questions {
			var attempted bool
			_ = tx.QueryRowContext(ctx, `
				SELECT EXISTS(SELECT 1 FROM quiz_question_attempts WHERE user_id=$1 AND study_set_id=$2 AND question_key=$3)
			`, userID, qRef.StudySetID, qRef.QuestionKey).Scan(&attempted)
			if !attempted {
				continue
			}

			qID := parseQuestionIDFromKey(qRef.QuestionKey)
			beforeCount := createdCount
			linkRows, err := tx.QueryContext(ctx, `
				SELECT DISTINCT flashcard_id FROM (
					SELECT v.flashcard_id FROM quiz_vocabulary_links v WHERE v.quiz_set_id = $1 AND v.question_key = $2
					UNION
					SELECT l.flashcard_id FROM question_flashcard_links l WHERE l.quiz_set_id = $1 AND (l.question_key = $2 OR l.question_id = $3)
					UNION
					SELECT qq.source_flashcard_id FROM quiz_question qq WHERE qq.id = $3 AND qq.source_flashcard_id IS NOT NULL
				) all_links
			`, qRef.StudySetID, qRef.QuestionKey, qID)
			if err == nil {
				var linkedIDs []int64
				for linkRows.Next() {
					var fid int64
					if linkRows.Scan(&fid) == nil {
						linkedIDs = append(linkedIDs, fid)
					}
				}
				linkRows.Close()
				for _, fid := range linkedIDs {
					addCardByID(fid)
				}
			}

			// Fallback: extract direct Q&A flashcard from the quiz question itself
			if createdCount == beforeCount && qID > 0 {
				var q convertQuizQuestionRow
				err := tx.QueryRowContext(ctx, `
					SELECT id, position, question_text, question_type, correct_answer, time_in_seconds, answer_explanation, image_url
					FROM quiz_question WHERE id = $1 AND study_set_id = $2
				`, qID, qRef.StudySetID).Scan(&q.ID, &q.Position, &q.QuestionText, &q.QuestionType, &q.CorrectAnswer, &q.TimeInSeconds, &q.AnswerExplanation, &q.ImageURL)
				if err == nil {
					oRows, oErr := tx.QueryContext(ctx, `SELECT text, position, is_correct FROM quiz_question_option WHERE question_id = $1 ORDER BY position ASC, id ASC`, q.ID)
					if oErr == nil {
						for oRows.Next() {
							var o convertOptionRow
							if oRows.Scan(&o.Text, &o.Position, &o.IsCorrect) == nil {
								q.Options = append(q.Options, o)
							}
						}
						oRows.Close()
					}
					term := stripHTMLTags(q.QuestionText)
					def := stripHTMLTags(resolveQuizCorrectText(q))
					if term != "" && def != "" {
						var cardID int64
						if err := tx.QueryRowContext(ctx, `
							INSERT INTO flashcards(study_set_id, term, definition, hint_explanation, image_url, position, source_question_id)
							VALUES($1, $2, $3, $4, $5, $6, $7)
							RETURNING id
						`, newSetID, term, def, stripHTMLTags(q.AnswerExplanation.String), q.ImageURL, createdCount, q.ID).Scan(&cardID); err == nil && cardID > 0 {
							createdCount++
						}
					}
				}
			}
		}
	}

	if createdCount == 0 {
		WriteError(w, http.StatusUnprocessableEntity, "không có mục hợp lệ nào để tạo bộ ôn tập")
		return
	}

	if err := tx.Commit(); err != nil {
		WriteServiceError(w, err)
		return
	}

	WriteJSON(w, http.StatusCreated, map[string]any{
		"studySetId":  newSetID,
		"title":       title,
		"itemCount":   createdCount,
		"contentType": mode,
	})
}

func parseQuestionIDFromKey(key string) int64 {
	base := strings.Split(key, "-sub-")[0]
	if !strings.HasPrefix(base, "q-") {
		return 0
	}
	id, err := strconv.ParseInt(strings.TrimPrefix(base, "q-"), 10, 64)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

func nullIfEmpty(s string) sql.NullString {
	if strings.TrimSpace(s) == "" {
		return sql.NullString{}
	}
	return sql.NullString{String: s, Valid: true}
}

// syncFlashcardProgressAsync updates unified student_item_progress after Learn/Test/Match/SR events.
func (h *Handler) syncFlashcardProgressAsync(userID, studySetID int64, items []struct {
	FlashcardID int64
	Correct     bool
}) {
	if h.db == nil || userID <= 0 || len(items) == 0 {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		for _, it := range items {
			if it.FlashcardID <= 0 {
				continue
			}
			_, _ = h.db.ExecContext(ctx, `
				INSERT INTO student_item_progress(user_id, item_type, item_id, study_set_id, mastery_level, correct_count, wrong_count, streak, next_review_at, last_seen_at)
				VALUES(
					$1, 'flashcard', $2, $3,
					CASE WHEN $4 THEN 1 ELSE 0 END,
					CASE WHEN $4 THEN 1 ELSE 0 END,
					CASE WHEN $4 THEN 0 ELSE 1 END,
					CASE WHEN $4 THEN 1 ELSE 0 END,
					CASE WHEN $4 THEN now() + interval '1 day' ELSE now() END,
					now()
				)
				ON CONFLICT(user_id, item_type, item_id) DO UPDATE SET
					mastery_level = CASE WHEN $4 THEN LEAST(5, student_item_progress.mastery_level + 1) ELSE GREATEST(0, student_item_progress.mastery_level - 1) END,
					correct_count = student_item_progress.correct_count + CASE WHEN $4 THEN 1 ELSE 0 END,
					wrong_count   = student_item_progress.wrong_count + CASE WHEN $4 THEN 0 ELSE 1 END,
					streak        = CASE WHEN $4 THEN student_item_progress.streak + 1 ELSE 0 END,
					next_review_at = CASE
						WHEN NOT $4 THEN now()
						WHEN LEAST(5, student_item_progress.mastery_level + 1) = 1 THEN now() + interval '1 day'
						WHEN LEAST(5, student_item_progress.mastery_level + 1) = 2 THEN now() + interval '3 days'
						WHEN LEAST(5, student_item_progress.mastery_level + 1) = 3 THEN now() + interval '7 days'
						WHEN LEAST(5, student_item_progress.mastery_level + 1) = 4 THEN now() + interval '14 days'
						ELSE now() + interval '30 days'
					END,
					last_seen_at = now()
			`, userID, it.FlashcardID, studySetID, it.Correct)
		}
	}()
}

// propagateQuizMistakeToFlashcards feeds wrong quiz answers back into linked flashcards' student_item_progress.
func (h *Handler) propagateQuizMistakeToFlashcards(ctx context.Context, userID, quizSetID int64, wrongKeys []string) {
	if h.db == nil || userID <= 0 || len(wrongKeys) == 0 {
		return
	}
	_, _ = h.db.ExecContext(ctx, `
		WITH target_cards AS (
			SELECT DISTINCT f.id, f.study_set_id
			FROM flashcards f
			WHERE f.id IN (
				SELECT l.flashcard_id FROM question_flashcard_links l
				WHERE l.quiz_set_id = $2 AND (l.question_key = ANY($3::text[]) OR 'q-'||l.question_id = ANY($3::text[]))
				UNION
				SELECT v.flashcard_id FROM quiz_vocabulary_links v
				WHERE v.quiz_set_id = $2 AND v.question_key = ANY($3::text[])
				UNION
				SELECT qq.source_flashcard_id FROM quiz_question qq
				WHERE qq.study_set_id = $2 AND 'q-'||qq.id = ANY($3::text[]) AND qq.source_flashcard_id IS NOT NULL
			)
		)
		INSERT INTO student_item_progress(user_id, item_type, item_id, study_set_id, mastery_level, correct_count, wrong_count, streak, next_review_at, last_seen_at)
		SELECT $1, 'flashcard', tc.id, tc.study_set_id, 0, 0, 1, 0, now(), now()
		FROM target_cards tc
		ON CONFLICT(user_id, item_type, item_id) DO UPDATE SET
			mastery_level = GREATEST(0, student_item_progress.mastery_level - 1),
			wrong_count = student_item_progress.wrong_count + 1,
			streak = 0,
			next_review_at = now(),
			last_seen_at = now()
	`, userID, quizSetID, wrongKeys)
}
