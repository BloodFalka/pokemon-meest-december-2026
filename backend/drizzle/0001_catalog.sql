CREATE TABLE catalog (
  language TEXT NOT NULL,
  set_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (language, set_id)
);
