CREATE TABLE IF NOT EXISTS class_announcements (
  id           BIGSERIAL PRIMARY KEY,
  class_id     BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  author_id    BIGINT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'announcement'
                 CHECK (kind IN ('announcement', 'assignment_created', 'study_set_added', 'live_started')),
  title        VARCHAR(200) NOT NULL DEFAULT '',
  body         TEXT NOT NULL DEFAULT '',
  pinned       BOOLEAN NOT NULL DEFAULT false,
  ref_type     TEXT NOT NULL DEFAULT '',
  ref_id       BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_announcements_class_pin_idx
  ON class_announcements(class_id, pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS class_announcement_comments (
  id              BIGSERIAL PRIMARY KEY,
  announcement_id BIGINT NOT NULL REFERENCES class_announcements(id) ON DELETE CASCADE,
  author_id       BIGINT NOT NULL,
  body            TEXT NOT NULL CHECK (btrim(body) <> ''),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_announcement_comments_parent_idx
  ON class_announcement_comments(announcement_id, created_at ASC);
