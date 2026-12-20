ALTER TABLE "invoices" DROP CONSTRAINT "invoices_paid_at";--> statement-breakpoint
ALTER TABLE "invoices" RENAME COLUMN "paid_at" TO "paid_on";--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "paid_on" SET DATA TYPE date USING ("paid_on" at time zone 'UTC')::date;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_paid_on" CHECK ("paid_on" is not null or "status" not in ('paid', 'refunded'));