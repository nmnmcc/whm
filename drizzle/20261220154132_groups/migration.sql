ALTER TABLE "tld_prices" DROP CONSTRAINT "tld_prices_tld_currency_years_unique";--> statement-breakpoint
ALTER TABLE "customer_groups" ADD COLUMN "hue" text;--> statement-breakpoint
ALTER TABLE "customer_groups" ADD COLUMN "overdue_exempt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_groups" ADD COLUMN "separate_invoices" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tld_prices" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "separate_invoices" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tld_prices" ADD CONSTRAINT "tld_prices_tld_currency_years_group_id_unique" UNIQUE NULLS NOT DISTINCT("tld","currency","years","group_id");--> statement-breakpoint
CREATE INDEX "tld_prices_group_id_index" ON "tld_prices" ("group_id");--> statement-breakpoint
ALTER TABLE "tld_prices" ADD CONSTRAINT "tld_prices_group_id_customer_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "customer_groups"("id") ON DELETE CASCADE;