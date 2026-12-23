CREATE TABLE naruto_release_covers (
  release_id TEXT PRIMARY KEY NOT NULL REFERENCES naruto_releases (id) ON DELETE CASCADE,
  object_key TEXT NOT NULL,
  source_url TEXT NOT NULL
);
