package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/client"
	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/config"
	classservice "github.com/hunguyen1324/hquizlet-platform/services/class/internal/service"
)

type moduleItem struct {
	ID       int64  `json:"id,omitempty"`
	Type     string `json:"itemType"`
	Resource int64  `json:"itemId"`
	Title    string `json:"title"`
	Note     string `json:"note"`
}
type classModule struct {
	ID          int64        `json:"id"`
	Title       string       `json:"title"`
	Description string       `json:"description"`
	Published   bool         `json:"published"`
	Items       []moduleItem `json:"items"`
}

// Use the same class and audience filters for listing, picking and attaching.
const moduleCatalog = `WITH resources(kind,rid,title) AS (
 SELECT 'study_set',study_set_id,'Học phần #' || study_set_id FROM class_study_sets WHERE class_id=$1 AND $2
 UNION ALL SELECT 'video',id,title FROM class_videos WHERE class_id=$1 AND $3 AND
 ($4 OR audience='all' OR viewer_ids @> jsonb_build_array($5::bigint))
 UNION ALL SELECT 'document',id,name FROM class_documents WHERE class_id=$1 AND $6
 UNION ALL SELECT 'assignment',id,title FROM class_assignments WHERE class_id=$1 AND
 ((status='published' AND $7) OR $8 OR (created_by=$5 AND $9))
) `

func modulePermissions(id, uid int64, actions []string) []any {
	has := func(k string) bool { return slices.Contains(actions, k) }
	return []any{id, has("class-content:ReadStudySet"), has("class-content:ViewVideo"), has("class-video:ManageAudience"), uid, has("class-document:Read"), has("class-assignment:Read"), has("class-assignment:Update") || has("class-assignment:Publish") || has("class-assignment:Delete"), has("class-assignment:Create")}
}

func (h *Handler) moduleRouter(w http.ResponseWriter, r *http.Request, id int64, parts []string) {
	w.Header().Set("Cache-Control", "private, no-store")
	if h.access == nil || h.db == nil {
		WriteError(w, 503, "modules unavailable")
		return
	}
	uid := userIDFromHeader(r)
	actions, err := h.access.Effective(r.Context(), id, uid)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	manage := slices.Contains(actions, "class-module:Manage")
	picker := r.URL.Query().Get("picker") == "1"
	read := r.Method == "GET"
	if (read && !slices.Contains(actions, "class-module:Read")) || ((!read || picker) && !manage) {
		writeServiceError(w, r, classservice.ErrForbidden)
		return
	}
	args := modulePermissions(id, uid, actions)
	if read && len(parts) == 0 {
		if err = h.listModules(w, r, args, manage, picker); err != nil {
			WriteError(w, 500, "cannot load modules")
		}
		return
	}
	op, mid, iid := moduleOperation(r.Method, parts)
	if op == "" {
		WriteError(w, 404, "unknown module route")
		return
	}
	var in moduleInput
	if r.Method != "DELETE" {
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10))
		dec.DisallowUnknownFields()
		if dec.Decode(&in) != nil || dec.Decode(new(any)) != io.EOF || !in.valid(op) {
			WriteError(w, 400, "invalid module input")
			return
		}
	}
	err = h.changeModule(r.Context(), args, op, mid, iid, in)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		WriteError(w, 404, "module or resource not found")
	case errors.Is(err, errModuleConflict):
		WriteError(w, 409, "duplicate item or stale order")
	case err != nil:
		WriteError(w, 500, "cannot update modules")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func moduleOperation(method string, p []string) (string, int64, int64) {
	if len(p) == 0 {
		if method == "POST" {
			return "create", 0, 0
		}
		return "", 0, 0
	}
	if len(p) == 1 && method == "PUT" && p[0] == "reorder" {
		return "order", 0, 0
	}
	mid, e := strconv.ParseInt(p[0], 10, 64)
	if e != nil || mid <= 0 {
		return "", 0, 0
	}
	if len(p) == 1 {
		if method == "PUT" {
			return "edit", mid, 0
		}
		if method == "DELETE" {
			return "delete", mid, 0
		}
	} else if p[1] == "items" {
		if len(p) == 2 && method == "POST" {
			return "attach", mid, 0
		}
		if len(p) == 3 {
			if method == "PUT" && p[2] == "reorder" {
				return "orderItems", mid, 0
			}
			if iid, e := strconv.ParseInt(p[2], 10, 64); method == "DELETE" && e == nil && iid > 0 {
				return "detach", mid, iid
			}
		}
	}
	return "", 0, 0
}

type moduleInput struct {
	Title, Description, ItemType, Note string
	Published                          *bool
	ItemID                             int64
	ModuleIDs, ItemIDs                 []int64
}

func (in *moduleInput) valid(op string) bool {
	in.Title = strings.TrimSpace(in.Title)
	switch op {
	case "create", "edit":
		return in.Title != "" && utf8.RuneCountInString(in.Title) <= 200 && (op == "create" || in.Published != nil)
	case "attach":
		return in.ItemID > 0 && utf8.RuneCountInString(in.Note) <= 300 && slices.Contains([]string{"study_set", "video", "document", "assignment"}, in.ItemType)
	case "order":
		return in.ModuleIDs != nil
	case "orderItems":
		return in.ItemIDs != nil
	}
	return false
}

func (h *Handler) listModules(w http.ResponseWriter, r *http.Request, args []any, manage, picker bool) error {
	ctx := r.Context()
	query := moduleCatalog + `SELECT m.id,m.title,m.description,m.published,
 COALESCE(jsonb_agg(jsonb_build_object('id',i.id,'itemType',kind,'itemId',rid,'title',resources.title,'note',i.note)
 ORDER BY i.position,i.id) FILTER(WHERE rid IS NOT NULL),'[]')
 FROM class_modules m LEFT JOIN class_module_items i ON i.module_id=m.id
 LEFT JOIN resources ON kind=i.item_type AND rid=i.item_id
 WHERE m.class_id=$1 AND (m.published OR $10) GROUP BY m.id ORDER BY m.position,m.id`
	if picker {
		query = moduleCatalog + "SELECT kind,rid,title FROM resources ORDER BY kind,title,rid"
	} else {
		args = append(args, manage)
	}
	rows, e := h.db.QueryContext(ctx, query, args...)
	if e != nil {
		return e
	}
	defer rows.Close()
	modules := []classModule{}
	choices := []moduleItem{}
	for rows.Next() {
		if picker {
			var item moduleItem
			if e = rows.Scan(&item.Type, &item.Resource, &item.Title); e != nil {
				return e
			}
			choices = append(choices, item)
			continue
		}
		var m classModule
		var raw []byte
		if e = rows.Scan(&m.ID, &m.Title, &m.Description, &m.Published, &raw); e != nil {
			return e
		}
		if e = json.Unmarshal(raw, &m.Items); e != nil {
			return e
		}
		modules = append(modules, m)
	}
	if e = rows.Err(); e != nil {
		return e
	}
	enrichModuleSets(ctx, modules, choices)
	if picker {
		WriteJSON(w, 200, choices)
	} else {
		WriteJSON(w, 200, modules)
	}
	return nil
}

// Study owns titles. Keep the fallback label if its internal endpoint is unavailable.
func enrichModuleSets(ctx context.Context, modules []classModule, choices []moduleItem) {
	refs := map[int64][]*moduleItem{}
	collect := func(items []moduleItem) {
		for i := range items {
			it := &items[i]
			if it.Type == "study_set" {
				refs[it.Resource] = append(refs[it.Resource], it)
			}
		}
	}
	collect(choices)
	for _, m := range modules {
		collect(m.Items)
	}
	if len(refs) == 0 {
		return
	}
	cfg := config.Load()
	study := client.NewStudyClient(cfg.StudyServiceURL, cfg.ClassInternalToken)
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	var wg sync.WaitGroup
	jobs := make(chan int64, len(refs))
	for id := range refs {
		jobs <- id
	}
	close(jobs)
	for range min(6, len(refs)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for id := range jobs {
				if ctx.Err() != nil {
					return
				}
				info, e := study.GetStudySet(ctx, id)
				if e == nil && info != nil && info.Title != "" {
					for _, it := range refs[id] {
						it.Title = info.Title
					}
				}
			}
		}()
	}
	wg.Wait()
}

var errModuleConflict = errors.New("module conflict")

func (h *Handler) changeModule(ctx context.Context, args []any, op string, mid, iid int64, in moduleInput) error {
	tx, e := h.db.BeginTx(ctx, nil)
	if e != nil {
		return e
	}
	defer tx.Rollback()
	cid := args[0]
	// Serialize appends and reorders within one class.
	var locked int64
	if e = tx.QueryRowContext(ctx, "SELECT id FROM classes WHERE id=$1 FOR UPDATE", cid).Scan(&locked); e != nil {
		return e
	}
	if mid != 0 {
		if e = tx.QueryRowContext(ctx, "SELECT id FROM class_modules WHERE class_id=$1 AND id=$2 FOR UPDATE", cid, mid).Scan(&locked); e != nil {
			return e
		}
	}
	switch op {
	case "create":
		_, e = tx.ExecContext(ctx, `INSERT INTO class_modules(class_id,title,description,published,created_by,position)
 SELECT $1,$2,$3,COALESCE($4,true),$5,COALESCE(MAX(position),-1)+1 FROM class_modules WHERE class_id=$1`, cid, in.Title, in.Description, in.Published, args[4])
	case "edit":
		_, e = tx.ExecContext(ctx, "UPDATE class_modules SET title=$2,description=$3,published=$4,updated_at=now() WHERE id=$1", mid, in.Title, in.Description, in.Published)
	case "delete":
		_, e = tx.ExecContext(ctx, "DELETE FROM class_modules WHERE id=$1", mid)
	case "attach":
		var result sql.Result
		result, e = tx.ExecContext(ctx, moduleCatalog+`INSERT INTO class_module_items(module_id,item_type,item_id,note,position)
 SELECT $10,kind,rid,$13,(SELECT COALESCE(MAX(position),-1)+1 FROM class_module_items WHERE module_id=$10)
 FROM resources WHERE kind=$11 AND rid=$12 ON CONFLICT DO NOTHING`, append(args, mid, in.ItemType, in.ItemID, in.Note)...)
		if e == nil {
			if n, err := result.RowsAffected(); err != nil {
				return err
			} else if n == 0 {
				return errModuleConflict
			}
		}
	case "detach":
		e = tx.QueryRowContext(ctx, "DELETE FROM class_module_items WHERE module_id=$1 AND id=$2 RETURNING id", mid, iid).Scan(&locked)
	case "order", "orderItems":
		e = reorderModules(ctx, tx, args, mid, in)
	default:
		return errModuleConflict
	}
	if e != nil {
		return e
	}
	return tx.Commit()
}

// Only reorder visible rows. Hidden resources keep their slots.
func reorderModules(ctx context.Context, tx *sql.Tx, args []any, mid int64, in moduleInput) error {
	ids := in.ModuleIDs
	query := "SELECT id,position FROM class_modules WHERE class_id=$1 ORDER BY position,id"
	update := "UPDATE class_modules SET position=$2,updated_at=now() WHERE id=$1"
	params := args[:1]
	if mid != 0 {
		ids = in.ItemIDs
		query = moduleCatalog + `SELECT i.id,i.position FROM class_module_items i JOIN resources ON kind=i.item_type AND rid=i.item_id WHERE i.module_id=$10 ORDER BY i.position,i.id`
		params = append(args, mid)
		update = "UPDATE class_module_items SET position=$2 WHERE id=$1"
	}
	rows, e := tx.QueryContext(ctx, query, params...)
	if e != nil {
		return e
	}
	defer rows.Close()
	current := map[int64]bool{}
	var slots []int
	for rows.Next() {
		var id int64
		var slot int
		if e = rows.Scan(&id, &slot); e != nil {
			return e
		}
		current[id] = true
		slots = append(slots, slot)
	}
	if e = rows.Err(); e != nil {
		return e
	}
	if len(current) != len(ids) {
		return errModuleConflict
	}
	for _, id := range ids {
		if !current[id] {
			return errModuleConflict
		}
		delete(current, id)
	}
	for pos, id := range ids {
		if _, e = tx.ExecContext(ctx, update, id, slots[pos]); e != nil {
			return e
		}
	}
	return nil
}
