package migration

func init() {
	migrations = append(migrations,
		`CREATE TABLE IF NOT EXISTS user_kanji_notes(
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kanji text NOT NULL,
 note text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, kanji))`)
}
