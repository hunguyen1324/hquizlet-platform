package http

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"testing"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/migration"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/repository"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/service"
)

func TestKanjiGraphOnlyReturnsFlashcardSets(t *testing.T) {
	dsn := os.Getenv("QUIZ_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("QUIZ_TEST_DATABASE_URL not configured")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := migration.Run(db); err != nil {
		t.Fatal(err)
	}

	uid := time.Now().UnixNano() / 1000
	defer db.Exec("DELETE FROM study_sets WHERE user_id = $1", uid)
	addCard := func(contentType, term string) int64 {
		t.Helper()
		var setID int64
		err := db.QueryRow(`INSERT INTO study_sets (user_id, title, content_type)
			VALUES ($1, $2, $2) RETURNING id`, uid, contentType).Scan(&setID)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(`INSERT INTO flashcards (study_set_id, term, definition)
			VALUES ($1, $2, 'test')`, setID, term); err != nil {
			t.Fatal(err)
		}
		return setID
	}
	setID := addCard("flashcard", "時刻")
	otherFlashcardSet := addCard("flashcard", "時間")
	addCard("quiz", "時計")
	addCard("grammar", "時代")

	h := &Handler{db: db, progress: service.NewProgressService(nil, repository.NewStudySetRepository(db), nil)}
	r := httptest.NewRequest(http.MethodGet, "/v1/study-sets/"+strconv.FormatInt(setID, 10)+"/kanji-graph?term=%E6%99%82", nil)
	r.Header.Set("X-User-ID", strconv.FormatInt(uid, 10))
	w := httptest.NewRecorder()
	h.relatedKanji(w, r, setID)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", w.Code, w.Body)
	}
	var result struct {
		Groups []struct {
			Words []struct {
				StudySetID int64 `json:"studySetId"`
			} `json:"words"`
		} `json:"groups"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Groups) != 1 || len(result.Groups[0].Words) != 2 {
		t.Fatalf("expected one group with two Flashcard words, body = %s", w.Body)
	}
	words := result.Groups[0].Words
	if words[0].StudySetID != setID || words[1].StudySetID != otherFlashcardSet {
		t.Fatalf("unexpected sets in graph: %v", words)
	}
}
