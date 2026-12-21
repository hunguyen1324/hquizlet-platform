package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/migration"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/model"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func TestInsightsGuard(t *testing.T) {
	t.Setenv("INTERNAL_SIGNING_KEY", "test-key")
	for _, tc := range []struct {
		method, path, body string
		signed             bool
		want               int
	}{
		{"GET", "mistakes", "", false, 401},
		{"GET", "mistakes?studySetIds=1", "", true, 400},
		{"POST", "review-set?studySetIds=1&userIds=2", `{"ownerUserId":3,"title":"Test","flashcardIds":[]}`, true, 400},
		{"POST", "review-set?studySetIds=1&userIds=2", `{"ownerUserId":3,"title":"Test","flashcardIds":[1],"mode":"quiz"}`, true, 400},
	} {
		r := httptest.NewRequest(tc.method, "/internal/insights/"+tc.path, strings.NewReader(tc.body))
		if tc.signed {
			authz.SignServiceRequest(r, "test-key")
		}
		w := httptest.NewRecorder()
		(&Handler{}).internalInsightsRouter(w, r)
		if w.Code != tc.want {
			t.Errorf("%s got %d", tc.path, w.Code)
		}
	}
}

func TestInsightsPostgres(t *testing.T) {
	dsn := os.Getenv("INSIGHTS_TEST_DSN")
	if dsn == "" {
		t.Skip("set INSIGHTS_TEST_DSN for isolated PostgreSQL test")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	schema := fmt.Sprintf("insights_%d", time.Now().UnixNano())
	if _, err = db.Exec("CREATE SCHEMA " + schema + "; SET search_path TO " + schema); err != nil {
		t.Fatal(err)
	}
	defer db.Exec("DROP SCHEMA " + schema + " CASCADE")
	if err = migration.Run(db); err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`TRUNCATE study_sets RESTART IDENTITY CASCADE; INSERT INTO study_sets(user_id,title,content_type) VALUES(9,'Quiz','quiz'),(9,'Cards','flashcard');
INSERT INTO flashcards(study_set_id,term,definition) VALUES(2,'one','1');
INSERT INTO quiz_question(study_set_id,question_text) VALUES(1,'Number?');
INSERT INTO quiz_question_option(question_id,text,position,is_correct) VALUES(1,'one',1,true);
INSERT INTO quiz_vocabulary_links VALUES(9,1,'q-1',1);
INSERT INTO learning_sessions(user_id,study_set_id,mode,score,total,started_at,idempotency_key) VALUES(3,2,'learn',1,1,now(),'test');
INSERT INTO learning_card_results(session_id,flashcard_id,correct,attempts) VALUES(1,1,true,2);
INSERT INTO protected_quiz_sessions(id,user_id,study_set_id,state,expires_at,active_until)
VALUES('s',3,1,'{"items":[{"referenceKey":"q-1","question":{"questionText":"Number?"}}]}',now(),now());
INSERT INTO quiz_question_attempts(study_set_id,user_id,question_key,correct) VALUES(1,4,'q-1',true)`)
	if err != nil {
		t.Fatal(err)
	}
	h := Handler{db: db}
	for i := 0; i < 2; i++ {
		h.recordQuizAttempts(3, 1, model.QuizSessionView{ID: "s", Results: map[int]bool{0: false}, Answers: map[int]string{0: "two"}})
	}
	sets, users := []int64{1, 2}, []int64{3}
	var raw []byte
	for i := 0; i < 100; i++ {
		if err = db.QueryRow(mistakeQuery, sets, users, 15).Scan(&raw); err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(raw), "Number?") {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	var got struct {
		HardQuestions []struct {
			WrongRatePct, TotalAttempts float64
			LinkedVocabTerms            []string
		}
		HardCards []struct{ WrongRatePct float64 }
	}
	if json.Unmarshal(raw, &got) != nil || len(got.HardQuestions) != 1 || got.HardQuestions[0].WrongRatePct != 100 || got.HardQuestions[0].TotalAttempts != 1 || len(got.HardQuestions[0].LinkedVocabTerms) != 1 || len(got.HardCards) != 1 || got.HardCards[0].WrongRatePct != 50 {
		t.Fatal(string(raw))
	}
	in := reviewRequest{Owner: 9, Title: "Review", Keys: []string{"q-1"}, Cards: []int64{1}}
	ctx := context.Background()
	if _, _, err = h.createReview(ctx, in, sets, []int64{4}); !errors.Is(err, errEmptyReview) {
		t.Fatalf("outside class: %v", err)
	}
	if _, n, err := h.createReview(ctx, in, sets, users); err != nil || n != 1 {
		t.Fatalf("cards: %d %v", n, err)
	}
	in.Mode = "quiz"
	in.Cards = nil
	if _, n, err := h.createReview(ctx, in, sets, users); err != nil || n != 1 {
		t.Fatalf("quiz: %d %v", n, err)
	}
	if _, err = db.Exec("UPDATE study_sets SET visibility='private' WHERE id=1"); err != nil {
		t.Fatal(err)
	}
	if _, _, err = h.createReview(ctx, in, sets, users); !errors.Is(err, errEmptyReview) {
		t.Fatalf("private source: %v", err)
	}
}
