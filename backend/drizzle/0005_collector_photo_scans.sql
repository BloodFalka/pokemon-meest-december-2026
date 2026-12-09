CREATE TABLE collector_scan_batches (
  user_id TEXT NOT NULL REFERENCES collector_users(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  attempt TEXT NOT NULL,
  PRIMARY KEY (user_id, batch_id)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE collector_scan_cache (
  user_id TEXT NOT NULL REFERENCES collector_users(id) ON DELETE CASCADE,
  cache_key TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, cache_key)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX collector_scan_cache_expiry ON collector_scan_cache (expires_at);
