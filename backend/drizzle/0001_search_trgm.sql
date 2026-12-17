-- Trigram search over ASIN + title for the history list (docs/design/01-database.md §4.1).
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_search_trgm_idx" ON "products" USING gin (("asin" || ' ' || coalesce("title", '')) gin_trgm_ops);
