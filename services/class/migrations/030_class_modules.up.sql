CREATE TABLE IF NOT EXISTS class_modules (
  id          BIGSERIAL PRIMARY KEY,
  class_id    BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  title       VARCHAR(200) NOT NULL CHECK (btrim(title) <> ''),
  description TEXT NOT NULL DEFAULT '',
  position    INT NOT NULL DEFAULT 0,
  published   BOOLEAN NOT NULL DEFAULT true,
  created_by  BIGINT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_modules_class_pos_idx ON class_modules(class_id, position ASC, id ASC);

CREATE TABLE IF NOT EXISTS class_module_items (
  id          BIGSERIAL PRIMARY KEY,
  module_id   BIGINT NOT NULL REFERENCES class_modules(id) ON DELETE CASCADE,
  item_type   TEXT NOT NULL CHECK (item_type IN ('study_set', 'video', 'document', 'assignment')),
  item_id     BIGINT NOT NULL,
  position    INT NOT NULL DEFAULT 0,
  note        VARCHAR(300) NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (module_id, item_type, item_id)
);
CREATE INDEX IF NOT EXISTS class_module_items_mod_pos_idx ON class_module_items(module_id, position ASC, id ASC);
