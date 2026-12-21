ALTER TABLE class_assignments ADD COLUMN IF NOT EXISTS max_score NUMERIC(6,2) NOT NULL DEFAULT 100;

CREATE TABLE IF NOT EXISTS class_assignment_submissions (
  id            BIGSERIAL PRIMARY KEY,
  assignment_id BIGINT NOT NULL REFERENCES class_assignments(id) ON DELETE CASCADE,
  class_id      BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id       BIGINT NOT NULL,
  answer_text   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'submitted'
                  CHECK (status IN ('submitted', 'late', 'graded', 'returned')),
  score         NUMERIC(6,2),
  feedback      TEXT NOT NULL DEFAULT '',
  graded_by     BIGINT,
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  graded_at     TIMESTAMPTZ,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, user_id)
);
CREATE INDEX IF NOT EXISTS class_submissions_class_idx ON class_assignment_submissions(class_id, assignment_id);

CREATE TABLE IF NOT EXISTS class_submission_files (
  id            BIGSERIAL PRIMARY KEY,
  submission_id BIGINT NOT NULL REFERENCES class_assignment_submissions(id) ON DELETE CASCADE,
  name          VARCHAR(255) NOT NULL,
  content_type  TEXT NOT NULL,
  data          BYTEA NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 20971520),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_submission_files_parent_idx ON class_submission_files(submission_id);
