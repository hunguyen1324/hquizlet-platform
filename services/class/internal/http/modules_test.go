package http

import (
	"context"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
)

func TestModuleRoutesAndInput(t *testing.T) {
	for _, tc := range []struct{ method, path, op string }{
		{"POST", "", "create"}, {"PUT", "reorder", "order"}, {"PUT", "2", "edit"}, {"DELETE", "2", "delete"},
		{"POST", "2/items", "attach"}, {"PUT", "2/items/reorder", "orderItems"}, {"DELETE", "2/items/3", "detach"},
		{"DELETE", "2/items/0", ""}, {"PUT", "-1", ""}, {"POST", "3/items/more", ""},
	} {
		var parts []string
		if tc.path != "" {
			parts = strings.Split(tc.path, "/")
		}
		if got, _, _ := moduleOperation(tc.method, parts); got != tc.op {
			t.Errorf("%s %s: %q", tc.method, tc.path, got)
		}
	}
	for _, title := range []string{"  ", strings.Repeat("ế", 201)} {
		if (&moduleInput{Title: title}).valid("create") {
			t.Error("invalid title accepted")
		}
	}
	if !(&moduleInput{Title: strings.Repeat("ế", 200)}).valid("create") {
		t.Error("valid unicode title rejected")
	}
	if (&moduleInput{ItemID: 1, ItemType: "other"}).valid("attach") {
		t.Error("invalid type accepted")
	}
}

func TestModuleRead(t *testing.T) {
	db, m, _ := sqlmock.New()
	defer db.Close()
	h := Handler{db: db}
	w := httptest.NewRecorder()
	r := httptest.NewRequest("GET", "/", nil)
	h.moduleRouter(w, r, 1, nil)
	if w.Code != 503 {
		t.Fatal("missing access must fail closed")
	}
	m.ExpectQuery("(?s)WITH resources.*m.published OR \\$10.*ORDER BY m.position").
		WithArgs(1, false, true, false, 7, false, false, false, false, false).
		WillReturnRows(sqlmock.NewRows([]string{"id", "title", "description", "published", "items"}).AddRow(2, "Week", "", true, `[{"id":3,"itemId":9,"itemType":"video","title":"Lesson"}]`))
	w = httptest.NewRecorder()
	if err := h.listModules(w, r, modulePermissions(1, 7, []string{"class-content:ViewVideo"}), false, false); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(w.Body.String(), `"title":"Lesson"`) {
		t.Fatal(w.Body.String())
	}
}

func TestModuleChanges(t *testing.T) {
	for _, tc := range []struct {
		name, op string
		ids      []int64
		ok       bool
	}{
		{"foreign resource", "attach", nil, false}, {"duplicate", "orderItems", []int64{4, 4}, false},
		{"unknown", "orderItems", []int64{4, 10}, false}, {"missing", "orderItems", []int64{4}, false},
		{"keep hidden slot", "orderItems", []int64{5, 4}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db, m, _ := sqlmock.New()
			defer db.Close()
			h := Handler{db: db}
			m.ExpectBegin()
			m.ExpectQuery("SELECT id FROM classes").WithArgs(1).WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(1))
			m.ExpectQuery("SELECT id FROM class_modules WHERE class_id").WithArgs(1, 2).WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(2))
			if tc.op == "attach" {
				m.ExpectExec("(?s)FROM class_documents WHERE class_id=\\$1.*INSERT INTO class_module_items.*FROM resources WHERE kind=\\$11 AND rid=\\$12").
					WithArgs(1, false, false, false, 7, true, false, false, false, 2, "document", 99, "").WillReturnResult(sqlmock.NewResult(0, 0))
			} else {
				m.ExpectQuery("(?s)WITH resources.*SELECT i.id,i.position").WillReturnRows(sqlmock.NewRows([]string{"id", "position"}).AddRow(4, 0).AddRow(5, 2))
			}
			if tc.ok {
				m.ExpectExec("UPDATE class_module_items").WithArgs(5, 0).WillReturnResult(sqlmock.NewResult(0, 1))
				m.ExpectExec("UPDATE class_module_items").WithArgs(4, 2).WillReturnResult(sqlmock.NewResult(0, 1))
				m.ExpectCommit()
			} else {
				m.ExpectRollback()
			}
			err := h.changeModule(context.Background(), modulePermissions(1, 7, []string{"class-document:Read"}), tc.op, 2, 0, moduleInput{ItemIDs: tc.ids, ItemType: "document", ItemID: 99})
			if tc.ok && err != nil || !tc.ok && !errors.Is(err, errModuleConflict) {
				t.Fatal(err)
			}
			if err = m.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}
