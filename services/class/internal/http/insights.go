package http

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
)

func (h *Handler) insightsRouter(w http.ResponseWriter, r *http.Request, classID int64, parts []string) {
	if len(parts) != 1 || (parts[0] != "mistakes" && parts[0] != "review-set") {
		WriteError(w, 404, "not found")
		return
	}
	create := parts[0] == "review-set"
	if create && r.Method != "POST" || !create && r.Method != "GET" {
		WriteError(w, 405, "method not allowed")
		return
	}
	p := principalFromRequest(r)
	if p.UserID <= 0 {
		WriteError(w, 401, "unauthorized")
		return
	}
	if h.access == nil {
		WriteError(w, 503, "class access unavailable")
		return
	}
	action := "class-member:ViewProgress"
	if create {
		action = "class-content:AssignStudySet"
	}
	if !h.requireClassAction(w, r, classID, action) {
		return
	}

	var sets, users string
	err := h.db.QueryRowContext(r.Context(), `SELECT
 COALESCE((SELECT string_agg(study_set_id::text,',') FROM class_study_sets WHERE class_id=$1),''),
 COALESCE((SELECT string_agg(user_id::text,',') FROM class_members WHERE class_id=$1),'')`, classID).Scan(&sets, &users)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	if sets == "" || users == "" {
		if create {
			WriteError(w, 422, "no class mistakes")
			return
		}
		WriteJSON(w, 200, map[string][]any{"hardQuestions": {}, "hardCards": {}})
		return
	}

	var body []byte
	if create {
		var selection struct {
			Owner int64    `json:"ownerUserId"`
			Title string   `json:"title"`
			Cards []int64  `json:"flashcardIds"`
			Keys  []string `json:"quizQuestionKeys"`
			Mode  string   `json:"mode"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&selection) != nil {
			WriteError(w, 400, "invalid selection")
			return
		}
		selection.Owner = p.UserID
		body, _ = json.Marshal(selection)
	}
	base := strings.TrimRight(os.Getenv("STUDY_SERVICE_URL"), "/")
	if base == "" {
		base = "http://localhost:8082"
	}
	query := url.Values{"studySetIds": {sets}, "userIds": {users}, "limit": {"15"}}
	req, err := http.NewRequestWithContext(r.Context(), r.Method, base+"/internal/insights/"+parts[0]+"?"+query.Encode(), bytes.NewReader(body))
	if err != nil {
		WriteError(w, 500, "invalid study service configuration")
		return
	}
	req.Header.Set("Content-Type", "application/json")
	authz.SignServiceRequest(req, os.Getenv("INTERNAL_SIGNING_KEY"))
	client := http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		WriteError(w, 502, "study service unavailable")
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode == 400 || resp.StatusCode == 422 {
		WriteError(w, resp.StatusCode, "invalid or empty review selection")
		return
	}
	if resp.StatusCode/100 != 2 {
		WriteError(w, 502, "study service failed")
		return
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil || !json.Valid(data) {
		WriteError(w, 502, "invalid study response")
		return
	}
	if create {
		var result struct {
			ID int64 `json:"studySetId"`
		}
		if json.Unmarshal(data, &result) != nil || result.ID <= 0 {
			WriteError(w, 502, "invalid review set")
			return
		}
		if err = h.studySets.AddStudySet(r.Context(), p, classID, result.ID); err != nil {
			WriteJSON(w, 502, map[string]any{"message": "Đã tạo bộ ôn nhưng chưa giao được cho lớp.", "studySetId": result.ID})
			return
		}
	}
	WriteJSON(w, resp.StatusCode, json.RawMessage(data))
}
