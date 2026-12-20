CREATE TABLE "order_labels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL CONSTRAINT "order_labels_name_taken" UNIQUE,
	"hue" text,
	"status" "order_status" NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "order_labels_status" UNIQUE("id","status")
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "label_id" uuid;--> statement-breakpoint
CREATE INDEX "orders_label_id_index" ON "orders" ("label_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_label" FOREIGN KEY ("label_id","status") REFERENCES "order_labels"("id","status");--> statement-breakpoint
ALTER TABLE "domains" DROP CONSTRAINT "domains_order_id_orders_id_fkey", ADD CONSTRAINT "domains_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service_id_services_id_fkey", ADD CONSTRAINT "invoice_items_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain_id_domains_id_fkey", ADD CONSTRAINT "invoice_items_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_upgrade_id_upgrades_id_fkey", ADD CONSTRAINT "invoice_items_upgrade_id_upgrades_id_fkey" FOREIGN KEY ("upgrade_id") REFERENCES "upgrades"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_order_id_orders_id_fkey", ADD CONSTRAINT "invoices_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "services" DROP CONSTRAINT "services_order_id_orders_id_fkey", ADD CONSTRAINT "services_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_service", ADD CONSTRAINT "invoice_items_service" CHECK ("service_id" is null or "kind" in ('service', 'setup', 'promo'));--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain", ADD CONSTRAINT "invoice_items_domain" CHECK ("domain_id" is null or "kind" in ('domain_register', 'domain_transfer', 'domain_renew'));--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_upgrade", ADD CONSTRAINT "invoice_items_upgrade" CHECK ("upgrade_id" is null or "kind" = 'upgrade');