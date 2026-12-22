CREATE TABLE collector_collection_events (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES collector_users(id) ON DELETE CASCADE,
  card_key TEXT NOT NULL,
  card TEXT NOT NULL,
  changed_at INTEGER NOT NULL DEFAULT (unixepoch()),
  delta INTEGER NOT NULL CHECK (delta <> 0)
);
--> statement-breakpoint
CREATE INDEX collector_collection_events_user_time ON collector_collection_events (user_id, changed_at);
--> statement-breakpoint
CREATE TRIGGER collector_quantity_added AFTER INSERT ON collector_cards
WHEN NEW.quantity > 0
BEGIN
  INSERT INTO collector_collection_events (user_id, card_key, card, delta)
  VALUES (NEW.user_id, NEW.card_key, NEW.card, NEW.quantity);
END;
--> statement-breakpoint
CREATE TRIGGER collector_quantity_changed AFTER UPDATE OF quantity ON collector_cards
WHEN NEW.quantity <> OLD.quantity
BEGIN
  INSERT INTO collector_collection_events (user_id, card_key, card, delta)
  VALUES (NEW.user_id, NEW.card_key, NEW.card, NEW.quantity - OLD.quantity);
END;
--> statement-breakpoint
CREATE TRIGGER collector_quantity_removed AFTER DELETE ON collector_cards
WHEN OLD.quantity > 0 AND EXISTS (SELECT 1 FROM collector_users WHERE id = OLD.user_id)
BEGIN
  INSERT INTO collector_collection_events (user_id, card_key, card, delta)
  VALUES (OLD.user_id, OLD.card_key, OLD.card, -OLD.quantity);
END;
