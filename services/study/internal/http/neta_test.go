package http

import (
	"database/sql"
	"encoding/json"
	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
	_ "github.com/jackc/pgx/v5/stdlib"
	"net/http/httptest"
	"os"
	"testing"
)

func TestNetaRejectsAnonymous(t *testing.T) {
	w := httptest.NewRecorder()
	netaReadings()(w, httptest.NewRequest("GET", "/v1/admin/readings/neta", nil))
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
}

func TestReadingsLibrary(t *testing.T) {
	h := &Handler{}
	w := httptest.NewRecorder()
	h.readings(w, httptest.NewRequest("GET", "/v1/me/readings", nil))
	if w.Code != 401 {
		t.Fatal(w.Code)
	}
}

func TestReadingsPostgres(t *testing.T) {
	dsn := os.Getenv("READINGS_TEST_DSN")
	if dsn == "" {
		t.Skip("set READINGS_TEST_DSN to run against a populated reading library")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Ping(); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec("SELECT 1 FROM neta_readings LIMIT 1"); err != nil {
		t.Fatal(err)
	}
	h := &Handler{db: db}
	for _, role := range []string{"user", "admin"} {
		r := httptest.NewRequest("GET", "/v1/me/readings", nil)
		r.Header.Set("X-User-ID", "42")
		r.Header.Set("X-User-Role", role)
		w := httptest.NewRecorder()
		h.readings(w, r)
		var rows []struct{ Text, Title, URL string }
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &rows) != nil || len(rows) == 0 {
			t.Fatalf("role=%s status=%d count=%d", role, w.Code, len(rows))
		}
		for _, row := range rows {
			if row.Title == "" || row.URL == "" || (row.Text != "") != (role == "admin") {
				t.Fatalf("incorrect reading for role %s", role)
			}
		}
		t.Log(role, len(rows))
	}
}

func TestPrivateNetaReader(t *testing.T) {
	t.Setenv("NETA_PRIVATE_READER_IDS", " 82, 9 ")
	for id, allowed := range map[int64]bool{0: false, 8: false, 82: true, 9: true, 19: false} {
		if canReadNetaOriginal(authz.Principal{UserID: id}) != allowed {
			t.Errorf("unexpected access for %d", id)
		}
	}
	t.Setenv("NETA_PRIVATE_READER_IDS", "")
	if canReadNetaOriginal(authz.Principal{UserID: 9}) {
		t.Fatal("reader should lose access")
	}
}
