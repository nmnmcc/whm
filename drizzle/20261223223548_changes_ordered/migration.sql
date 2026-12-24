ALTER TABLE "orders" ADD COLUMN "upgrade_id" uuid;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "previous_product_id" uuid;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "previous_cycle" "cycle";--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "previous_quantity" integer;--> statement-breakpoint
-- What a service was before an earlier change is not known any more, so that change is one of its options.
UPDATE "upgrades" SET "previous_product_id" = "product_id", "previous_cycle" = "cycle", "previous_quantity" = "quantity";--> statement-breakpoint
ALTER TABLE "upgrades" ALTER COLUMN "previous_product_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "upgrades" ALTER COLUMN "previous_cycle" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "upgrades" ALTER COLUMN "previous_quantity" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_upgrade_id_unique" UNIQUE("upgrade_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_upgrade_id_upgrades_id_fkey" FOREIGN KEY ("upgrade_id") REFERENCES "upgrades"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "upgrades" ADD CONSTRAINT "upgrades_previous_product_id_products_id_fkey" FOREIGN KEY ("previous_product_id") REFERENCES "products"("id");