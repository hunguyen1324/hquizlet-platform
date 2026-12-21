package http

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
)

func TestStreamPermissions(t *testing.T) {
	for _, tc := range []struct {
		method, path, body, action string
		want                       int
	}{
		{"GET", "", "", "Comment", 403},
		{"POST", "", `{"body":"test","pinned":true}`, "Post", 403},
		{"PATCH", "1", `{"pinned":false}`, "Read", 403},
		{"POST", "1/comments", `{"body":"  "}`, "Comment", 400},
		{"POST", "1/comments", `{"body":"ok"}`, "Read", 403},
		{"DELETE", "1/comments/0", "", "Moderate", 404},
	} {
		var path []string
		if tc.path != "" {
			path = strings.Split(tc.path, "/")
		}
		w := httptest.NewRecorder()
		(&Handler{}).handleStream(w, httptest.NewRequest(tc.method, "/", strings.NewReader(tc.body)), 5, 8, path, []string{"class-stream:" + tc.action})
		if w.Code != tc.want {
			t.Errorf("%+v got %d", tc, w.Code)
		}
	}
}

func TestStreamScopedDelete(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	mock.ExpectExec(`DELETE FROM class_announcement_comments .*p.class_id=.*c.announcement_id=p.id.*c.author_id=`).WithArgs(5, 1, 2, 8, false).WillReturnResult(sqlmock.NewResult(0, 0))
	w := httptest.NewRecorder()
	(&Handler{db: db}).handleStream(w, httptest.NewRequest("DELETE", "/", nil), 5, 8, []string{"1", "comments", "2"}, []string{"class-stream:Read"})
	if w.Code != 404 || mock.ExpectationsWereMet() != nil {
		t.Fatal(w.Code, mock.ExpectationsWereMet())
	}
}

func TestStreamPage(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	rows := sqlmock.NewRows(strings.Fields("id author title body kind pinned created ref rid count comments"))
	for _, id := range []int{12, 9} {
		rows.AddRow(id, 8, "hello", "body", "announcement", true, time.Now(), "", nil, 2, `[{"id":4},{"id":3}]`)
	}
	mock.ExpectQuery("ORDER BY pinned DESC,created_at DESC,id DESC").WithArgs(5, 0, 0, 2).WillReturnRows(rows)
	w := httptest.NewRecorder()
	(&Handler{db: db}).handleStream(w, httptest.NewRequest("GET", "/?limit=1", nil), 5, 8, nil, []string{"class-stream:Read"})
	s := w.Body.String()
	if w.Code != 200 || !strings.Contains(s, `"nextCursor":"12"`) || !strings.Contains(s, `"comments":[{"id":3`) || strings.Contains(s, `"id":9`) {
		t.Fatal(s, mock.ExpectationsWereMet())
	}
}
