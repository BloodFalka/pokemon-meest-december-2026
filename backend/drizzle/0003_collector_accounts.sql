CREATE TABLE collector_users (
  id TEXT PRIMARY KEY NOT NULL,
  nickname TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE collector_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES collector_users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX collector_sessions_expiry ON collector_sessions (expires_at);
--> statement-breakpoint
CREATE TABLE collector_auth_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX collector_auth_limits_expiry ON collector_auth_limits (expires_at);
--> statement-breakpoint
CREATE TABLE collector_cards (
  user_id TEXT NOT NULL REFERENCES collector_users(id) ON DELETE CASCADE,
  card_key TEXT NOT NULL,
  card TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity BETWEEN 0 AND 9999),
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  PRIMARY KEY (user_id, card_key)
) WITHOUT ROWID;
