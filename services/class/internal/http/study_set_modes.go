package http

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"time"
)

type deliveryConfig struct {
	DeliveryMode     string     `json:"deliveryMode"`
	TimeLimitMinutes *int       `json:"timeLimitMinutes"`
	MaxAttempts      *int       `json:"maxAttempts"`
	ShuffleQuestions bool       `json:"shuffleQuestions"`
	ShowExplanation  string     `json:"showExplanation"`
	DueAt            *time.Time `json:"dueAt"`
}

func decodeDeliveryConfig(body io.Reader) (deliveryConfig, bool) {
	c := deliveryConfig{ShowExplanation: "instant"}
	d := json.NewDecoder(body)
	d.DisallowUnknownFields()
	if d.Decode(&c) != nil || d.Decode(new(any)) != io.EOF {
		return c, false
	}
	return c, (c.DeliveryMode == "practice" || c.DeliveryMode == "exam" || c.DeliveryMode == "live") &&
		(c.ShowExplanation == "instant" || c.ShowExplanation == "after_submit" || c.ShowExplanation == "never") &&
		(c.TimeLimitMinutes == nil || *c.TimeLimitMinutes >= 1 && *c.TimeLimitMinutes <= 300) &&
		(c.MaxAttempts == nil || *c.MaxAttempts >= 1 && *c.MaxAttempts <= 50)
}

const deliveryColumns = "delivery_mode,time_limit_minutes,max_attempts,shuffle_questions,show_explanation,due_at"

func (c *deliveryConfig) targets() []any {
	return []any{&c.DeliveryMode, &c.TimeLimitMinutes, &c.MaxAttempts, &c.ShuffleQuestions, &c.ShowExplanation, &c.DueAt}
}

// Pass parts[1:] from classRouter, including the collection name.
func (h *Handler) studySetModesRouter(w http.ResponseWriter, r *http.Request, classID int64, path []string) {
	list := len(path) == 1 && path[0] == "study-set-modes"
	var id int64
	if !list {
		if len(path) != 3 || path[0] != "study-sets" || path[2] != "mode" {
			WriteError(w, 404, "not found")
			return
		}
		var err error
		id, err = strconv.ParseInt(path[1], 10, 64)
		if err != nil || id <= 0 {
			WriteError(w, 400, "invalid study set id")
			return
		}
	}
	action := "class-content:ReadStudySet"
	if !list && r.Method == http.MethodPut {
		action = "class-content:AssignStudySet"
	} else if r.Method != http.MethodGet {
		WriteError(w, 405, "method not allowed")
		return
	}
	if h.access == nil || h.db == nil {
		WriteError(w, 503, "study set modes unavailable")
		return
	}
	if !h.requireClassAction(w, r, classID, action) {
		return
	}
	ctx := r.Context()
	if list {
		rows, err := h.db.QueryContext(ctx, "SELECT study_set_id,"+deliveryColumns+" FROM class_study_sets WHERE class_id=$1", classID)
		if err != nil {
			writeServiceError(w, r, err)
			return
		}
		defer rows.Close()
		out := make(map[int64]deliveryConfig)
		for rows.Next() {
			var c deliveryConfig
			if err := rows.Scan(append([]any{&id}, c.targets()...)...); err != nil {
				writeServiceError(w, r, err)
				return
			}
			out[id] = c
		}
		if err := rows.Err(); err != nil {
			writeServiceError(w, r, err)
			return
		}
		WriteJSON(w, 200, out)
		return
	}
	var row *sql.Row
	if r.Method == http.MethodPut {
		c, valid := decodeDeliveryConfig(http.MaxBytesReader(w, r.Body, 8192))
		if !valid {
			WriteError(w, 400, "invalid delivery config")
			return
		}
		row = h.db.QueryRowContext(ctx, `UPDATE class_study_sets SET delivery_mode=$3,time_limit_minutes=$4,
 max_attempts=$5,shuffle_questions=$6,show_explanation=$7,due_at=$8
 WHERE class_id=$1 AND study_set_id=$2 RETURNING `+deliveryColumns, classID, id, c.DeliveryMode, c.TimeLimitMinutes, c.MaxAttempts, c.ShuffleQuestions, c.ShowExplanation, c.DueAt)
	} else {
		row = h.db.QueryRowContext(ctx, "SELECT "+deliveryColumns+" FROM class_study_sets WHERE class_id=$1 AND study_set_id=$2", classID, id)
	}
	var result deliveryConfig
	if err := row.Scan(result.targets()...); errors.Is(err, sql.ErrNoRows) {
		WriteError(w, 404, "study set not found")
		return
	} else if err != nil {
		writeServiceError(w, r, err)
		return
	}
	WriteJSON(w, 200, result)
}
