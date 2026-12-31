package http

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/readingquiz"
	"log"
	"net/http"
	"time"
)

func (h *Handler) readingQuiz(w http.ResponseWriter, r *http.Request) {
	p := principalFromRequest(r)
	if p.UserID <= 0 {
		WriteError(w, 401, "authentication required")
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	service := readingquiz.Service{DB: h.db, Client: http.DefaultClient}
	var result any
	var err error
	if r.Method == "GET" {
		result, err = service.Profile(r.Context(), p.UserID)
	} else {
		var input struct {
			Key     string
			Action  string
			Source  string
			Variant string
			Tag     string
			Consent bool
			Daily   bool
			ID      int64
			Answers []int
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&input) != nil || len(input.Tag) > 320 {
			WriteError(w, 400, "Dữ liệu không hợp lệ.")
			return
		}
		switch input.Action {
		case "saveKey":
			err = service.SetKey(r.Context(), p.UserID, input.Key)
			result = map[string]bool{"enabled": true}
		case "deleteKey":
			err = service.RemoveKey(r.Context(), p.UserID)
			result = map[string]bool{"enabled": false}
		case "create":
			if !input.Consent {
				err = readingquiz.ErrInvalid
				break
			}
			result, err = service.Create(r.Context(), p.UserID, input.Source, input.Variant, input.Tag, canReadNetaOriginal(p))
		case "submit":
			result, err = service.Grade(r.Context(), p.UserID, input.ID, input.Answers, canReadNetaOriginal(p))
		case "schedule":
			if input.Daily && !input.Consent {
				err = readingquiz.ErrInvalid
				break
			}
			err = service.Schedule(r.Context(), p.UserID, input.Tag, input.Daily)
			result = map[string]bool{"daily": input.Daily}
		default:
			err = readingquiz.ErrInvalid
		}
	}
	switch {
	case err == nil:
		WriteJSON(w, 200, result)
	case errors.Is(err, readingquiz.ErrKey), errors.Is(err, readingquiz.ErrInvalid):
		WriteError(w, 400, err.Error())
	case errors.Is(err, readingquiz.ErrLimit):
		WriteError(w, 429, err.Error())
	case errors.Is(err, readingquiz.ErrVault), errors.Is(err, readingquiz.ErrUnavailable):
		WriteError(w, 503, err.Error())
	case errors.Is(err, readingquiz.ErrProvider):
		WriteError(w, 502, err.Error())
	default:
		log.Printf("[reading-quiz] request failed: %T", err)
		WriteError(w, 500, "Không thể tải bài luyện đọc.")
	}
}
func (h *Handler) RunDailyReadings(ctx context.Context) {
	service := readingquiz.Service{DB: h.db, Client: http.DefaultClient}
	ticker := time.NewTicker(15 * time.Minute)
	defer ticker.Stop()
	for {
		if err := service.Daily(ctx, time.Now()); err != nil {
			log.Printf("[reading-quiz] daily: %T", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
