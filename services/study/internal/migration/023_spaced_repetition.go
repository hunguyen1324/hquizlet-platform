package migration

func init() {
	migrations = append(migrations,
		`CREATE TABLE IF NOT EXISTS spaced_repetition (
 user_id BIGINT NOT NULL,
 flashcard_id BIGINT NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
 repetitions INT NOT NULL DEFAULT 0,
 interval_days INT NOT NULL DEFAULT 0,
 due_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id, flashcard_id))`,
		// SM-2 Spaced Repetition ease factor & lapses tracking (must run after table creation)
		`ALTER TABLE spaced_repetition ADD COLUMN IF NOT EXISTS ease_factor REAL NOT NULL DEFAULT 2.5`,
		`ALTER TABLE spaced_repetition ADD COLUMN IF NOT EXISTS lapses INT NOT NULL DEFAULT 0`,
		`CREATE INDEX IF NOT EXISTS spaced_repetition_user_due_idx ON spaced_repetition(user_id, due_at)`,
	)
}
