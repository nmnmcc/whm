CREATE TYPE "extension_label" AS ENUM('hot', 'new', 'sale');--> statement-breakpoint
CREATE TABLE "extension_categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tld_categories" (
	"tld" text,
	"category_id" uuid,
	CONSTRAINT "tld_categories_pkey" PRIMARY KEY("tld","category_id")
);
--> statement-breakpoint
ALTER TABLE "tlds" ADD COLUMN "label" "extension_label";--> statement-breakpoint
CREATE INDEX "tld_categories_category_id_index" ON "tld_categories" ("category_id");--> statement-breakpoint
ALTER TABLE "tld_categories" ADD CONSTRAINT "tld_categories_tld_tlds_tld_fkey" FOREIGN KEY ("tld") REFERENCES "tlds"("tld") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tld_categories" ADD CONSTRAINT "tld_categories_category_id_extension_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "extension_categories"("id") ON DELETE CASCADE;