CREATE TYPE "daily_task" AS ENUM('invoice', 'charge', 'remind', 'late_fee', 'end', 'suspend', 'terminate', 'withdraw', 'expire', 'renew', 'compare', 'close', 'delete');--> statement-breakpoint
CREATE TABLE "daily_days" (
	"day" date PRIMARY KEY,
	"began_at" timestamptz NOT NULL,
	"ended_at" timestamptz,
	"compared" integer DEFAULT 0 NOT NULL,
	"deleted" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"day" date NOT NULL,
	"task" "daily_task" NOT NULL,
	"customer_id" uuid,
	"invoice_id" uuid,
	"order_id" uuid,
	"service_id" uuid,
	"domain_id" uuid,
	"ticket_id" uuid,
	"trouble" jsonb,
	CONSTRAINT "daily_entries_once" UNIQUE NULLS NOT DISTINCT("day","task","customer_id","invoice_id","order_id","service_id","domain_id","ticket_id"),
	CONSTRAINT "daily_entries_one_subject" CHECK (num_nonnulls("customer_id", "invoice_id", "order_id", "service_id", "domain_id", "ticket_id") = 1 or ("trouble" is not null and num_nonnulls("customer_id", "invoice_id", "order_id", "service_id", "domain_id", "ticket_id") = 0))
);
--> statement-breakpoint
CREATE INDEX "daily_entries_day_id_index" ON "daily_entries" ("day","id");--> statement-breakpoint
CREATE INDEX "daily_entries_ticket_id_index" ON "daily_entries" ("ticket_id");--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_day_daily_days_day_fkey" FOREIGN KEY ("day") REFERENCES "daily_days"("day") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;