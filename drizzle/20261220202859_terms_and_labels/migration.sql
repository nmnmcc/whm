ALTER TYPE "service_status" ADD VALUE 'completed' BEFORE 'suspended';--> statement-breakpoint
CREATE TABLE "order_labels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL CONSTRAINT "order_labels_name_taken" UNIQUE,
	"hue" text,
	"status" "order_status" NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "order_labels_status" UNIQUE("id","status")
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "periods" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "renew_ahead" jsonb;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "term_days" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "farewell_template_id" uuid;--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "gateway" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "label_id" uuid;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "completes_on" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "ends_on" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "spare_until" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "subscription" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "gateway" text;--> statement-breakpoint
CREATE INDEX "orders_label_id_index" ON "orders" ("label_id");--> statement-breakpoint
CREATE INDEX "services_ends_on" ON "services" ("ends_on");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_farewell_template_id_mail_templates_id_fkey" FOREIGN KEY ("farewell_template_id") REFERENCES "mail_templates"("id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_label" FOREIGN KEY ("label_id","status") REFERENCES "order_labels"("id","status");--> statement-breakpoint
ALTER TABLE "domains" DROP CONSTRAINT "domains_order_id_orders_id_fkey", ADD CONSTRAINT "domains_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service_id_services_id_fkey", ADD CONSTRAINT "invoice_items_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain_id_domains_id_fkey", ADD CONSTRAINT "invoice_items_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_upgrade_id_upgrades_id_fkey", ADD CONSTRAINT "invoice_items_upgrade_id_upgrades_id_fkey" FOREIGN KEY ("upgrade_id") REFERENCES "upgrades"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_order_id_orders_id_fkey", ADD CONSTRAINT "invoices_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "services" DROP CONSTRAINT "services_order_id_orders_id_fkey", ADD CONSTRAINT "services_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_periods" CHECK ("periods" is null or ("periods" >= 1 and "pay_type" = 'recurring'));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_renew_ahead" CHECK ("renew_ahead" is null or "pay_type" = 'recurring');--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_term_days" CHECK ("term_days" >= 1);--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_completes_on" CHECK ("completes_on" is null or "next_due" is not null);--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service", ADD CONSTRAINT "invoice_items_service" CHECK ("service_id" is null or "kind" in ('service', 'setup', 'promo'));--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain", ADD CONSTRAINT "invoice_items_domain" CHECK ("domain_id" is null or "kind" in ('domain_register', 'domain_transfer', 'domain_renew'));--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_upgrade", ADD CONSTRAINT "invoice_items_upgrade" CHECK ("upgrade_id" is null or "kind" = 'upgrade');