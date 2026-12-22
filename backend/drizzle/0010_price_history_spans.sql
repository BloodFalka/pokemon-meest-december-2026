CREATE TABLE price_history_spans (
  printing_id INTEGER NOT NULL REFERENCES price_printings(id),
  market_id INTEGER NOT NULL CHECK (market_id IN (0, 1)),
  first_day INTEGER NOT NULL CHECK (first_day >= 0),
  last_day INTEGER NOT NULL CHECK (last_day >= first_day),
  amount REAL NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (printing_id, market_id, first_day)
) WITHOUT ROWID;
