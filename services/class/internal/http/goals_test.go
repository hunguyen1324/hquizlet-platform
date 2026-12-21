package http

import (
	"database/sql"
	_ "github.com/jackc/pgx/v5/stdlib"
	"os"
	"strings"
	"testing"
	"time"
)

func TestGoalsWeek(t *testing.T) {
	a, b, c := goalWeek(time.Date(2026, 12, 20, 17, 0, 0, 0, time.UTC))
	if a != "2026-12-21" || b != "2026-12-27" || c != a {
		t.Fatal(a, b, c)
	}
}

func TestGoalsInput(t *testing.T) {
	for body, want := range map[string]bool{
		`{"enabled":false,"targetXp":10,"targetSessions":1}`:    true,
		`{"enabled":true,"targetXp":10000,"targetSessions":50}`: true,
		`{"enabled":true,"targetXp":10001,"targetSessions":2}`:  false,
		`{"enabled":true,"targetXp":150,"targetSessions":0}`:    false,
		`{"targetXp":150,"targetSessions":3}`:                   false,
		`{"enabled":true,"targetXp":150,"targetSessions":3}{}`:  false,
	} {
		if _, ok := decodeTarget(strings.NewReader(body)); ok != want {
			t.Error(body)
		}
	}
}

func TestGoalsPostgres(t *testing.T) {
	dsn := os.Getenv("CLASS_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("CLASS_TEST_DATABASE_URL missing")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	tx, err := db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE SCHEMA goals_test; SET LOCAL search_path=goals_test;
 CREATE TABLE classes(id bigint primary key);
 INSERT INTO classes VALUES(1);
 CREATE TABLE class_members(class_id bigint,user_id bigint);
 INSERT INTO class_members VALUES(1,2),(1,3);
 CREATE TABLE activity_events(class_id bigint,user_id bigint,event_type text,source_event_id text,metadata jsonb,occurred_at timestamptz);
 INSERT INTO activity_events VALUES(1,2,'quiz.completed','a','{"score":3,"total":4}',now()),
 (1,2,'study.session_completed','b','{"accuracyPct":120}',now());
 CREATE TABLE class_assignments(id bigint,class_id bigint,due_at timestamptz);
 CREATE TABLE class_assignment_submissions(assignment_id bigint,class_id bigint,user_id bigint,submitted_at timestamptz);
 INSERT INTO class_assignments VALUES(1,1,null),(2,1,now()-interval '1 hour');
 INSERT INTO class_assignment_submissions VALUES(1,1,2,now()),(2,1,2,now());`)
	migration, err := os.ReadFile("../../migrations/033_class_goals_xp.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	_, _, today := goalWeek(time.Now())
	for i := 0; i < 2; i++ {
		exec(string(migration))
		exec(syncStudyXP, 1, today)
		exec("SELECT sync_class_assignment_xp($1,$2)", 1, today)
	}
	exec(`INSERT INTO class_member_xp_ledger(class_id,user_id,source_type,source_ref,xp_amount,earned_date)
 SELECT 1,2,'bonus',d::text,10,$1::date-d FROM unnest(array[1,2,4]) d`, today)
	var id, xp, sessions, streak, rank int
	if err = tx.QueryRow(weeklyMembers, 1, today, today).Scan(&id, &xp, &sessions, &streak, &rank); err != nil {
		t.Fatal(err)
	}
	if id != 2 || xp != 138 || sessions != 2 || streak != 3 || rank != 1 {
		t.Fatal(id, xp, sessions, streak, rank)
	}
}
