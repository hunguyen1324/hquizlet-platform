package http

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
)

const gradeAction = "class-assignment:Grade"

// parts starts immediately after /assignments/.
func (h *Handler) submissionRouter(w http.ResponseWriter, r *http.Request, c int64, parts []string) {
	w.Header().Set("Cache-Control", "private, no-store")
	if len(parts) < 2 {
		http.NotFound(w, r)
		return
	}
	a, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || a <= 0 {
		WriteError(w, 400, "Bài tập không hợp lệ")
		return
	}
	uid := userIDFromHeader(r)
	if uid <= 0 {
		WriteError(w, 401, "Unauthorized")
		return
	}
	get := r.Method == "GET"
	put := r.Method == "PUT"
	switch {
	case len(parts) == 3 && parts[1] == "submission" && parts[2] == "me" && (get || put):
		if !h.hasClassAction(r, c, "class-assignment:Submit") && !(get && h.hasClassAction(r, c, "class-assignment:Read")) {
			WriteError(w, 403, "Không có quyền nộp bài")
			return
		}
		if put && !h.saveSubmission(w, r, c, a, uid) {
			return
		}
		h.readSubmissions(w, r, c, a, uid)
	case len(parts) == 2 && parts[1] == "submissions" && get:
		if !h.hasClassAction(r, c, gradeAction) {
			WriteError(w, 403, "Không có quyền chấm bài")
			return
		}
		h.readSubmissions(w, r, c, a, 0)
	case len(parts) == 4 && parts[1] == "submissions" && parts[3] == "grade" && put:
		if !h.hasClassAction(r, c, gradeAction) {
			WriteError(w, 403, "Không có quyền chấm bài")
			return
		}
		target, e := strconv.ParseInt(parts[2], 10, 64)
		var g submissionGrade
		if e != nil || target <= 0 || json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10)).Decode(&g) != nil || !g.valid() {
			WriteError(w, 422, "Điểm hoặc trạng thái không hợp lệ")
			return
		}
		var max float64
		err = h.db.QueryRowContext(r.Context(), `SELECT max_score FROM class_assignments WHERE class_id=$1 AND id=$2`, c, a).Scan(&max)
		if submissionError(w, r, err) {
			return
		}
		if *g.Score > max {
			WriteError(w, 422, "Điểm vượt mức tối đa")
			return
		}
		var id int64
		err = h.db.QueryRowContext(r.Context(), `UPDATE class_assignment_submissions s SET score=$4,feedback=$5,status=$6,graded_by=$7,graded_at=now(),updated_at=now()
 WHERE s.class_id=$1 AND assignment_id=$2 AND user_id=$3 AND $4 <= (SELECT max_score FROM class_assignments WHERE id=$2 AND class_id=$1) RETURNING id`, c, a, target, *g.Score, g.Feedback, g.Status, uid).Scan(&id)
		if !submissionError(w, r, err) {
			w.WriteHeader(204)
		}
	case len(parts) == 3 && parts[1] == "submission-files" && get:
		f, e := strconv.ParseInt(parts[2], 10, 64)
		if e != nil || f <= 0 {
			WriteError(w, 400, "Tệp không hợp lệ")
			return
		}
		var name, ct string
		var data []byte
		err = h.db.QueryRowContext(r.Context(), `SELECT f.name,f.content_type,f.data FROM class_submission_files f JOIN class_assignment_submissions s ON s.id=f.submission_id WHERE s.class_id=$1 AND s.assignment_id=$2 AND f.id=$3 AND (s.user_id=$4 OR $5)`, c, a, f, uid, h.hasClassAction(r, c, gradeAction)).Scan(&name, &ct, &data)
		if submissionError(w, r, err) {
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
		w.Write(data)
	default:
		http.NotFound(w, r)
	}
}

type submissionGrade struct {
	Score    *float64
	Feedback string
	Status   string
}

func (g submissionGrade) valid() bool {
	return g.Score != nil && *g.Score >= 0 && (g.Status == "graded" || g.Status == "returned")
}

func submissionError(w http.ResponseWriter, r *http.Request, err error) bool {
	if errors.Is(err, sql.ErrNoRows) {
		WriteError(w, 404, "Không tìm thấy bài tập hoặc bài nộp")
	} else if err != nil {
		writeServiceError(w, r, err)
	}
	return err != nil
}

func submissionType(name string, data []byte) string {
	if len([]rune(name)) > 255 || strings.ContainsAny(name, "/\\\r\n\x00") {
		return ""
	}
	switch strings.ToLower(path.Ext(name)) {
	case ".pdf", ".doc", ".docx":
		if validDocumentData(name, data) {
			return documentContentType(name)
		}
	case ".jpg", ".jpeg", ".png", ".gif", ".webp":
		ct := http.DetectContentType(data)
		ext := strings.TrimPrefix(strings.ToLower(path.Ext(name)), ".")
		if ext == "jpg" {
			ext = "jpeg"
		}
		if ct == "image/"+ext {
			return ct
		}
	}
	return ""
}

func submissionFits(count int, total int64) bool { return count <= 3 && total <= 20<<20 }

func (h *Handler) saveSubmission(w http.ResponseWriter, r *http.Request, c, a, uid int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 21<<20)
	if err := r.ParseMultipartForm(21 << 20); err != nil {
		WriteError(w, 400, "Dữ liệu không hợp lệ hoặc quá lớn")
		return false
	}
	defer r.MultipartForm.RemoveAll()
	answer := strings.TrimSpace(r.FormValue("answerText"))
	var remove []int64
	raw := r.FormValue("deleteFileIds")
	if raw != "" && (json.Unmarshal([]byte(raw), &remove) != nil || len(remove) > 3) {
		WriteError(w, 422, "Danh sách xóa không hợp lệ")
		return false
	}
	files := append(r.MultipartForm.File["files[]"], r.MultipartForm.File["files"]...)
	ctx := r.Context()
	tx, err := h.db.BeginTx(ctx, nil)
	if submissionError(w, r, err) {
		return false
	}
	defer tx.Rollback()
	var id int64
	err = tx.QueryRowContext(ctx, `INSERT INTO class_assignment_submissions(class_id,assignment_id,user_id,answer_text,status)
 SELECT class_id,id,$3,$4,CASE WHEN now()>due_at THEN 'late' ELSE 'submitted' END FROM class_assignments WHERE class_id=$1 AND id=$2 AND status='published'
 ON CONFLICT(assignment_id,user_id) DO UPDATE SET answer_text=excluded.answer_text,status=excluded.status,submitted_at=now(),updated_at=now(),score=NULL,feedback='',graded_at=NULL,graded_by=NULL RETURNING id`, c, a, uid, answer).Scan(&id)
	if submissionError(w, r, err) {
		return false
	}
	for _, fid := range remove {
		var deleted int64
		err = tx.QueryRowContext(ctx, `DELETE FROM class_submission_files WHERE submission_id=$1 AND id=$2 RETURNING id`, id, fid).Scan(&deleted)
		if submissionError(w, r, err) {
			return false
		}
	}
	var count int
	var total int64
	err = tx.QueryRowContext(ctx, `SELECT count(*),coalesce(sum(octet_length(data)),0) FROM class_submission_files WHERE submission_id=$1`, id).Scan(&count, &total)
	if submissionError(w, r, err) {
		return false
	}
	if count+len(files) == 0 && answer == "" {
		WriteError(w, 422, "Nhập câu trả lời hoặc đính kèm tệp")
		return false
	}
	for _, file := range files {
		total += file.Size
		if file.Size > 10<<20 || !submissionFits(count+len(files), total) {
			WriteError(w, 413, "Tối đa 3 tệp, 10 MiB mỗi tệp và tổng 20 MiB")
			return false
		}
		stream, e := file.Open()
		if submissionError(w, r, e) {
			return false
		}
		data, e := io.ReadAll(stream)
		stream.Close()
		if submissionError(w, r, e) {
			return false
		}
		ct := submissionType(file.Filename, data)
		if ct == "" {
			WriteError(w, 422, "Chỉ nhận PDF, Word hoặc ảnh hợp lệ")
			return false
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO class_submission_files(submission_id,name,content_type,data) VALUES($1,$2,$3,$4)`, id, file.Filename, ct, data)
		if submissionError(w, r, err) {
			return false
		}
	}
	return !submissionError(w, r, tx.Commit())
}

func (h *Handler) submissionRows(r *http.Request, query string, args ...any) ([]map[string]any, error) {
	rows, err := h.db.QueryContext(r.Context(), query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	ids := []int64{}
	for rows.Next() {
		var id int64
		var raw []byte
		if err = rows.Scan(&id, &raw); err != nil {
			return nil, err
		}
		var item map[string]any
		if err = json.Unmarshal(raw, &item); err != nil {
			return nil, err
		}
		item["userId"] = id
		ids = append(ids, id)
		out = append(out, item)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	names := map[int64]string{}
	if h.users != nil && len(ids) > 0 {
		if users, e := h.users.Lookup(r.Context(), ids); e == nil {
			for _, id := range ids {
				names[id] = users[id].Name
			}
		}
	}
	for i, id := range ids {
		name := names[id]
		if name == "" {
			name = "Học viên #" + strconv.FormatInt(id, 10)
		}
		out[i]["name"] = name
		out[i]["studentName"] = name
	}
	return out, nil
}

func (h *Handler) readSubmissions(w http.ResponseWriter, r *http.Request, c, a, uid int64) {
	var max float64
	err := h.db.QueryRowContext(r.Context(), `SELECT max_score FROM class_assignments WHERE class_id=$1 AND id=$2 AND ($3 OR status='published')`, c, a, uid == 0).Scan(&max)
	if submissionError(w, r, err) {
		return
	}
	items, err := h.submissionRows(r, `WITH roster AS (
 SELECT user_id FROM class_members WHERE class_id=$1 AND role='student' AND $3::bigint=0
 UNION ALL SELECT $3::bigint WHERE $3<>0)
 SELECT m.user_id,jsonb_build_object('status',coalesce(s.status,'missing'),'score',s.score,'submittedAt',s.submitted_at,
 'feedback',coalesce(s.feedback,''),'answerText',coalesce(s.answer_text,''),'maxScore',$4::numeric,
 'files',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'sizeBytes',octet_length(f.data),'contentType',f.content_type) ORDER BY f.id)
 FROM class_submission_files f WHERE f.submission_id=s.id),'[]'::jsonb))
 FROM roster m LEFT JOIN class_assignment_submissions s ON s.class_id=$1 AND s.assignment_id=$2 AND s.user_id=m.user_id ORDER BY m.user_id`, c, a, uid, max)
	if submissionError(w, r, err) {
		return
	}
	if uid == 0 {
		WriteJSON(w, 200, items)
	} else if len(items) == 0 || items[0]["status"] == "missing" {
		WriteJSON(w, 200, nil)
	} else {
		WriteJSON(w, 200, items[0])
	}
}

func (h *Handler) gradebookHandler(w http.ResponseWriter, r *http.Request, c int64) {
	w.Header().Set("Cache-Control", "private, no-store")
	if r.Method != "GET" {
		WriteError(w, 405, "Method not allowed")
		return
	}
	if !h.hasClassAction(r, c, gradeAction) {
		WriteError(w, 403, "Không có quyền xem bảng điểm")
		return
	}
	var assignments json.RawMessage
	err := h.db.QueryRowContext(r.Context(), `SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'maxScore',max_score,'dueAt',due_at) ORDER BY id),'[]'::jsonb)
 FROM class_assignments WHERE class_id=$1 AND status='published'`, c).Scan(&assignments)
	if submissionError(w, r, err) {
		return
	}
	rows, err := h.submissionRows(r, `SELECT m.user_id,jsonb_build_object(
 'submittedCount',count(s.id),'avgPct',round(avg(100*s.score/nullif(a.max_score,0)),2),
 'grades',coalesce(jsonb_object_agg(a.id,jsonb_build_object('score',s.score,'status',coalesce(s.status,'missing'))) FILTER (WHERE a.id IS NOT NULL),'{}'::jsonb))
 FROM class_members m LEFT JOIN class_assignments a ON a.class_id=m.class_id AND a.status='published'
 LEFT JOIN class_assignment_submissions s ON s.assignment_id=a.id AND s.class_id=m.class_id AND s.user_id=m.user_id
 WHERE m.class_id=$1 AND m.role='student' GROUP BY m.user_id ORDER BY m.user_id`, c)
	if !submissionError(w, r, err) {
		WriteJSON(w, 200, map[string]any{"assignments": assignments, "rows": rows})
	}
}
