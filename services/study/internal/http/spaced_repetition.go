package http

import (
	"database/sql"
	"encoding/json"
	"math"
	"net/http"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/repository"
)

const (
	sm2DefaultEase = 2.5
	sm2MinEase     = 1.3
	sm2MaxEase     = 3.0
	sm2MaxInterval = 365
)

// SM2State represents the scheduling state of a single flashcard for a learner.
type SM2State struct {
	Repetitions  int
	IntervalDays int
	EaseFactor   float64
	Lapses       int
	DueAt        time.Time
}

// ComputeSM2 calculates the next SM-2 scheduling state for a card given the
// learner's rating ("again", "hard", "good", "easy").
// Unlike naive ×2/×4 doubling, each card tracks its own ease_factor (1.3–3.0)
// and lapses count, and "hard" uses a gentle ×1.2 multiplier for graduated cards
// instead of resetting interval_days to 0.
func ComputeSM2(cur SM2State, rating string, now time.Time) SM2State {
	ef := cur.EaseFactor
	if ef <= 0 {
		ef = sm2DefaultEase
	}
	ef = math.Max(sm2MinEase, math.Min(sm2MaxEase, ef))

	next := SM2State{
		Repetitions:  cur.Repetitions,
		IntervalDays: cur.IntervalDays,
		EaseFactor:   ef,
		Lapses:       cur.Lapses,
	}

	switch rating {
	case "again":
		next.Repetitions = 0
		next.IntervalDays = 0
		next.Lapses = cur.Lapses + 1
		next.EaseFactor = math.Max(sm2MinEase, ef-0.20)
		next.DueAt = now.Add(time.Minute)

	case "hard":
		next.EaseFactor = math.Max(sm2MinEase, ef-0.15)
		if cur.IntervalDays <= 0 {
			// Learning card: short 10-minute re-check.
			next.IntervalDays = 0
			next.DueAt = now.Add(10 * time.Minute)
		} else {
			// Graduated card: gentle ×1.2 growth instead of wiping interval to 0.
			days := int(math.Round(float64(cur.IntervalDays) * 1.2))
			if days < 1 {
				days = 1
			}
			if days > sm2MaxInterval {
				days = sm2MaxInterval
			}
			next.IntervalDays = days
			next.DueAt = now.Add(time.Duration(days) * 24 * time.Hour)
		}

	case "good":
		next.Repetitions = cur.Repetitions + 1
		var days int
		switch next.Repetitions {
		case 1:
			days = 1
		case 2:
			days = 6
		default:
			base := cur.IntervalDays
			if base < 1 {
				base = 1
			}
			days = int(math.Round(float64(base) * ef))
			if days <= base {
				days = base + 1
			}
		}
		if days > sm2MaxInterval {
			days = sm2MaxInterval
		}
		next.IntervalDays = days
		next.DueAt = now.Add(time.Duration(days) * 24 * time.Hour)

	case "easy":
		next.Repetitions = cur.Repetitions + 1
		next.EaseFactor = math.Min(sm2MaxEase, ef+0.15)
		var days int
		if cur.IntervalDays <= 0 {
			days = 4
		} else {
			days = int(math.Round(float64(cur.IntervalDays) * next.EaseFactor * 1.3))
			if days < 4 {
				days = 4
			}
		}
		if days > sm2MaxInterval {
			days = sm2MaxInterval
		}
		next.IntervalDays = days
		next.DueAt = now.Add(time.Duration(days) * 24 * time.Hour)
	}

	next.EaseFactor = math.Round(next.EaseFactor*100) / 100
	return next
}

func (h *Handler) spacedRepetition(w http.ResponseWriter, r *http.Request, setID int64) {
	uid := userIDFromHeader(r)
	if err := h.progress.Authorize(r.Context(), uid, setID); err != nil {
		WriteServiceError(w, err)
		return
	}
	switch r.Method {
	case http.MethodGet:
		var fresh, learning, almost, mastered, due int
		err := h.db.QueryRowContext(r.Context(), `SELECT
   count(*) FILTER (WHERE s.flashcard_id IS NULL),
   count(*) FILTER (WHERE s.repetitions < 2),
   count(*) FILTER (WHERE s.repetitions >= 2 AND s.repetitions < 4),
   count(*) FILTER (WHERE s.repetitions >= 4),
   count(*) FILTER (WHERE s.due_at <= now())
   FROM flashcards f LEFT JOIN spaced_repetition s ON s.flashcard_id=f.id AND s.user_id=$1
   WHERE f.study_set_id=$2`, uid, setID).Scan(&fresh, &learning, &almost, &mastered, &due)
		if err != nil {
			WriteServiceError(w, err)
			return
		}

		// Also surface due and weak card IDs ordered by urgency so LearnMode can prioritize them.
		dueCardIDs := []int64{}
		weakCardIDs := []int64{}
		rows, err := h.db.QueryContext(r.Context(), `SELECT s.flashcard_id, (s.due_at <= now()) AS is_due, (s.lapses > 0 OR s.ease_factor < 2.1) AS is_weak
   FROM spaced_repetition s
   JOIN flashcards f ON f.id = s.flashcard_id
   WHERE s.user_id = $1 AND f.study_set_id = $2
     AND (s.due_at <= now() OR s.lapses > 0 OR s.ease_factor < 2.1)
   ORDER BY (s.due_at <= now()) DESC, s.due_at ASC, s.ease_factor ASC, s.lapses DESC
   LIMIT 200`, uid, setID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var cardID int64
				var isDue, isWeak bool
				if scanErr := rows.Scan(&cardID, &isDue, &isWeak); scanErr == nil {
					if isDue {
						dueCardIDs = append(dueCardIDs, cardID)
					} else if isWeak {
						weakCardIDs = append(weakCardIDs, cardID)
					}
				}
			}
		}

		WriteJSON(w, 200, map[string]any{
			"newCards":       fresh,
			"learning":       learning,
			"almostMastered": almost,
			"mastered":       mastered,
			"due":            due,
			"dueCardIds":     dueCardIDs,
			"weakCardIds":    weakCardIDs,
		})

	case http.MethodPost:
		var in struct {
			FlashcardID int64  `json:"flashcardId"`
			Rating      string `json:"rating"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in) != nil || in.FlashcardID <= 0 || (in.Rating != "again" && in.Rating != "hard" && in.Rating != "good" && in.Rating != "easy") {
			WriteError(w, 400, "Đánh giá thẻ không hợp lệ")
			return
		}

		tx, err := h.db.BeginTx(r.Context(), nil)
		if err != nil {
			WriteServiceError(w, err)
			return
		}
		defer tx.Rollback()

		// Verify card belongs to this study set.
		var exists bool
		if err = tx.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM flashcards WHERE id=$1 AND study_set_id=$2)`, in.FlashcardID, setID).Scan(&exists); err != nil {
			WriteServiceError(w, err)
			return
		}
		if !exists {
			WriteServiceError(w, repository.ErrNotFound)
			return
		}

		now := time.Now().UTC()
		var cur SM2State
		var existingDue time.Time
		err = tx.QueryRowContext(r.Context(),
			`SELECT repetitions, interval_days, ease_factor, lapses, due_at
			 FROM spaced_repetition
			 WHERE user_id=$1 AND flashcard_id=$2
			 FOR UPDATE`,
			uid, in.FlashcardID,
		).Scan(&cur.Repetitions, &cur.IntervalDays, &cur.EaseFactor, &cur.Lapses, &existingDue)

		if err == sql.ErrNoRows {
			next := ComputeSM2(SM2State{EaseFactor: sm2DefaultEase}, in.Rating, now)
			_, err = tx.ExecContext(r.Context(),
				`INSERT INTO spaced_repetition(user_id, flashcard_id, repetitions, interval_days, ease_factor, lapses, due_at, reviewed_at)
				 VALUES($1, $2, $3, $4, $5, $6, $7, $8)
				 ON CONFLICT (user_id, flashcard_id) DO NOTHING`,
				uid, in.FlashcardID, next.Repetitions, next.IntervalDays, next.EaseFactor, next.Lapses, next.DueAt, now,
			)
			if err != nil {
				WriteServiceError(w, err)
				return
			}
		} else if err != nil {
			WriteServiceError(w, err)
			return
		} else if !existingDue.After(now) {
			// Guard: repeated taps before due_at do not inflate mastery.
			next := ComputeSM2(cur, in.Rating, now)
			_, err = tx.ExecContext(r.Context(),
				`UPDATE spaced_repetition
				 SET repetitions=$3, interval_days=$4, ease_factor=$5, lapses=$6, due_at=$7, reviewed_at=$8
				 WHERE user_id=$1 AND flashcard_id=$2`,
				uid, in.FlashcardID, next.Repetitions, next.IntervalDays, next.EaseFactor, next.Lapses, next.DueAt, now,
			)
			if err != nil {
				WriteServiceError(w, err)
				return
			}
		}

		if err = tx.Commit(); err != nil {
			WriteServiceError(w, err)
			return
		}

		h.syncFlashcardProgressAsync(uid, setID, []struct {
			FlashcardID int64
			Correct     bool
		}{{FlashcardID: in.FlashcardID, Correct: in.Rating == "good" || in.Rating == "easy"}})
		w.WriteHeader(http.StatusNoContent)

	case http.MethodDelete:
		_, err := h.db.ExecContext(r.Context(), `DELETE FROM spaced_repetition s USING flashcards f WHERE s.flashcard_id=f.id AND s.user_id=$1 AND f.study_set_id=$2`, uid, setID)
		if err != nil {
			WriteServiceError(w, err)
			return
		}
		_, _ = h.db.ExecContext(r.Context(), `DELETE FROM student_item_progress WHERE user_id=$1 AND study_set_id=$2 AND item_type='flashcard'`, uid, setID)
		w.WriteHeader(http.StatusNoContent)

	default:
		w.Header().Set("Allow", "GET, POST, DELETE")
		w.WriteHeader(405)
	}
}
