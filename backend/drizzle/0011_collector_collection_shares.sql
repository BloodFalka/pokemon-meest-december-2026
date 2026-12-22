CREATE TABLE collector_collection_shares (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES collector_users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE
) WITHOUT ROWID;
