package http

import (
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/neta"
)

func netaReadings() http.HandlerFunc {
	var mu sync.Mutex
	var cached neta.Feed
	var expires time.Time
	load := func(r *http.Request) (neta.Feed, error) {
		mu.Lock()
		defer mu.Unlock()
		if time.Now().Before(expires) {
			return cached, nil
		}
		feed, err := neta.Fetch(r.Context())
		if err == nil {
			cached = feed
			expires = time.Now().Add(15 * time.Minute)
		}
		return feed, err
	}
	return func(w http.ResponseWriter, r *http.Request) {
		if !authz.Can(principalFromRequest(r), authz.ActionDashboardViewAdmin, authz.Resource{Type: "platform"}) {
			WriteError(w, 403, "admin access required")
			return
		}
		w.Header().Set("Cache-Control", "private, no-store")
		feed, err := load(r)
		if err != nil {
			WriteError(w, 502, "unable to read 1minute-neta RSS")
			return
		}
		WriteJSON(w, 200, feed)
	}
}

func canReadNetaOriginal(p authz.Principal) bool {
	if p.UserID <= 0 {
		return false
	}
	if authz.Can(p, authz.ActionDashboardViewAdmin, authz.Resource{Type: "platform"}) {
		return true
	}
	for _, id := range strings.Split(os.Getenv("NETA_PRIVATE_READER_IDS"), ",") {
		if strings.TrimSpace(id) == strconv.FormatInt(p.UserID, 10) {
			return true
		}
	}
	return false
}

func (h *Handler) readings(w http.ResponseWriter, r *http.Request) {
	p := principalFromRequest(r)
	if p.UserID <= 0 {
		WriteError(w, 401, "login required")
		return
	}
	includeBody := canReadNetaOriginal(p)
	w.Header().Set("Cache-Control", "private, no-store")
	rows, err := h.db.QueryContext(r.Context(), `SELECT source_id,title,source_url,published_at,CASE WHEN $1 THEN body ELSE '' END FROM neta_readings ORDER BY published_at DESC,source_id LIMIT 100`, includeBody)
	if err != nil {
		WriteError(w, 503, "reading library unavailable")
		return
	}
	defer rows.Close()
	items := []neta.Article{}
	for rows.Next() {
		var a neta.Article
		if err = rows.Scan(&a.ID, &a.Title, &a.URL, &a.PublishedAt, &a.Text); err != nil {
			WriteError(w, 500, "reading error")
			return
		}
		items = append(items, a)
	}
	if rows.Err() != nil {
		WriteError(w, 503, "reading library unavailable")
		return
	}
	WriteJSON(w, 200, items)
}
