CREATE TABLE naruto_releases (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  release_month TEXT,
  source_url TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE naruto_prints (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL,
  source_code TEXT NOT NULL,
  finish TEXT NOT NULL,
  rarity TEXT NOT NULL,
  first_release_id TEXT NOT NULL REFERENCES naruto_releases (id),
  characters TEXT NOT NULL CHECK (json_valid(characters)),
  front_key TEXT,
  back_key TEXT
);
--> statement-breakpoint
CREATE INDEX naruto_prints_code ON naruto_prints (code, finish);
--> statement-breakpoint
CREATE INDEX naruto_prints_first_release ON naruto_prints (first_release_id);
--> statement-breakpoint
CREATE TABLE naruto_release_prints (
  release_id TEXT NOT NULL REFERENCES naruto_releases (id),
  print_id TEXT NOT NULL REFERENCES naruto_prints (id),
  PRIMARY KEY (release_id, print_id)
);
