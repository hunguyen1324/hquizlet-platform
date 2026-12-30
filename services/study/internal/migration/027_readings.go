package migration

func init() {
	migrations = append(migrations,
		`CREATE TABLE IF NOT EXISTS neta_readings(
 source_id TEXT PRIMARY KEY,title TEXT NOT NULL,source_url TEXT NOT NULL,
 published_at TIMESTAMPTZ NOT NULL,body TEXT NOT NULL)`,
		`CREATE INDEX IF NOT EXISTS neta_readings_date ON neta_readings(published_at DESC,source_id)`)
}
