ALTER TABLE class_study_sets
  ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'practice'
    CHECK (delivery_mode IN ('practice', 'exam', 'live')),
  ADD COLUMN IF NOT EXISTS time_limit_minutes INT
    CHECK (time_limit_minutes IS NULL OR (time_limit_minutes BETWEEN 1 AND 300)),
  ADD COLUMN IF NOT EXISTS max_attempts INT
    CHECK (max_attempts IS NULL OR (max_attempts BETWEEN 1 AND 50)),
  ADD COLUMN IF NOT EXISTS shuffle_questions BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_explanation TEXT NOT NULL DEFAULT 'instant'
    CHECK (show_explanation IN ('instant', 'after_submit', 'never'));
