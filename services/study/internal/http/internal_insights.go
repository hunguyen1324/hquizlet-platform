package http

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/model"
)

// Wave 2: call h.recordQuizAttempts(uid, setID, view) after a successful ActWith.
// Only server-graded answers are recorded. Instant results may repeat on submit.
func (h *Handler) recordQuizAttempts(uid, setID int64, view model.QuizSessionView) {
	if h.db == nil || view.ID == "" || len(view.Results) == 0 {
		return
	}
	var indexes []int32
	var selected []string
	var correct []bool
	for i, ok := range view.Results {
		if answer, exists := view.Answers[i]; exists && i >= 0 {
			indexes = append(indexes, int32(i))
			selected = append(selected, answer)
			correct = append(correct, ok)
		}
	}
	if len(indexes) == 0 {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_, _ = h.db.ExecContext(ctx, `WITH graded AS (
 SELECT s.id,COALESCE(p.payload->'items',s.state->'items')->a.idx item,a.answer,a.correct
 FROM protected_quiz_sessions s LEFT JOIN protected_quiz_snapshots p ON p.id=s.snapshot_id
 CROSS JOIN unnest($4::int[],$5::text[],$6::boolean[]) AS a(idx,answer,correct)
 WHERE s.id=$1 AND s.user_id=$2 AND s.study_set_id=$3
 )
 INSERT INTO quiz_question_attempts(session_id,user_id,study_set_id,question_key,question_text,selected_text,correct)
 SELECT id,$2,$3,COALESCE(NULLIF(item->>'referenceKey',''),'q-'||(item#>>'{question,id}')),
 COALESCE(item#>>'{question,questionText}',''),answer,correct FROM graded WHERE item IS NOT NULL
 ON CONFLICT(session_id,question_key) DO NOTHING`, view.ID, uid, setID, indexes, selected, correct)
		// Propagate wrong quiz answers back to linked flashcards in unified student_item_progress
		rows, err := h.db.QueryContext(ctx, `
			SELECT DISTINCT question_key FROM quiz_question_attempts
			WHERE session_id = $1 AND user_id = $2 AND study_set_id = $3 AND NOT correct
		`, view.ID, uid, setID)
		if err == nil {
			var wrongKeys []string
			for rows.Next() {
				var k string
				if rows.Scan(&k) == nil && k != "" {
					wrongKeys = append(wrongKeys, k)
				}
			}
			rows.Close()
			h.propagateQuizMistakeToFlashcards(ctx, uid, setID, wrongKeys)
		}
	}()
}

const mistakeQuery = `
WITH questions AS (
 SELECT a.study_set_id, a.question_key, (array_agg(a.question_text ORDER BY a.id DESC))[1] question_text,
 count(*) FILTER(WHERE NOT a.correct) wrong,count(*) total
 FROM quiz_question_attempts a JOIN study_sets src ON src.id=a.study_set_id AND NOT src.moderation_hidden
 WHERE a.study_set_id=ANY($1::bigint[]) AND a.user_id=ANY($2::bigint[])
 GROUP BY a.study_set_id,a.question_key
 HAVING bool_or(NOT a.correct)
 ORDER BY count(*) FILTER(WHERE NOT a.correct)::numeric/count(*) DESC,wrong DESC,1,2 LIMIT $3
), cards AS (
 SELECT r.flashcard_id,sum(r.attempts-r.correct::int) wrong,sum(r.attempts) total
 FROM learning_sessions l JOIN learning_card_results r ON l.id=r.session_id
 JOIN flashcards f ON f.id=r.flashcard_id AND f.study_set_id=l.study_set_id
 JOIN study_sets src ON src.id=l.study_set_id AND NOT src.moderation_hidden
 WHERE l.study_set_id=ANY($1) AND l.user_id=ANY($2)
 GROUP BY r.flashcard_id HAVING sum(r.attempts-r.correct::int)>0
 ORDER BY sum(r.attempts-r.correct::int)::numeric/sum(r.attempts) DESC,wrong DESC,1 LIMIT $3
)
SELECT json_build_object('hardQuestions',ARRAY(
 SELECT json_build_object('studySetId',s.id,'studySetTitle',s.title,'questionKey',q.question_key,
 'questionText',q.question_text,'wrongCount',wrong,'totalAttempts',total,'wrongRatePct',round(100.0*wrong/total,1),
 'linkedVocabTerms',ARRAY(
  SELECT DISTINCT f.term FROM (
   SELECT v.flashcard_id FROM quiz_vocabulary_links v WHERE v.quiz_set_id=s.id AND v.question_key=q.question_key AND v.user_id=s.user_id
   UNION
   SELECT l.flashcard_id FROM question_flashcard_links l WHERE l.quiz_set_id=s.id AND (l.question_key=q.question_key OR 'q-'||l.question_id=split_part(q.question_key,'-sub-',1))
   UNION
   SELECT qq.source_flashcard_id FROM quiz_question qq WHERE qq.study_set_id=s.id AND 'q-'||qq.id=split_part(q.question_key,'-sub-',1) AND qq.source_flashcard_id IS NOT NULL
  ) links
  JOIN flashcards f ON f.id=links.flashcard_id
  JOIN study_sets vocab ON vocab.id=f.study_set_id AND NOT vocab.moderation_hidden
  ORDER BY f.term))
 FROM questions q JOIN study_sets s ON s.id=q.study_set_id ORDER BY wrong::numeric/total DESC,wrong DESC,s.id,q.question_key
),'hardCards',ARRAY(
 SELECT json_build_object('flashcardId',f.id,'studySetId',f.study_set_id,'term',f.term,'definition',f.definition,
 'wrongCount',wrong,'totalAttempts',total,'wrongRatePct',round(100.0*wrong/total,1))
 FROM cards c JOIN flashcards f ON f.id=c.flashcard_id ORDER BY wrong::numeric/total DESC,wrong DESC,f.id
))`

type reviewRequest struct {
	Owner int64    `json:"ownerUserId"`
	Title string   `json:"title"`
	Cards []int64  `json:"flashcardIds"`
	Keys  []string `json:"quizQuestionKeys"`
	Mode  string   `json:"mode"`
}

func (in *reviewRequest) valid() bool {
	in.Title = strings.TrimSpace(in.Title)
	n := len(in.Cards) + len(in.Keys)
	return in.Owner > 0 && in.Title != "" && len([]rune(in.Title)) <= 200 && n > 0 && n <= 100 &&
		(in.Mode == "" || in.Mode == "flashcard" || in.Mode == "quiz" && len(in.Cards) == 0)
}

func (h *Handler) internalInsightsRouter(w http.ResponseWriter, r *http.Request) {
	if !authz.VerifyServiceRequest(r, os.Getenv("INTERNAL_SIGNING_KEY")) {
		WriteError(w, 401, "invalid service signature")
		return
	}
	q := r.URL.Query()
	sets, users := parseIDList(q.Get("studySetIds")), parseIDList(q.Get("userIds"))
	if len(sets) == 0 || len(users) == 0 {
		WriteError(w, 400, "missing class scope")
		return
	}
	switch {
	case r.Method == "GET" && r.URL.Path == "/internal/insights/mistakes":
		limit, _ := strconv.Atoi(q.Get("limit"))
		if limit <= 0 || limit > 100 {
			limit = 15
		}
		var data json.RawMessage
		if err := h.db.QueryRowContext(r.Context(), mistakeQuery, sets, users, limit).Scan(&data); err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, 200, data)
	case r.Method == "POST" && r.URL.Path == "/internal/insights/review-set":
		var in reviewRequest
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&in) != nil || !in.valid() {
			WriteError(w, 400, "invalid review selection")
			return
		}
		id, count, err := h.createReview(r.Context(), in, sets, users)
		if errors.Is(err, errEmptyReview) {
			WriteError(w, 422, "no matching mistakes")
			return
		}
		if err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, 201, map[string]any{"studySetId": id, "title": in.Title, "itemCount": count})
	default:
		WriteError(w, 405, "unsupported insights request")
	}
}

var errEmptyReview = errors.New("no matching mistakes")

// Never trust browser-provided ids. Match errors in the class scope before copying.
// Class-scoped study sets are already authorized by the class service; allow private & public non-hidden sets.
const reviewQuestions = `WITH mistakes AS (
SELECT DISTINCT study_set_id,question_key FROM quiz_question_attempts a
 JOIN study_sets src ON src.id=a.study_set_id AND NOT src.moderation_hidden
WHERE study_set_id=ANY($1::bigint[]) AND a.user_id=ANY($2::bigint[]) AND question_key=ANY($3::text[]) AND NOT correct
)`

func (h *Handler) createReview(ctx context.Context, in reviewRequest, sets, users []int64) (int64, int64, error) {
	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback()
	if in.Mode == "" {
		in.Mode = "flashcard"
	}
	var id, count int64
	if err = tx.QueryRowContext(ctx, `INSERT INTO study_sets(user_id,title,content_type) VALUES($1,$2,$3) RETURNING id`, in.Owner, in.Title, in.Mode).Scan(&id); err != nil {
		return 0, 0, err
	}
	if in.Mode == "quiz" {
		// Keep reading passages with their children and preserve option ordering.
		err = tx.QueryRowContext(ctx, reviewQuestions+`, source AS (
 SELECT q.*,row_number() over(order by q.study_set_id,q.position,q.id)::int pos
 FROM quiz_question q WHERE EXISTS(SELECT 1 FROM mistakes m WHERE m.study_set_id=q.study_set_id AND split_part(m.question_key,'-sub-',1)='q-'||q.id)
), copied AS (
 INSERT INTO quiz_question(study_set_id,position,question_text,question_type,correct_answer,time_in_seconds,audio_url,answer_explanation,paragraph_text,sub_questions,tags,image_url,srt_text)
 SELECT $4,pos,question_text,question_type,correct_answer,time_in_seconds,audio_url,answer_explanation,paragraph_text,sub_questions,tags,image_url,srt_text FROM source RETURNING id,position
), options AS (
 INSERT INTO quiz_question_option(question_id,text,position,is_correct)
 SELECT c.id,o.text,o.position,o.is_correct FROM copied c JOIN source s ON s.pos=c.position JOIN quiz_question_option o ON o.question_id=s.id
) SELECT count(*) FROM copied`, sets, users, in.Keys, id).Scan(&count)
	} else {
		err = tx.QueryRowContext(ctx, reviewQuestions+`, chosen AS (
 SELECT r.flashcard_id FROM learning_sessions l JOIN learning_card_results r ON l.id=r.session_id
 JOIN flashcards f ON f.id=r.flashcard_id AND f.study_set_id=l.study_set_id
 JOIN study_sets src ON src.id=l.study_set_id AND NOT src.moderation_hidden
 WHERE l.study_set_id=ANY($1) AND l.user_id=ANY($2) AND r.flashcard_id=ANY($4::bigint[]) AND r.attempts>r.correct::int
 UNION
 SELECT v.flashcard_id FROM mistakes m JOIN study_sets s ON s.id=m.study_set_id
 JOIN quiz_vocabulary_links v ON v.quiz_set_id=s.id AND v.user_id=s.user_id AND v.question_key=m.question_key
 JOIN flashcards linked ON linked.id=v.flashcard_id JOIN study_sets vocab ON vocab.id=linked.study_set_id AND NOT vocab.moderation_hidden
 UNION
 SELECT l.flashcard_id FROM mistakes m JOIN question_flashcard_links l ON l.quiz_set_id=m.study_set_id AND (l.question_key=m.question_key OR 'q-'||l.question_id=split_part(m.question_key,'-sub-',1))
 JOIN flashcards linked ON linked.id=l.flashcard_id JOIN study_sets vocab ON vocab.id=linked.study_set_id AND NOT vocab.moderation_hidden
 UNION
 SELECT qq.source_flashcard_id FROM mistakes m JOIN quiz_question qq ON qq.study_set_id=m.study_set_id AND 'q-'||qq.id=split_part(m.question_key,'-sub-',1) AND qq.source_flashcard_id IS NOT NULL
 JOIN flashcards linked ON linked.id=qq.source_flashcard_id JOIN study_sets vocab ON vocab.id=linked.study_set_id AND NOT vocab.moderation_hidden
), copied AS (
 INSERT INTO flashcards(study_set_id,term,definition,image_url,example_sentence,hint_explanation,synonyms)
 SELECT $5,term,definition,image_url,example_sentence,hint_explanation,synonyms FROM flashcards JOIN chosen ON id=flashcard_id ORDER BY id RETURNING id
) SELECT count(*) FROM copied`, sets, users, in.Keys, in.Cards, id).Scan(&count)
	}
	if err != nil {
		return 0, 0, err
	}
	if count == 0 {
		return 0, 0, errEmptyReview
	}
	return id, count, tx.Commit()
}
