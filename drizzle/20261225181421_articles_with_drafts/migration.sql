CREATE TABLE "article_drafts" (
	"article_id" uuid,
	"language" text,
	"text" jsonb NOT NULL,
	"admin_id" uuid,
	"changed_at" timestamptz NOT NULL,
	CONSTRAINT "article_drafts_pkey" PRIMARY KEY("article_id","language")
);
--> statement-breakpoint
CREATE TABLE "article_texts" (
	"article_id" uuid,
	"language" text,
	"source" jsonb,
	"admin_id" uuid,
	"changed_at" timestamptz NOT NULL,
	CONSTRAINT "article_texts_pkey" PRIMARY KEY("article_id","language")
);
--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "published_at" timestamptz;--> statement-breakpoint
-- Until now, readers saw every article that was not for staff alone.
UPDATE "articles" SET "published_at" = "updated_at";--> statement-breakpoint
CREATE INDEX "article_drafts_admin_id_index" ON "article_drafts" ("admin_id");--> statement-breakpoint
CREATE UNIQUE INDEX "article_texts_article_id_index" ON "article_texts" ("article_id") WHERE "source" is null;--> statement-breakpoint
CREATE INDEX "article_texts_admin_id_index" ON "article_texts" ("admin_id");--> statement-breakpoint
ALTER TABLE "article_drafts" ADD CONSTRAINT "article_drafts_article_id_articles_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "article_drafts" ADD CONSTRAINT "article_drafts_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "article_texts" ADD CONSTRAINT "article_texts_article_id_articles_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "article_texts" ADD CONSTRAINT "article_texts_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "articles" DROP CONSTRAINT "articles_category_id_categories_id_fkey", ADD CONSTRAINT "articles_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id");--> statement-breakpoint
ALTER TABLE "categories" DROP CONSTRAINT "categories_parent_id_categories_id_fkey", ADD CONSTRAINT "categories_parent_id_categories_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id");--> statement-breakpoint
ALTER TABLE "downloads" DROP CONSTRAINT "downloads_category_id_categories_id_fkey", ADD CONSTRAINT "downloads_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id");--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "article_drafts" FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "article_texts" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
