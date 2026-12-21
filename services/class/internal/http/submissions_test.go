package http

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSubmissionValidation(t *testing.T) {
	if !submissionFits(3, 20<<20) || submissionFits(4, 1) || submissionFits(2, (20<<20)+1) {
		t.Fatal("attachment limits")
	}
	for _, name := range []string{"../x.pdf", "x.png", "x.exe", strings.Repeat("a", 252) + ".pdf"} {
		if submissionType(name, []byte("%PDF-1.4")) != "" {
			t.Error(name)
		}
	}
	if submissionType("bài.PDF", []byte("%PDF-1.4")) != "application/pdf" {
		t.Error("pdf")
	}
	zero, negative := 0.0, -1.0
	if !(submissionGrade{Score: &zero, Status: "returned"}).valid() {
		t.Error("zero")
	}
	for _, g := range []submissionGrade{{Status: "graded"}, {Score: &negative, Status: "graded"}, {Score: &zero, Status: "late"}} {
		if g.valid() {
			t.Error(g)
		}
	}
}
func TestSubmissionRoutesRequireAccess(t *testing.T) {
	h := &Handler{}
	for _, route := range []string{"GET 1/submission/me", "PUT 1/submission/me", "GET 1/submissions", "PUT 1/submissions/2/grade", "GET gradebook"} {
		method, p, _ := strings.Cut(route, " ")
		r := httptest.NewRequest(method, "/", nil)
		r.Header.Set("X-User-ID", "12")
		w := httptest.NewRecorder()
		if p == "gradebook" {
			h.gradebookHandler(w, r, 1)
		} else {
			h.submissionRouter(w, r, 1, strings.Split(p, "/"))
		}
		if w.Code != 403 {
			t.Errorf("%s: %d", route, w.Code)
		}
	}
}
