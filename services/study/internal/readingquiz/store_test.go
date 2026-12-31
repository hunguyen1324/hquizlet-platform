package readingquiz

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	_ "github.com/jackc/pgx/v5/stdlib"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

type fakeAPI func(*http.Request) (*http.Response, error)

func (f fakeAPI) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func fakeResponse(evidence string) *http.Response {
	idx := 0
	quiz := Quiz{}
	for _, stem := range []string{"問題一", "問題二", "問題三"} {
		quiz.Questions = append(quiz.Questions, Question{Stem: stem, Choices: []string{"甲", "乙", "丙", "丁"}, Answer: &idx, Evidence: evidence, Why: "Giải thích"})
	}
	content, _ := json.Marshal(quiz)
	data, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": string(content)}}}})
	return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(data)))}
}
func configure(t *testing.T) {
	t.Setenv("READING_KEY_SECRET", strings.Repeat("A", 43)+"=")
	t.Setenv("NETA_PRIVATE_READER_IDS", "1")
}
func TestValidation(t *testing.T) {
	configure(t)
	c := &http.Client{Transport: fakeAPI(func(*http.Request) (*http.Response, error) { return fakeResponse("架空の文章"), nil })}
	if _, err := generate(context.Background(), c, "mock", "雪の朝", "", nil, nil); !errors.Is(err, ErrProvider) {
		t.Fatal("unsupported evidence accepted")
	}
	if len(lessons) != 10 {
		t.Fatal(len(lessons))
	}
	for id, l := range lessons {
		if strings.Count(l[2], "\n") != strings.Count(l[3], "\n") {
			t.Fatal(id)
		}
	}
}
func TestReadingQuizPostgres(t *testing.T) {
	dsn := os.Getenv("READINGS_TEST_DSN")
	if dsn == "" {
		t.Skip("set READINGS_TEST_DSN to run isolated postgres test")
	}
	configure(t)
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	// Use a single session with only temporary tables in the search path.
	_, err = db.Exec(`SET search_path TO pg_temp;
 CREATE TEMP TABLE reading_keys(user_id bigint primary key,secret bytea); CREATE TEMP TABLE study_sets(id bigint,user_id bigint,moderation_hidden boolean);
 CREATE TEMP TABLE quiz_question(id bigint,study_set_id bigint,tags text[],sub_questions jsonb,paragraph_text text,question_type text,question_text text);
 CREATE TEMP TABLE quiz_question_attempts(study_set_id bigint,user_id bigint,question_key text,correct boolean,answered_at timestamptz);
 CREATE TEMP TABLE neta_readings(source_id text PRIMARY KEY,body text,published_at timestamptz);
 CREATE TEMP TABLE reading_quizzes(id bigserial,user_id bigint,source_id text,variant text,tag text,content_hash text,questions jsonb,answers jsonb,answered_at timestamptz,unique(user_id,source_id,variant,tag,content_hash));
 CREATE TEMP TABLE reading_ai_budget(day date,user_id bigint,calls int,primary key(day,user_id));
 CREATE TEMP TABLE reading_daily(consent_model text,user_id bigint primary key,tag text,last_day date,updated_at timestamptz default now());
 INSERT INTO study_sets VALUES(5,1,false),(6,2,false),(7,1,true);
 INSERT INTO quiz_question VALUES
 (8,5,'{part3}','[{"questionText":"弱点","correctAnswer":"SECRET"}]','例文','paragraph',''),
 (9,5,'{part3}','[{"questionText":"練習"}]','最近','paragraph',''),
 (10,6,'{part3}',NULL,'SECRET','paragraph','他人'),
 (11,7,'{part3}',NULL,'SECRET','paragraph','非公開');
 INSERT INTO quiz_question_attempts VALUES(5,1,'q-8-sub-0',false,now()),(5,2,'q-9-sub-0',false,now());
 INSERT INTO neta_readings VALUES('one','雪の朝です。',now()),('two','雪の朝だ。',now()-interval '1 day');`)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	calls := 0
	s := Service{DB: db, Client: &http.Client{Transport: fakeAPI(func(r *http.Request) (*http.Response, error) {
		calls++
		b, _ := io.ReadAll(r.Body)
		str := string(b)
		if strings.Contains(str, "SECRET") || !strings.Contains(str, "弱点") || strings.Index(str, "弱点") > strings.Index(str, "練習") {
			t.Fatal("wrong examples")
		}
		if calls == 2 && !strings.Contains(str, "問題二") {
			t.Fatal("missing feedback")
		}
		return fakeResponse("雪の朝"), nil
	})}}
	key := "nvapi-" + strings.Repeat("x", 32)
	if err := s.SetKey(ctx, 1, "Bearer "+key); err != nil {
		t.Fatal(err)
	}
	if k, e := s.key(ctx, 1); e != nil || k != key {
		t.Fatal("key mismatch")
	}
	if _, e := s.key(ctx, 2); !errors.Is(e, ErrUnavailable) {
		t.Fatal("key leaked")
	}
	p, err := s.Profile(ctx, 1)
	if err != nil || len(p.Tags) != 1 || p.Tags[0].Missed != 1 || p.Tags[0].Count != 2 {
		t.Fatal(p, err)
	}
	if _, err = s.Create(ctx, 2, "one", "rss", "part3", false); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	q, err := s.Create(ctx, 1, "one", "rss", "part3", true)
	if err != nil || q.Questions[0].Answer != nil || q.Questions[0].Why != "" {
		t.Fatal(q, err)
	}
	if _, err = s.Grade(ctx, 2, q.ID, []int{0, 0, 0}, true); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	q, err = s.Grade(ctx, 1, q.ID, []int{0, 1, 0}, true)
	if err != nil || len(q.Answers) != 3 || q.Questions[1].Answer == nil {
		t.Fatal(q, err)
	}
	if _, err = s.Create(ctx, 1, "one", "rss", "part3", true); err != nil || calls != 1 {
		t.Fatal(err, calls)
	}
	if err = s.Schedule(ctx, 1, "part3", true); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err = s.Daily(ctx, time.Date(2026, 12, 31, 3, 0, 0, 0, time.UTC)); err != nil {
			t.Fatal(err)
		}
	}
	p, err = s.Profile(ctx, 1)
	if err != nil || calls != 2 || len(p.Ready) != 1 || p.Ready[0] != "two" {
		t.Fatal(p, err, calls)
	}
	if err = s.reserve(ctx, 1); err != nil {
		t.Fatal(err)
	}
	if err = s.reserve(ctx, 1); !errors.Is(err, ErrLimit) {
		t.Fatal(err)
	}
}

func TestNVIDIARequest(t *testing.T) {
	configure(t)
	client := &http.Client{Transport: fakeAPI(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "https://integrate.api.nvidia.com/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer mock" {
			t.Fatal("NVIDIA endpoint or authorization")
		}
		var body struct {
			Model    string
			Format   map[string]string `json:"response_format"`
			Template map[string]bool   `json:"chat_template_kwargs"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		thinking, present := body.Template["enable_thinking"]
		if body.Model != "qwen/qwen4-35b-a3b" || body.Format["type"] != "json_object" || !present || thinking {
			t.Fatal(body)
		}
		return fakeResponse("雪の朝"), nil
	})}
	q, err := generate(context.Background(), client, "mock", "雪の朝です。", "", nil, nil)
	if err != nil || len(q) != 3 {
		t.Fatal(err)
	}
	if _, err := generate(context.Background(), client, "", "雪", "", nil, nil); !errors.Is(err, ErrUnavailable) {
		t.Fatal("missing key must disable generation")
	}
}
