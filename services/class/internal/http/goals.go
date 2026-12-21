package http

import (
	"encoding/json"
	"io"
	"math"
	"net/http"
	"time"
)

type weeklyTarget struct {
	Enabled  bool `json:"enabled"`
	XP       int  `json:"targetXp"`
	Sessions int  `json:"targetSessions"`
}

type goalProgress struct {
	XP        int  `json:"xp"`
	Sessions  int  `json:"sessions"`
	Streak    int  `json:"streakDays"`
	Completed bool `json:"completedGoal"`
}

type goalLeader struct {
	UserID int64  `json:"userId"`
	Name   string `json:"name"`
	goalProgress
}

func goalWeek(now time.Time) (string, string, string) {
	day := now.In(time.FixedZone("ICT", 7*3600))
	monday := day.AddDate(0, 0, -(int(day.Weekday())+6)%7)
	return monday.Format(time.DateOnly), monday.AddDate(0, 0, 6).Format(time.DateOnly), day.Format(time.DateOnly)
}

func decodeTarget(body io.Reader) (weeklyTarget, bool) {
	var input struct {
		Enabled  *bool `json:"enabled"`
		XP       int   `json:"targetXp"`
		Sessions int   `json:"targetSessions"`
	}
	d := json.NewDecoder(body)
	d.DisallowUnknownFields()
	if d.Decode(&input) != nil || d.Decode(new(any)) != io.EOF || input.Enabled == nil || input.XP < 10 || input.XP > 10000 || input.Sessions < 1 || input.Sessions > 50 {
		return weeklyTarget{}, false
	}
	return weeklyTarget{*input.Enabled, input.XP, input.Sessions}, true
}

// The completion consumer persists the study outbox payload in activity_events.
const syncStudyXP = `
INSERT INTO class_member_xp_ledger(class_id,user_id,source_type,source_ref,xp_amount,earned_date)
SELECT class_id,user_id,
 CASE event_type WHEN 'quiz.completed' THEN 'quiz_completed' ELSE 'study_session' END,
 source_event_id,
 20+round(0.3*greatest(0,least(100,coalesce(
   (metadata->>'accuracyPct')::numeric,
   100*(metadata->>'score')::numeric/nullif((metadata->>'total')::numeric,0),0))))::int,
 (occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
FROM activity_events
WHERE class_id=$1 AND source_event_id <> ''
 AND event_type IN ('study.session_completed','quiz.completed')
 AND occurred_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND occurred_at <= now()
ON CONFLICT DO NOTHING`

// Subtracting the descending day index from the latest date identifies the
// uninterrupted prefix. Multiple awards on the same day count just once.
const weeklyMembers = `
WITH days AS (
 SELECT user_id,earned_date,sum(xp_amount) xp,
 count(*) FILTER (WHERE source_type IN ('study_session','quiz_completed')) sessions
 FROM class_member_xp_ledger WHERE class_id=$1 AND earned_date <= $3::date
 GROUP BY user_id,earned_date
), numbered AS (
 SELECT *,max(earned_date) OVER (PARTITION BY user_id) latest,
 row_number() OVER (PARTITION BY user_id ORDER BY earned_date DESC) n FROM days
), totals AS (
 SELECT m.user_id,coalesce(sum(xp) FILTER (WHERE earned_date >= $2::date),0) points,
 coalesce(sum(sessions) FILTER (WHERE earned_date >= $2::date),0) sessions,
 count(*) FILTER (WHERE latest >= $3::date-1 AND latest-earned_date=n-1) streak
 FROM class_members m LEFT JOIN numbered USING(user_id)
 WHERE m.class_id=$1 GROUP BY m.user_id
)
SELECT *,rank() OVER (ORDER BY points DESC) FROM totals ORDER BY points DESC,user_id`

func (h *Handler) goalsRouter(w http.ResponseWriter, r *http.Request, classID int64, parts []string) {
	w.Header().Set("Cache-Control", "private, no-store")
	if len(parts) != 1 || (parts[0] != "weekly" && parts[0] != "sync") {
		WriteError(w, 404, "not found")
		return
	}
	syncXP := parts[0] == "sync"
	if (syncXP && r.Method != "POST") || (!syncXP && r.Method != "GET" && r.Method != "PUT") {
		WriteError(w, 405, "method not allowed")
		return
	}
	action := "class-goal:Read"
	if r.Method == "PUT" {
		action = "class-goal:Manage"
	}
	ctx := r.Context()
	uid := userIDFromHeader(r)
	if h.access == nil || h.db == nil {
		WriteError(w, 503, "goals unavailable")
		return
	}
	if err := h.access.Require(ctx, classID, uid, action); err != nil {
		writeServiceError(w, r, err)
		return
	}
	start, end, today := goalWeek(time.Now())
	fail := func() { WriteError(w, 500, "weekly goals unavailable") }
	if syncXP {
		tx, err := h.db.BeginTx(ctx, nil)
		if err != nil {
			fail()
			return
		}
		defer tx.Rollback()
		if _, err = tx.ExecContext(ctx, syncStudyXP, classID, start); err != nil {
			fail()
			return
		}
		if _, err = tx.ExecContext(ctx, "SELECT sync_class_assignment_xp($1,$2)", classID, start); err != nil {
			fail()
			return
		}
		if tx.Commit() != nil {
			fail()
			return
		}
		WriteJSON(w, 200, map[string]bool{"synced": true})
		return
	}
	if r.Method == "PUT" {
		t, ok := decodeTarget(http.MaxBytesReader(w, r.Body, 4096))
		if !ok {
			WriteError(w, 400, "invalid weekly target")
			return
		}
		_, err := h.db.ExecContext(ctx, `INSERT INTO class_weekly_goals(class_id,target_xp,target_sessions,enabled,updated_by)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(class_id) DO UPDATE SET target_xp=$2,target_sessions=$3,enabled=$4,updated_by=$5,updated_at=now()`, classID, t.XP, t.Sessions, t.Enabled, uid)
		if err != nil {
			fail()
			return
		}
		WriteJSON(w, 200, t)
		return
	}
	var target weeklyTarget
	var visible bool
	err := h.db.QueryRowContext(ctx, `SELECT coalesce(g.enabled,true),coalesce(g.target_xp,150),coalesce(g.target_sessions,3),coalesce(c.show_leaderboard,false)
 FROM classes c LEFT JOIN class_weekly_goals g ON g.class_id=c.id WHERE c.id=$1`, classID).Scan(&target.Enabled, &target.XP, &target.Sessions, &visible)
	if err != nil {
		fail()
		return
	}
	visible = visible || h.hasClassAction(r, classID, "class-member:ViewProgress")
	rows, err := h.db.QueryContext(ctx, weeklyMembers, classID, start, today)
	if err != nil {
		fail()
		return
	}
	defer rows.Close()
	var mine struct {
		goalProgress
		Rank int `json:"rank"`
	}
	leaders := []goalLeader{}
	ids := []int64{}
	total, completed, pct := 0, 0, 0
	for rows.Next() {
		var entry goalLeader
		var rank int
		if rows.Scan(&entry.UserID, &entry.XP, &entry.Sessions, &entry.Streak, &rank) != nil {
			fail()
			return
		}
		total++
		entry.Completed = target.Enabled && (entry.XP >= target.XP || entry.Sessions >= target.Sessions)
		if entry.Completed {
			completed++
		}
		if entry.UserID == uid {
			mine.goalProgress = entry.goalProgress
			mine.Rank = rank
		}
		if visible && len(leaders) < 10 {
			leaders = append(leaders, entry)
			ids = append(ids, entry.UserID)
		}
	}
	if rows.Err() != nil {
		fail()
		return
	}
	if total > 0 {
		pct = int(math.Round(100 * float64(completed) / float64(total)))
	}
	if len(ids) > 0 && h.users != nil {
		if users, e := h.users.Lookup(ctx, ids); e == nil {
			for i, id := range ids {
				leaders[i].Name = users[id].Name
			}
		}
	}
	WriteJSON(w, 200, map[string]any{
		"goal":       map[string]any{"enabled": target.Enabled, "targetXp": target.XP, "targetSessions": target.Sessions, "weekStart": start, "weekEnd": end},
		"myProgress": mine, "leaderboard": leaders,
		"classSummary": map[string]int{"completedMembers": completed, "totalMembers": total, "completionPct": pct},
	})
}
