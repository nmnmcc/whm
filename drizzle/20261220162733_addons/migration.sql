CREATE TYPE "quantities" AS ENUM('one', 'several', 'scaling');--> statement-breakpoint
CREATE TABLE "product_addons" (
	"product_id" uuid,
	"addon_id" uuid,
	CONSTRAINT "product_addons_pkey" PRIMARY KEY("product_id","addon_id"),
	CONSTRAINT "product_addons_other" CHECK ("product_id" <> "addon_id")
);
--> statement-breakpoint
ALTER TABLE "addon_products" DROP CONSTRAINT "addon_products_addon_id_addons_id_fkey";--> statement-breakpoint
ALTER TABLE "prices" DROP CONSTRAINT "prices_addon_id_addons_id_fkey";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service_addon_id_service_addons_id_fkey";--> statement-breakpoint
ALTER TABLE "service_addons" DROP CONSTRAINT "service_addons_addon_id_addons_id_fkey";--> statement-breakpoint
DROP TABLE "addon_products";--> statement-breakpoint
DROP TABLE "addons";--> statement-breakpoint
DROP TABLE "service_addons";--> statement-breakpoint
ALTER TABLE "prices" DROP CONSTRAINT "prices_addon_id_currency_cycle_unique";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_addon";--> statement-breakpoint
DROP INDEX "invoice_items_service_addon_id_period_start_index";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "feature" jsonb;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "suspends_parent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "quantities" "quantities" DEFAULT 'one'::"quantities" NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "custom" jsonb;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
-- Rules that compare a type cannot stay while it is made anew.
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_upgrade";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_funds";--> statement-breakpoint
ALTER TABLE "invoice_items" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "invoice_item_kind";--> statement-breakpoint
CREATE TYPE "invoice_item_kind" AS ENUM('service', 'setup', 'promo', 'domain_register', 'domain_transfer', 'domain_renew', 'upgrade', 'late_fee', 'funds', 'manual');--> statement-breakpoint
ALTER TABLE "invoice_items" ALTER COLUMN "kind" SET DATA TYPE "invoice_item_kind" USING "kind"::"invoice_item_kind";--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_service" CHECK (("service_id" is not null) = ("kind" in ('service', 'setup', 'promo')));--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_domain" CHECK (("domain_id" is not null) = ("kind" in ('domain_register', 'domain_transfer', 'domain_renew')));--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_upgrade" CHECK (("upgrade_id" is not null) = ("kind" = 'upgrade'));--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_funds" CHECK ("kind" <> 'funds' or (not "taxable" and "amount" > 0));--> statement-breakpoint
ALTER TABLE "prices" DROP COLUMN "addon_id";--> statement-breakpoint
ALTER TABLE "invoice_items" DROP COLUMN "service_addon_id";--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "group_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "slug" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ALTER COLUMN "product_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_owner" UNIQUE("id","customer_id");--> statement-breakpoint
CREATE INDEX "product_addons_addon_id_index" ON "product_addons" ("addon_id");--> statement-breakpoint
CREATE INDEX "services_parent_id_index" ON "services" ("parent_id");--> statement-breakpoint
ALTER TABLE "product_addons" ADD CONSTRAINT "product_addons_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_addons" ADD CONSTRAINT "product_addons_addon_id_products_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_parent" FOREIGN KEY ("parent_id","customer_id") REFERENCES "services"("id","customer_id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_place" CHECK (num_nonnulls("group_id", "slug") <> 1);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_feature" CHECK ("feature" is null or ("module" is null and "group_id" is null));--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_item" CHECK (num_nonnulls("product_id", "custom") = 1);--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_quantity" CHECK ("quantity" >= 1);--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_owner" CHECK (num_nonnulls("product_id", "value_id") = 1);