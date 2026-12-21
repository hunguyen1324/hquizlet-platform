CREATE TABLE IF NOT EXISTS class_weekly_goals (
  class_id        BIGINT PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,
  target_xp       INT NOT NULL DEFAULT 150 CHECK (target_xp BETWEEN 10 AND 10000),
  target_sessions INT NOT NULL DEFAULT 3   CHECK (target_sessions BETWEEN 1 AND 50),
  enabled         BOOLEAN NOT NULL DEFAULT true,
  updated_by      BIGINT NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS class_member_xp_ledger (
  id          BIGSERIAL PRIMARY KEY,
  class_id    BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('study_session', 'quiz_completed', 'assignment_submitted', 'bonus')),
  source_ref  TEXT NOT NULL,
  xp_amount   INT NOT NULL CHECK (xp_amount > 0),
  earned_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (class_id, user_id, source_type, source_ref)
);
CREATE INDEX IF NOT EXISTS class_xp_ledger_week_idx
  ON class_member_xp_ledger(class_id, earned_date DESC, user_id);

-- Wave 1 can run without migration 031. Award each assignment only once.
CREATE OR REPLACE FUNCTION sync_class_assignment_xp(cid bigint, since_date date)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF to_regclass('class_assignment_submissions') IS NOT NULL THEN
    INSERT INTO class_member_xp_ledger(class_id,user_id,source_type,source_ref,xp_amount,earned_date)
    SELECT cid,s.user_id,'assignment_submitted',s.assignment_id::text,
           CASE WHEN s.submitted_at > a.due_at THEN 15 ELSE 30 END,
           (s.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
    FROM class_assignment_submissions s
    JOIN class_assignments a ON a.id=s.assignment_id AND a.class_id=s.class_id
    WHERE s.class_id=cid AND s.submitted_at >= (since_date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
      AND s.submitted_at <= now()
    ON CONFLICT DO NOTHING;
  END IF;
END $$;
