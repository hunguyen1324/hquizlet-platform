package http

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDeliveryConfig(t *testing.T) {
	for _, s := range []string{`{"deliveryMode":"practice"}`, `{"deliveryMode":"live","maxAttempts":1,"timeLimitMinutes":1,"showExplanation":"never"}`, `{"deliveryMode":"exam","timeLimitMinutes":300,"maxAttempts":50,"shuffleQuestions":true,"showExplanation":"after_submit","dueAt":"2026-12-01T00:00:00Z"}`} {
		c, ok := decodeDeliveryConfig(strings.NewReader(s))
		if !ok || c.ShowExplanation == "" {
			t.Error(s)
		}
	}
	for _, s := range []string{`{}`, `{"deliveryMode":"test"}`, `{"deliveryMode":"exam"}{}`, `{"deliveryMode":"exam","maxAttempts":51}`, `{"deliveryMode":"exam","maxAttempts":0}`, `{"deliveryMode":"exam","timeLimitMinutes":301}`, `{"deliveryMode":"exam","timeLimitMinutes":0}`, `{"deliveryMode":"exam","showExplanation":"always"}`, `{"deliveryMode":"exam","dueAt":"bad"}`} {
		if _, ok := decodeDeliveryConfig(strings.NewReader(s)); ok {
			t.Error(s)
		}
	}
}

func TestStudySetModesRouter(t *testing.T) {
	for _, tc := range []struct {
		method, path string
		status       int
	}{
		{"GET", "study-sets/x/mode", 400}, {"GET", "study-sets/2", 404}, {"PUT", "study-set-modes", 405}, {"DELETE", "study-sets/2/mode", 405}, {"GET", "study-set-modes", 503}, {"PUT", "study-sets/2/mode", 503},
	} {
		w := httptest.NewRecorder()
		new(Handler).studySetModesRouter(w, httptest.NewRequest(tc.method, "/", nil), 1, strings.Split(tc.path, "/"))
		if w.Code != tc.status {
			t.Errorf("%v got %d", tc, w.Code)
		}
	}
}
