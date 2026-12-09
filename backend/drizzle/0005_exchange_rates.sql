CREATE TABLE exchange_rates (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  day TEXT NOT NULL,
  usd REAL NOT NULL CHECK (usd > 0),
  jpy REAL NOT NULL CHECK (jpy > 0),
  eur REAL NOT NULL CHECK (eur > 0)
);
