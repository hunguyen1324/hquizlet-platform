package readingquiz

import (
	"context"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

//go:embed lessons.json
var rawLessons []byte
var lessons map[string][4]string

func init() {
	if err := json.Unmarshal(rawLessons, &lessons); err != nil {
		panic(err)
	}
}
func Lesson(id string) *[4]string {
	l, ok := lessons[strings.TrimPrefix(id, "https://1minute-neta.com/?p=")]
	if !ok {
		return nil
	}
	return &l
}
func PrivateReader(id int64) bool {
	if id <= 0 {
		return false
	}
	for _, v := range strings.Split(os.Getenv("NETA_PRIVATE_READER_IDS"), ",") {
		if strings.TrimSpace(v) == strconv.FormatInt(id, 10) {
			return true
		}
	}
	return false
}

type Profile struct {
	Enabled     bool     `json:"enabled"`
	Tags        []Tag    `json:"tags"`
	Daily       bool     `json:"daily"`
	DailyTag    string   `json:"dailyTag"`
	CanSchedule bool     `json:"canSchedule"`
	Ready       []string `json:"ready"`
}
type Tag struct {
	Name   string `json:"name"`
	Count  int    `json:"count"`
	Missed int    `json:"missed"`
}
type Service struct {
	DB     *sql.DB
	Client *http.Client
}

// Only the author's own visible reading sets qualify. The ordinal in the
// stored q-ID-sub-INDEX key is zero based. Do not include the answer key.
const examplesSQL = `
WITH samples AS (
 SELECT q.id,q.study_set_id,left(q.paragraph_text,1100) passage,
 trim(t.tag) tag, left(sub.item->>'questionText',240) stem,sub.item->>'questionType' kind,
 'q-'||q.id||'-sub-'||(sub.pos-1) ref
 FROM study_sets s JOIN quiz_question q ON q.study_set_id=s.id
 CROSS JOIN LATERAL unnest(CASE WHEN cardinality(q.tags)>0 THEN q.tags ELSE ARRAY['']::text[] END) t(tag)
 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(q.sub_questions)='array' AND q.sub_questions<>'[]'::jsonb
 THEN q.sub_questions ELSE jsonb_build_array(jsonb_build_object('questionText',q.question_text,'questionType',q.question_type)) END)
 WITH ORDINALITY sub(item,pos)
 WHERE s.user_id=$1 AND NOT s.moderation_hidden AND q.question_type='paragraph'
 AND length(trim(q.paragraph_text))>0 AND length(trim(sub.item->>'questionText'))>0
 AND length(trim(t.tag))<=80
), misses AS (
 SELECT study_set_id,question_key,count(*) FILTER(WHERE NOT correct) wrong
 FROM quiz_question_attempts WHERE user_id=$1 AND answered_at>now()-interval '90 days' GROUP BY 1,2
), ranked AS (
 SELECT samples.*,coalesce(m.wrong,0) missed FROM samples LEFT JOIN misses m
 ON m.study_set_id=samples.study_set_id AND m.question_key=samples.ref
) `

func (s Service) Profile(ctx context.Context, uid int64) (Profile, error) {
	p := Profile{CanSchedule: PrivateReader(uid), Tags: []Tag{}, Ready: []string{}}
	if err := s.DB.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM reading_keys WHERE user_id=$1)", uid).Scan(&p.Enabled); err != nil {
		return p, err
	}
	rows, err := s.DB.QueryContext(ctx, examplesSQL+` SELECT tag,count(*),sum(missed) FROM ranked WHERE tag<>'' GROUP BY tag ORDER BY sum(missed) DESC,count(*) DESC,tag LIMIT 100`, uid)
	if err != nil {
		return p, err
	}
	defer rows.Close()
	for rows.Next() {
		var t Tag
		if err = rows.Scan(&t.Name, &t.Count, &t.Missed); err != nil {
			return p, err
		}
		p.Tags = append(p.Tags, t)
	}
	if err = rows.Err(); err != nil {
		return p, err
	}
	err = s.DB.QueryRowContext(ctx, "SELECT tag FROM reading_daily WHERE user_id=$1 AND consent_model=$2", uid, model).Scan(&p.DailyTag)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return p, err
	}
	p.Daily = err == nil
	ready, err := s.DB.QueryContext(ctx, `SELECT DISTINCT source_id FROM reading_quizzes WHERE user_id=$1 AND variant='rss' AND answered_at IS NULL AND tag=$2 LIMIT 100`, uid, p.DailyTag)
	if err != nil {
		return p, err
	}
	defer ready.Close()
	for ready.Next() {
		var id string
		if err = ready.Scan(&id); err != nil {
			return p, err
		}
		p.Ready = append(p.Ready, id)
	}
	return p, ready.Err()
}
func (s Service) examples(ctx context.Context, uid int64, tag string) ([]Example, error) {
	rows, err := s.DB.QueryContext(ctx, examplesSQL+` SELECT tag,passage,stem,COALESCE(kind,''),missed FROM ranked WHERE $2='' OR tag=$2 ORDER BY missed DESC,id DESC,ref,tag LIMIT 3`, uid, tag)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Example{}
	for rows.Next() {
		var e Example
		if err = rows.Scan(&e.Tag, &e.Passage, &e.Stem, &e.Kind, &e.Missed); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	if tag != "" && len(out) == 0 {
		return nil, ErrInvalid
	}
	return out, nil
}
func (s Service) reserve(ctx context.Context, uid int64) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, b := range []struct {
		id    int64
		limit int
	}{{0, 30}, {uid, 3}} {
		r, err := tx.ExecContext(ctx, `INSERT INTO reading_ai_budget(day,user_id,calls) VALUES((now() AT TIME ZONE 'Asia/Bangkok')::date,$1,1)
 ON CONFLICT(day,user_id) DO UPDATE SET calls=reading_ai_budget.calls+1 WHERE reading_ai_budget.calls<$2`, b.id, b.limit)
		if err != nil {
			return err
		}
		if n, _ := r.RowsAffected(); n != 1 {
			return ErrLimit
		}
	}
	return tx.Commit()
}
func hide(q Quiz) Quiz {
	if q.Answers == nil {
		for i := range q.Questions {
			q.Questions[i].Answer = nil
			q.Questions[i].Why = ""
			q.Questions[i].Evidence = ""
		}
	}
	return q
}
func (s Service) Create(ctx context.Context, uid int64, source, variant, tag string, allowRSS bool) (Quiz, error) {
	q := Quiz{Tag: tag}
	if variant != "practice" && variant != "rss" || variant == "rss" && !allowRSS {
		return q, ErrInvalid
	}
	var target string
	err := s.DB.QueryRowContext(ctx, "SELECT body FROM neta_readings WHERE source_id=$1", source).Scan(&target)
	if errors.Is(err, sql.ErrNoRows) {
		return q, ErrInvalid
	}
	if err != nil {
		return q, err
	}
	if variant == "practice" {
		l := Lesson(source)
		if l == nil {
			return q, ErrInvalid
		}
		target = l[2]
	}
	if len(target) > 16000 || strings.TrimSpace(target) == "" {
		return q, ErrInvalid
	}
	hash := fmt.Sprintf("%x", sha256.Sum256([]byte(target)))
	var body, answers []byte
	err = s.DB.QueryRowContext(ctx, `SELECT id,questions,answers FROM reading_quizzes WHERE user_id=$1 AND source_id=$2 AND variant=$3 AND tag=$4 AND content_hash=$5`, uid, source, variant, tag, hash).Scan(&q.ID, &body, &answers)
	if err == nil {
		if err = json.Unmarshal(body, &q.Questions); err != nil {
			return q, err
		}
		if answers != nil {
			err = json.Unmarshal(answers, &q.Answers)
		}
		return hide(q), err
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return q, err
	}
	ex, err := s.examples(ctx, uid, tag)
	if err != nil {
		return q, err
	}
	key, err := s.key(ctx, uid)
	if err != nil {
		return q, err
	}
	rows, err := s.DB.QueryContext(ctx, `SELECT left(j.item->>'stem',240) FROM reading_quizzes r CROSS JOIN LATERAL jsonb_array_elements(questions) WITH ORDINALITY j(item,idx)
 WHERE user_id=$1 AND ($2='' OR tag=$2) AND answered_at IS NOT NULL AND (answers->>((idx-1)::int)) IS DISTINCT FROM j.item->>'answer'
 ORDER BY answered_at DESC LIMIT 3`, uid, tag)
	if err != nil {
		return q, err
	}
	defer rows.Close()
	var focus []string
	for rows.Next() {
		var stem string
		if err = rows.Scan(&stem); err != nil {
			return q, err
		}
		focus = append(focus, stem)
	}
	if err = rows.Err(); err != nil {
		return q, err
	}
	if err = s.reserve(ctx, uid); err != nil {
		return q, err
	}
	q.Questions, err = generate(ctx, s.Client, key, target, tag, ex, focus)
	if err != nil {
		return q, err
	}
	body, _ = json.Marshal(q.Questions)
	err = s.DB.QueryRowContext(ctx, `INSERT INTO reading_quizzes(user_id,source_id,variant,tag,content_hash,questions) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT DO NOTHING RETURNING id`, uid, source, variant, tag, hash, body).Scan(&q.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return q, ErrProvider
	}
	return hide(q), err
}
func (s Service) Grade(ctx context.Context, uid, id int64, answers []int, allowRSS bool) (Quiz, error) {
	var q Quiz
	if len(answers) != 3 {
		return q, ErrInvalid
	}
	for _, v := range answers {
		if v < 0 || v > 3 {
			return q, ErrInvalid
		}
	}
	a, _ := json.Marshal(answers)
	var body, stored []byte
	err := s.DB.QueryRowContext(ctx, `UPDATE reading_quizzes SET answers=coalesce(answers,$3::jsonb),answered_at=coalesce(answered_at,now())
 WHERE id=$1 AND user_id=$2 AND (variant='practice' OR $4) RETURNING id,tag,questions,answers`, id, uid, a, allowRSS).Scan(&q.ID, &q.Tag, &body, &stored)
	if errors.Is(err, sql.ErrNoRows) {
		return q, ErrInvalid
	}
	if err != nil {
		return q, err
	}
	if err = json.Unmarshal(body, &q.Questions); err != nil {
		return q, err
	}
	err = json.Unmarshal(stored, &q.Answers)
	return q, err
}
func (s Service) Schedule(ctx context.Context, uid int64, tag string, on bool) error {
	if !on {
		_, err := s.DB.ExecContext(ctx, "DELETE FROM reading_daily WHERE user_id=$1", uid)
		return err
	}
	if _, err := s.key(ctx, uid); err != nil {
		return err
	}
	if !PrivateReader(uid) {
		return ErrInvalid
	}
	if _, err := s.examples(ctx, uid, tag); err != nil {
		return err
	}
	_, err := s.DB.ExecContext(ctx, `INSERT INTO reading_daily(user_id,tag,consent_model) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET tag=$2,consent_model=$3,updated_at=now()`, uid, tag, model)
	return err
}
func (s Service) Daily(ctx context.Context, now time.Time) error {
	if _, err := vault(); err != nil {
		return nil
	}
	local := now.In(time.FixedZone("ICT", 7*3600))
	if local.Hour() < 7 {
		return nil
	}
	day := local.Format("2006-01-02")
	for range 30 {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		var uid int64
		var tag, source string
		err := s.DB.QueryRowContext(ctx, `UPDATE reading_daily SET last_day=$1 WHERE user_id=(
 SELECT user_id FROM reading_daily WHERE EXISTS(SELECT 1 FROM reading_keys k WHERE k.user_id=reading_daily.user_id) AND consent_model=$2 AND (last_day IS NULL OR last_day<$1) ORDER BY last_day NULLS FIRST,updated_at LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING user_id,tag`, day, model).Scan(&uid, &tag)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if !PrivateReader(uid) {
			continue
		}
		err = s.DB.QueryRowContext(ctx, `SELECT source_id FROM neta_readings n WHERE NOT EXISTS(SELECT 1 FROM reading_quizzes r WHERE r.source_id=n.source_id AND r.user_id=$1 AND r.variant='rss' AND r.tag=$2) ORDER BY published_at DESC LIMIT 1`, uid, tag).Scan(&source)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		if _, err = s.Create(ctx, uid, source, "rss", tag, true); err != nil {
			if errors.Is(err, ErrKey) || errors.Is(err, ErrLimit) || errors.Is(err, ErrUnavailable) {
				continue
			}
			return err
		}
	}
	return nil
}
