CREATE TABLE price_printings (
  id INTEGER PRIMARY KEY,
  source_set TEXT NOT NULL,
  source_card TEXT NOT NULL,
  variant TEXT NOT NULL,
  UNIQUE (source_set, source_card, variant)
);
--> statement-breakpoint
CREATE TABLE price_history (
  printing_id INTEGER NOT NULL REFERENCES price_printings(id),
  market TEXT NOT NULL CHECK (market IN ('cardmarket', 'tcgplayer')),
  day INTEGER NOT NULL CHECK (day >= 0),
  amount REAL NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (printing_id, market, day)
) WITHOUT ROWID;
