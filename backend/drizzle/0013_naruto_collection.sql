CREATE TABLE naruto_collection (
  user_id TEXT NOT NULL REFERENCES collector_users (id) ON DELETE CASCADE,
  print_id TEXT NOT NULL REFERENCES naruto_prints (id),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 999),
  PRIMARY KEY (user_id, print_id)
);
