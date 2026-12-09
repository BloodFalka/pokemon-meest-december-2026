CREATE TABLE distribution (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  assignments TEXT NOT NULL
);
