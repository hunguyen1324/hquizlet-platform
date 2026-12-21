package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

type streamComment struct {
	ID         int64     `json:"id"`
	AuthorID   int64     `json:"authorId"`
	AuthorName string    `json:"authorName"`
	Body       string    `json:"body"`
	CreatedAt  time.Time `json:"createdAt"`
}
type streamPost struct {
	streamComment
	Title        string          `json:"title"`
	Kind         string          `json:"kind"`
	Pinned       bool            `json:"pinned"`
	RefType      string          `json:"refType"`
	RefID        *int64          `json:"refId"`
	CommentCount int             `json:"commentCount"`
	Comments     []streamComment `json:"comments"`
}

func (h *Handler) recordSystemAnnouncement(ctx context.Context, classID, authorID int64, kind, title, refType string, refID int64) error {
	_, err := h.db.ExecContext(ctx, `INSERT INTO class_announcements(class_id,author_id,kind,title,ref_type,ref_id) VALUES($1,$2,$3,left($4,200),$5,$6)`, classID, authorID, kind, title, refType, refID)
	return err
}

// parts is the full slice from classRouter.
func (h *Handler) streamRouter(w http.ResponseWriter, r *http.Request, classID int64, parts []string) {
	uid := userIDFromHeader(r)
	if uid <= 0 {
		WriteError(w, 401, "unauthorized")
		return
	}
	if h.access == nil {
		WriteError(w, 403, "forbidden")
		return
	}
	actions, err := h.access.Effective(r.Context(), classID, uid)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	h.handleStream(w, r, classID, uid, parts[2:], actions)
}

func (h *Handler) handleStream(w http.ResponseWriter, r *http.Request, cid, uid int64, path, actions []string) {
	ctx := r.Context()
	var pid, mid int64
	if len(path) > 0 {
		pid, _ = strconv.ParseInt(path[0], 10, 64)
	}
	if len(path) == 3 {
		mid, _ = strconv.ParseInt(path[2], 10, 64)
	}
	if len(path) > 3 || len(path) > 0 && pid <= 0 || len(path) > 1 && path[1] != "comments" || len(path) == 3 && mid <= 0 {
		WriteError(w, 404, "not found")
		return
	}
	can := func(a string) bool { return slices.Contains(actions, "class-stream:"+a) }
	mod := can("Moderate")
	deny := func() { WriteError(w, 403, "forbidden") }
	var result sql.Result
	var err error
	switch r.Method {
	case "GET":
		if len(path) != 0 && len(path) != 2 {
			WriteError(w, 405, "method not allowed")
			return
		}
		if !can("Read") {
			deny()
			return
		}
		err = h.readStream(w, r, cid, pid)
		if err == nil {
			return
		}
	case "POST", "PATCH":
		patch := r.Method == "PATCH"
		if patch && len(path) != 1 || !patch && len(path) != 0 && len(path) != 2 {
			WriteError(w, 405, "method not allowed")
			return
		}
		if patch && !mod && !can("Read") || !patch && pid == 0 && !can("Post") || !patch && pid != 0 && !can("Comment") {
			deny()
			return
		}
		var in struct {
			Title, Body *string
			Pinned      *bool
		}
		bad := func() { WriteError(w, 400, "invalid stream content") }
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536))
		if dec.Decode(&in) != nil {
			bad()
			return
		}
		if in.Title != nil {
			*in.Title = strings.TrimSpace(*in.Title)
			if len([]rune(*in.Title)) > 200 {
				bad()
				return
			}
		}
		if in.Body != nil {
			*in.Body = strings.TrimSpace(*in.Body)
			if *in.Body == "" {
				bad()
				return
			}
		}
		if !mod && in.Pinned != nil && (patch || *in.Pinned) {
			deny()
			return
		}
		switch {
		case patch:
			if in.Title == nil && in.Body == nil && in.Pinned == nil {
				bad()
				return
			}
			result, err = h.db.ExecContext(ctx, `UPDATE class_announcements SET title=coalesce($3,title),body=coalesce($4,body),pinned=coalesce($5,pinned),updated_at=now()
WHERE class_id=$1 AND id=$2 AND (author_id=$6 OR $7)`, cid, pid, in.Title, in.Body, in.Pinned, uid, mod)
		case in.Body == nil:
			bad()
			return
		case pid == 0:
			result, err = h.db.ExecContext(ctx, `INSERT INTO class_announcements(class_id,author_id,title,body,pinned) VALUES($1,$2,coalesce($3,''),$4,coalesce($5,false))`, cid, uid, in.Title, in.Body, in.Pinned)
		default:
			result, err = h.db.ExecContext(ctx, `INSERT INTO class_announcement_comments(announcement_id,author_id,body) SELECT id,$3,$4 FROM class_announcements WHERE class_id=$1 AND id=$2`, cid, pid, uid, in.Body)
		}
	case "DELETE":
		if pid == 0 || len(path) == 2 {
			WriteError(w, 405, "method not allowed")
			return
		}
		if !mod && !can("Read") {
			deny()
			return
		}
		if mid == 0 {
			result, err = h.db.ExecContext(ctx, `DELETE FROM class_announcements WHERE class_id=$1 AND id=$2 AND (author_id=$3 OR $4)`, cid, pid, uid, mod)
		} else {
			result, err = h.db.ExecContext(ctx, `DELETE FROM class_announcement_comments c USING class_announcements p WHERE p.class_id=$1 AND p.id=$2 AND c.announcement_id=p.id AND c.id=$3 AND (c.author_id=$4 OR $5)`, cid, pid, mid, uid, mod)
		}
	default:
		WriteError(w, 405, "method not allowed")
		return
	}
	if err != nil {
		WriteError(w, 500, "stream unavailable")
		return
	}
	if n, e := result.RowsAffected(); e != nil || n == 0 {
		WriteError(w, 404, "not found")
		return
	}
	w.WriteHeader(204)
}

func (h *Handler) readStream(w http.ResponseWriter, r *http.Request, cid, pid int64) error {
	q := r.URL.Query()
	limit := 20
	if q.Get("limit") != "" {
		limit, _ = strconv.Atoi(q.Get("limit"))
	}
	cursor := int64(0)
	if s := q.Get("cursor"); s != "" {
		cursor, _ = strconv.ParseInt(s, 10, 64)
		if cursor <= 0 {
			WriteError(w, 400, "invalid cursor")
			return nil
		}
	}
	if limit < 1 || limit > 100 {
		WriteError(w, 400, "invalid limit")
		return nil
	}
	ctx := r.Context()
	// A post ID anchors the full ordering tuple, including the pinned group.
	rows, err := h.db.QueryContext(ctx, `
WITH page AS (
 SELECT * FROM class_announcements
 WHERE class_id=$1 AND ($2::bigint=0 OR id=$2)
 AND ($3::bigint=0 OR (pinned,created_at,id)<(SELECT pinned,created_at,id FROM class_announcements WHERE class_id=$1 AND id=$3))
 ORDER BY pinned DESC,created_at DESC,id DESC LIMIT $4
)
SELECT p.id,p.author_id,p.title,p.body,p.kind,p.pinned,p.created_at,p.ref_type,p.ref_id,
 (SELECT count(*) FROM class_announcement_comments WHERE announcement_id=p.id),
 array_to_json(ARRAY(SELECT json_build_object('id',id,'authorId',author_id,'body',body,'createdAt',created_at)
 FROM class_announcement_comments WHERE announcement_id=p.id ORDER BY created_at DESC,id DESC
 LIMIT CASE WHEN $2=0 THEN 3 END))
FROM page p ORDER BY p.pinned DESC,p.created_at DESC,p.id DESC`, cid, pid, cursor, limit+1)
	if err != nil {
		return err
	}
	defer rows.Close()
	posts := []streamPost{}
	authors := map[int64][]*streamComment{}
	next := ""
	for rows.Next() {
		if len(posts) == limit {
			next = strconv.FormatInt(posts[limit-1].ID, 10)
			break
		}
		p := streamPost{}
		var raw []byte
		if err = rows.Scan(&p.ID, &p.AuthorID, &p.Title, &p.Body, &p.Kind, &p.Pinned, &p.CreatedAt, &p.RefType, &p.RefID, &p.CommentCount, &raw); err != nil {
			return err
		}
		if err = json.Unmarshal(raw, &p.Comments); err != nil {
			return err
		}
		slices.Reverse(p.Comments)
		posts = append(posts, p)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	rows.Close()
	add := func(c *streamComment) { authors[c.AuthorID] = append(authors[c.AuthorID], c) }
	for i := range posts {
		p := &posts[i]
		add(&p.streamComment)
		for j := range p.Comments {
			add(&p.Comments[j])
		}
	}
	if h.users != nil && len(authors) > 0 {
		ids := make([]int64, 0, len(authors))
		for id := range authors {
			ids = append(ids, id)
		}
		if users, e := h.users.Lookup(ctx, ids); e == nil {
			for id, list := range authors {
				for _, c := range list {
					c.AuthorName = users[id].Name
				}
			}
		}
	}
	if pid != 0 {
		if len(posts) == 0 {
			WriteError(w, 404, "not found")
		} else {
			WriteJSON(w, 200, posts[0].Comments)
		}
	} else {
		WriteJSON(w, 200, map[string]any{"posts": posts, "nextCursor": next})
	}
	return nil
}
