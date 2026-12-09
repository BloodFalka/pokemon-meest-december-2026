ALTER TABLE catalog_search_cards ADD COLUMN rarity TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE INDEX catalog_search_release_rarity ON catalog_search_cards (release_date, rarity);
