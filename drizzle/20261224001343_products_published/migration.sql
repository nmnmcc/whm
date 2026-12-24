CREATE TYPE "product_status" AS ENUM('draft', 'listed', 'unlisted', 'retired');--> statement-breakpoint
CREATE TABLE "product_drafts" (
	"product_id" uuid,
	"part" text,
	"value" jsonb,
	"admin_id" uuid,
	"changed_at" timestamptz NOT NULL,
	CONSTRAINT "product_drafts_pkey" PRIMARY KEY("product_id","part")
);
--> statement-breakpoint
CREATE TABLE "product_versions" (
	"product_id" uuid,
	"number" integer,
	"status" "product_status" NOT NULL,
	"parts" text[] NOT NULL,
	"value" jsonb NOT NULL,
	"admin_id" uuid,
	"published_at" timestamptz NOT NULL,
	CONSTRAINT "product_versions_pkey" PRIMARY KEY("product_id","number")
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "status" "product_status" DEFAULT 'listed'::"product_status" NOT NULL;--> statement-breakpoint
-- What was out of sight stays so.
UPDATE "products" SET "status" = CASE WHEN "retired" THEN 'retired' ELSE 'unlisted' END::"product_status" WHERE "retired" OR "hidden";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "hidden";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "retired";--> statement-breakpoint
CREATE INDEX "product_drafts_admin_id_index" ON "product_drafts" ("admin_id");--> statement-breakpoint
CREATE INDEX "product_versions_admin_id_index" ON "product_versions" ("admin_id");--> statement-breakpoint
ALTER TABLE "product_drafts" ADD CONSTRAINT "product_drafts_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_drafts" ADD CONSTRAINT "product_drafts_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "product_versions" ADD CONSTRAINT "product_versions_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_versions" ADD CONSTRAINT "product_versions_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON product_drafts
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON product_versions
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
