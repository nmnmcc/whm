CREATE TYPE "quantities" AS ENUM('one', 'several', 'scaling');--> statement-breakpoint
ALTER TYPE "service_status" ADD VALUE 'completed' BEFORE 'suspended';--> statement-breakpoint
CREATE TABLE "product_addons" (
	"product_id" uuid,
	"addon_id" uuid,
	CONSTRAINT "product_addons_pkey" PRIMARY KEY("product_id","addon_id"),
	CONSTRAINT "product_addons_other" CHECK ("product_id" <> "addon_id")
);
--> statement-breakpoint
CREATE TABLE "order_labels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL CONSTRAINT "order_labels_name_taken" UNIQUE,
	"hue" text,
	"status" "order_status" NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "order_labels_status" UNIQUE("id","status")
);
--> statement-breakpoint
ALTER TABLE "addon_products" DROP CONSTRAINT "addon_products_addon_id_addons_id_fkey";--> statement-breakpoint
ALTER TABLE "prices" DROP CONSTRAINT "prices_addon_id_addons_id_fkey";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service_addon_id_service_addons_id_fkey";--> statement-breakpoint
ALTER TABLE "service_addons" DROP CONSTRAINT "service_addons_addon_id_addons_id_fkey";--> statement-breakpoint
ALTER TABLE "download_addons" DROP CONSTRAINT "download_addons_addon_id_addons_id_fkey";--> statement-breakpoint
DROP TABLE "addon_products";--> statement-breakpoint
DROP TABLE "addons";--> statement-breakpoint
DROP TABLE "service_addons";--> statement-breakpoint
DROP TABLE "download_addons";--> statement-breakpoint
ALTER TABLE "prices" DROP CONSTRAINT "prices_addon_id_currency_cycle_unique";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_addon";--> statement-breakpoint
DROP INDEX "invoice_items_service_addon_id_period_start_index";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "feature" jsonb;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "suspends_parent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "quantities" "quantities" DEFAULT 'one'::"quantities" NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "periods" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "renew_ahead" jsonb;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "term_days" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "farewell_template_id" uuid;--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "gateway" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "label_id" uuid;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "custom" jsonb;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "completes_on" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "ends_on" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "spare_until" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "subscription" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "gateway" text;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
-- The checks that name kinds of lines are made again for the kinds that there are now.
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_moves";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain_extra";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_upgrade";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_billable";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_funds";--> statement-breakpoint
ALTER TABLE "invoice_items" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "invoice_item_kind";--> statement-breakpoint
CREATE TYPE "invoice_item_kind" AS ENUM('service', 'setup', 'promo', 'domain_register', 'domain_transfer', 'domain_renew', 'domain_late', 'domain_extra', 'upgrade', 'late_fee', 'funds', 'manual');--> statement-breakpoint
ALTER TABLE "invoice_items" ALTER COLUMN "kind" SET DATA TYPE "invoice_item_kind" USING "kind"::"invoice_item_kind";--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_service" CHECK ("service_id" is null or "kind" in ('service', 'setup', 'promo'));--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_moves" CHECK (not "moves" or "kind" = 'service');--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_domain" CHECK ("domain_id" is null or "kind"::text in ('domain_register', 'domain_transfer', 'domain_renew', 'domain_late'));--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_domain_extra" CHECK ("domain_extra_id" is null or "kind"::text = 'domain_extra');--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_upgrade" CHECK ("upgrade_id" is null or "kind" = 'upgrade');--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_billable" CHECK ("billable_id" is null or "kind" = 'manual');--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_funds" CHECK ("kind" <> 'funds' or (not "taxable" and "amount" > 0));--> statement-breakpoint
ALTER TABLE "prices" DROP COLUMN "addon_id";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP COLUMN "service_addon_id";--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "group_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "slug" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ALTER COLUMN "product_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_owner" UNIQUE("id","customer_id");--> statement-breakpoint
CREATE INDEX "product_addons_addon_id_index" ON "product_addons" ("addon_id");--> statement-breakpoint
CREATE INDEX "orders_label_id_index" ON "orders" ("label_id");--> statement-breakpoint
CREATE INDEX "services_parent_id_index" ON "services" ("parent_id");--> statement-breakpoint
CREATE INDEX "services_ends_on" ON "services" ("ends_on");--> statement-breakpoint
ALTER TABLE "product_addons" ADD CONSTRAINT "product_addons_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_addons" ADD CONSTRAINT "product_addons_addon_id_products_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_farewell_template_id_mail_templates_id_fkey" FOREIGN KEY ("farewell_template_id") REFERENCES "mail_templates"("id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_label" FOREIGN KEY ("label_id","status") REFERENCES "order_labels"("id","status");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_parent" FOREIGN KEY ("parent_id","customer_id") REFERENCES "services"("id","customer_id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "domains" DROP CONSTRAINT "domains_order_id_orders_id_fkey", ADD CONSTRAINT "domains_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service_id_services_id_fkey", ADD CONSTRAINT "invoice_items_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain_id_domains_id_fkey", ADD CONSTRAINT "invoice_items_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_upgrade_id_upgrades_id_fkey", ADD CONSTRAINT "invoice_items_upgrade_id_upgrades_id_fkey" FOREIGN KEY ("upgrade_id") REFERENCES "upgrades"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "services" DROP CONSTRAINT "services_order_id_orders_id_fkey", ADD CONSTRAINT "services_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "domain_notices" DROP CONSTRAINT "domain_notices_domain_id_domains_id_fkey", ADD CONSTRAINT "domain_notices_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "domain_extras" DROP CONSTRAINT "domain_extras_domain_id_domains_id_fkey", ADD CONSTRAINT "domain_extras_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain_extra_id_domain_extras_id_fkey", ADD CONSTRAINT "invoice_items_domain_extra_id_domain_extras_id_fkey" FOREIGN KEY ("domain_extra_id") REFERENCES "domain_extras"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "domain_findings" DROP CONSTRAINT "domain_findings_domain_id_domains_id_fkey", ADD CONSTRAINT "domain_findings_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_place" CHECK (num_nonnulls("group_id", "slug") <> 1);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_feature" CHECK ("feature" is null or ("module" is null and "group_id" is null));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_periods" CHECK ("periods" is null or ("periods" >= 1 and "pay_type" = 'recurring'));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_renew_ahead" CHECK ("renew_ahead" is null or "pay_type" = 'recurring');--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_term_days" CHECK ("term_days" >= 1);--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_item" CHECK (num_nonnulls("product_id", "custom") = 1);--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_quantity" CHECK ("quantity" >= 1);--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_completes_on" CHECK ("completes_on" is null or "next_due" is not null);--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_owner" CHECK (num_nonnulls("product_id", "value_id") = 1);
