ALTER TABLE "products" ADD COLUMN "retires_on" date;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "replacement_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_replacement_id_products_id_fkey" FOREIGN KEY ("replacement_id") REFERENCES "products"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_replacement" CHECK ("replacement_id" is null or ("replacement_id" <> "id" and "retires_on" is not null));