ALTER TABLE catalog ADD COLUMN cards_indexed INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX catalog_unindexed_cards ON catalog (language, set_id) WHERE cards_indexed = 0 AND set_id <> '';
--> statement-breakpoint
CREATE TABLE catalog_search_cards (
  uid INTEGER PRIMARY KEY,
  language TEXT NOT NULL,
  set_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  original TEXT NOT NULL,
  terms TEXT NOT NULL,
  rarity_rank INTEGER NOT NULL,
  release_date TEXT NOT NULL,
  price_usd REAL,
  price_eur REAL,
  UNIQUE (language, set_id, card_id)
);
--> statement-breakpoint
CREATE INDEX catalog_search_releases ON catalog_search_cards (release_date) WHERE rarity_rank > 0;
--> statement-breakpoint
CREATE VIRTUAL TABLE catalog_search_terms USING fts5(
  terms, content='catalog_search_cards', content_rowid='uid', tokenize='trigram'
);
--> statement-breakpoint
CREATE TRIGGER catalog_search_insert AFTER INSERT ON catalog_search_cards BEGIN
  INSERT INTO catalog_search_terms (rowid, terms) VALUES (NEW.uid, NEW.terms);
END;
--> statement-breakpoint
CREATE TRIGGER catalog_search_delete AFTER DELETE ON catalog_search_cards BEGIN
  INSERT INTO catalog_search_terms (catalog_search_terms, rowid, terms) VALUES ('delete', OLD.uid, OLD.terms);
END;
--> statement-breakpoint
CREATE TRIGGER catalog_search_update AFTER UPDATE OF terms ON catalog_search_cards
WHEN OLD.terms <> NEW.terms BEGIN
  INSERT INTO catalog_search_terms (catalog_search_terms, rowid, terms) VALUES ('delete', OLD.uid, OLD.terms);
  INSERT INTO catalog_search_terms (rowid, terms) VALUES (NEW.uid, NEW.terms);
END;
