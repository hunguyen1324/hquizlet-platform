package migration

func init() {
	migrations = append(migrations,
		// 026 – Bidirectional Flashcard <-> Quiz links, study-set metadata, and unified student_item_progress
		`ALTER TABLE study_sets ADD COLUMN IF NOT EXISTS source_set_id BIGINT REFERENCES study_sets(id) ON DELETE SET NULL`,
		`ALTER TABLE study_sets ADD COLUMN IF NOT EXISTS subject TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE study_sets ADD COLUMN IF NOT EXISTS grade_level TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE study_sets ADD COLUMN IF NOT EXISTS topic TEXT NOT NULL DEFAULT ''`,
		`CREATE INDEX IF NOT EXISTS study_sets_source_set_id_idx ON study_sets(source_set_id) WHERE source_set_id IS NOT NULL`,

		`ALTER TABLE quiz_question ADD COLUMN IF NOT EXISTS source_flashcard_id BIGINT REFERENCES flashcards(id) ON DELETE SET NULL`,
		`ALTER TABLE quiz_question ADD COLUMN IF NOT EXISTS sync_mode TEXT NOT NULL DEFAULT 'linked'`,
		`CREATE INDEX IF NOT EXISTS quiz_question_source_flashcard_idx ON quiz_question(source_flashcard_id) WHERE source_flashcard_id IS NOT NULL`,

		`ALTER TABLE flashcards ADD COLUMN IF NOT EXISTS source_question_id BIGINT REFERENCES quiz_question(id) ON DELETE SET NULL`,
		`CREATE INDEX IF NOT EXISTS flashcards_source_question_idx ON flashcards(source_question_id) WHERE source_question_id IS NOT NULL`,

		// Bidirectional N-N link table usable across all visibility scopes (private / class / public)
		`CREATE TABLE IF NOT EXISTS question_flashcard_links (
			id           BIGSERIAL   PRIMARY KEY,
			quiz_set_id  BIGINT      NOT NULL REFERENCES study_sets(id) ON DELETE CASCADE,
			question_id  BIGINT      REFERENCES quiz_question(id) ON DELETE CASCADE,
			question_key TEXT        NOT NULL DEFAULT '',
			flashcard_id BIGINT      NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
			link_type    TEXT        NOT NULL DEFAULT 'manual_vocab'
				CHECK (link_type IN ('generated_from_card','extracted_from_question','manual_vocab','auto_analyzed')),
			created_by   BIGINT      NOT NULL DEFAULT 0,
			created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
		)`,
		`CREATE UNIQUE INDEX IF NOT EXISTS question_flashcard_links_qid_card_uq
			ON question_flashcard_links(quiz_set_id, question_id, flashcard_id) WHERE question_id IS NOT NULL`,
		`CREATE INDEX IF NOT EXISTS question_flashcard_links_quiz_idx ON question_flashcard_links(quiz_set_id, question_key)`,
		`CREATE INDEX IF NOT EXISTS question_flashcard_links_card_idx ON question_flashcard_links(flashcard_id)`,

		// Unified per-student mastery progress across Flashcards, Learn, Test, Match, Quiz, Live
		`CREATE TABLE IF NOT EXISTS student_item_progress (
			user_id        BIGINT      NOT NULL,
			item_type      TEXT        NOT NULL CHECK (item_type IN ('flashcard','quiz_question')),
			item_id        BIGINT      NOT NULL,
			study_set_id   BIGINT      NOT NULL REFERENCES study_sets(id) ON DELETE CASCADE,
			mastery_level  INT         NOT NULL DEFAULT 0 CHECK (mastery_level BETWEEN 0 AND 5),
			correct_count  INT         NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
			wrong_count    INT         NOT NULL DEFAULT 0 CHECK (wrong_count >= 0),
			streak         INT         NOT NULL DEFAULT 0 CHECK (streak >= 0),
			next_review_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
			PRIMARY KEY (user_id, item_type, item_id)
		)`,
		`CREATE INDEX IF NOT EXISTS student_item_progress_user_due_idx
			ON student_item_progress(user_id, next_review_at)`,
		`CREATE INDEX IF NOT EXISTS student_item_progress_user_set_idx
			ON student_item_progress(user_id, study_set_id, mastery_level)`,
	)
}
