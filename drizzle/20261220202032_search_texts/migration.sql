ALTER TABLE "product_groups" ADD COLUMN "search_texts" jsonb DEFAULT '{"title":{},"description":{}}' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "search_texts" jsonb DEFAULT '{"title":{},"description":{}}' NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "search_texts" jsonb DEFAULT '{"title":{},"description":{}}' NOT NULL;