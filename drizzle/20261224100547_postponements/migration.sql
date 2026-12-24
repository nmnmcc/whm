CREATE TABLE "postponements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"task" "daily_task" NOT NULL,
	"customer_id" uuid,
	"invoice_id" uuid,
	"order_id" uuid,
	"service_id" uuid,
	"domain_id" uuid,
	"until" date NOT NULL,
	CONSTRAINT "postponements_once" UNIQUE NULLS NOT DISTINCT("task","customer_id","invoice_id","order_id","service_id","domain_id"),
	CONSTRAINT "postponements_one_subject" CHECK (num_nonnulls("customer_id", "invoice_id", "order_id", "service_id", "domain_id") = 1)
);
--> statement-breakpoint
CREATE INDEX "postponements_invoice_id_index" ON "postponements" ("invoice_id");--> statement-breakpoint
CREATE INDEX "postponements_order_id_index" ON "postponements" ("order_id");--> statement-breakpoint
CREATE INDEX "postponements_service_id_index" ON "postponements" ("service_id");--> statement-breakpoint
ALTER TABLE "postponements" ADD CONSTRAINT "postponements_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "postponements" ADD CONSTRAINT "postponements_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "postponements" ADD CONSTRAINT "postponements_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "postponements" ADD CONSTRAINT "postponements_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "postponements" ADD CONSTRAINT "postponements_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON postponements FOR EACH STATEMENT EXECUTE FUNCTION note_change();
