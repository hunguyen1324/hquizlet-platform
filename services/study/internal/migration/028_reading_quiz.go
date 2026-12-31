package migration

func init() {
	migrations = append(migrations,
		`CREATE TABLE IF NOT EXISTS reading_keys(user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, secret bytea NOT NULL)`,
		`CREATE TABLE IF NOT EXISTS reading_quizzes(
 id BIGSERIAL PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 source_id text NOT NULL REFERENCES neta_readings(source_id) ON DELETE CASCADE,
 variant text NOT NULL, tag text NOT NULL, content_hash text NOT NULL,
 questions jsonb NOT NULL, answers jsonb, created_at timestamptz NOT NULL DEFAULT now(), answered_at timestamptz,
 UNIQUE(user_id,source_id,variant,tag,content_hash))`,
		`CREATE INDEX IF NOT EXISTS reading_quiz_history ON reading_quizzes(user_id,answered_at DESC)`,
		`CREATE TABLE IF NOT EXISTS reading_ai_budget(
 day date NOT NULL, user_id bigint NOT NULL, calls int NOT NULL, PRIMARY KEY(day,user_id))`,
		`CREATE TABLE IF NOT EXISTS reading_daily(
 user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, tag text NOT NULL, last_day date,
 updated_at timestamptz NOT NULL DEFAULT now())`,
		`ALTER TABLE reading_daily ADD COLUMN IF NOT EXISTS consent_model text`)
}
