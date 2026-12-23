CREATE TABLE naruto_favorites (
  user_id TEXT NOT NULL REFERENCES collector_users (id) ON DELETE CASCADE,
  print_id TEXT NOT NULL REFERENCES naruto_prints (id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, print_id)
);
