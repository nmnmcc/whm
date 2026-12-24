ALTER TABLE "product_drafts" ADD COLUMN "publish_at" timestamptz;--> statement-breakpoint
ALTER TABLE "product_drafts" ADD COLUMN "publisher_id" uuid;--> statement-breakpoint
CREATE INDEX "product_drafts_publisher_id_index" ON "product_drafts" ("publisher_id");--> statement-breakpoint
CREATE INDEX "product_drafts_publish_at_index" ON "product_drafts" ("publish_at");--> statement-breakpoint
ALTER TABLE "product_drafts" ADD CONSTRAINT "product_drafts_publisher_id_admins_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "admins"("id") ON DELETE SET NULL;