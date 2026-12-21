ALTER TABLE "daily_entries" DROP CONSTRAINT "daily_entries_ticket_id_tickets_id_fkey";--> statement-breakpoint
ALTER TABLE "daily_entries" DROP CONSTRAINT "daily_entries_once";--> statement-breakpoint
ALTER TABLE "daily_entries" DROP CONSTRAINT "daily_entries_one_subject";--> statement-breakpoint
DROP INDEX "daily_entries_ticket_id_index";--> statement-breakpoint
-- Closing tickets and comparing domains with their registrars are no part of the daily work.
DELETE FROM "daily_entries" WHERE "task" IN ('compare', 'close');--> statement-breakpoint
ALTER TABLE "daily_entries" ALTER COLUMN "task" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "daily_task";--> statement-breakpoint
CREATE TYPE "daily_task" AS ENUM('tax_rates', 'reprice', 'invoice', 'lapse', 'charge', 'remind', 'late_fee', 'give_up', 'end', 'suspend', 'terminate', 'withdraw', 'expire', 'extra_end', 'notice', 'renew', 'findings', 'look', 'rest', 'tax_ids', 'follow_up', 'delete', 'move', 'backup');--> statement-breakpoint
ALTER TABLE "daily_entries" ALTER COLUMN "task" SET DATA TYPE "daily_task" USING "task"::"daily_task";--> statement-breakpoint
ALTER TABLE "daily_days" DROP COLUMN "compared";--> statement-breakpoint
ALTER TABLE "daily_entries" DROP COLUMN "ticket_id";--> statement-breakpoint
DROP INDEX "domains_next_due";--> statement-breakpoint
CREATE INDEX "domains_next_due" ON "domains" ("next_due") WHERE "status" in ('active', 'grace', 'redemption');--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_once" UNIQUE NULLS NOT DISTINCT("day","task","customer_id","invoice_id","order_id","service_id","domain_id");--> statement-breakpoint
CREATE INDEX "billables_searchable" ON "billables" USING gin (folded(coalesce("description", '')) gin_trgm_ops);--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_one_subject" CHECK (num_nonnulls("customer_id", "invoice_id", "order_id", "service_id", "domain_id") = 1 or ("trouble" is not null and num_nonnulls("customer_id", "invoice_id", "order_id", "service_id", "domain_id") = 0));
