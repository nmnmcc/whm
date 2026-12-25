ALTER TABLE "announcements" ADD COLUMN "searchable" text;--> statement-breakpoint
UPDATE "announcements" SET "searchable" = upper("title"::text || ' ' || "body"::text);--> statement-breakpoint
ALTER TABLE "announcements" ALTER COLUMN "searchable" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "readers" "readers" DEFAULT 'everyone'::"readers" NOT NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "places" jsonb DEFAULT '["page","home","feed"]' NOT NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "product_id" uuid;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "price_change_id" uuid;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "network_issue_id" uuid;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "is_awaiting" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "views" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "announcements" ALTER COLUMN "published_at" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "announcements" ALTER COLUMN "published_at" DROP NOT NULL;--> statement-breakpoint
-- A draft had a time that did not count.
UPDATE "announcements" SET "published_at" = NULL WHERE NOT "published";--> statement-breakpoint
ALTER TABLE "announcements" DROP COLUMN "published";--> statement-breakpoint
CREATE INDEX "announcements_product_id_index" ON "announcements" ("product_id");--> statement-breakpoint
CREATE INDEX "announcements_price_change_id_index" ON "announcements" ("price_change_id");--> statement-breakpoint
CREATE INDEX "announcements_network_issue_id_index" ON "announcements" ("network_issue_id");--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_price_change_id_price_changes_id_fkey" FOREIGN KEY ("price_change_id") REFERENCES "price_changes"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_network_issue_id_network_issues_id_fkey" FOREIGN KEY ("network_issue_id") REFERENCES "network_issues"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_subject" CHECK (num_nonnulls("product_id", "price_change_id", "network_issue_id") <= 1);