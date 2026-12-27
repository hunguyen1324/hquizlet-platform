CREATE TABLE IF NOT EXISTS class_video_transcode_jobs (
  video_id     BIGINT PRIMARY KEY REFERENCES class_videos(id) ON DELETE CASCADE,
  source_key   TEXT NOT NULL,
  output_key   TEXT NOT NULL,
  folder_id    TEXT NOT NULL,
  total_parts  INT NOT NULL CHECK (total_parts > 0),
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','done','failed')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS class_video_transcode_parts (
  video_id      BIGINT NOT NULL REFERENCES class_video_transcode_jobs(video_id) ON DELETE CASCADE,
  part_index    INT NOT NULL CHECK (part_index >= 0),
  start_sec     DOUBLE PRECISION NOT NULL CHECK (start_sec >= 0),
  duration_sec  DOUBLE PRECISION NOT NULL CHECK (duration_sec > 0),
  iv_hex        TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','claimed','done','failed')),
  claimed_by    TEXT NOT NULL DEFAULT '',
  lease_until   TIMESTAMPTZ,
  attempts      INT NOT NULL DEFAULT 0,
  segments_json JSONB,
  error_msg     TEXT NOT NULL DEFAULT '',
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, part_index)
);

CREATE INDEX IF NOT EXISTS idx_video_transcode_parts_claimable
  ON class_video_transcode_parts (status, lease_until, video_id, part_index)
  WHERE status IN ('pending', 'claimed');
