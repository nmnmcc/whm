ALTER TYPE "daily_task" ADD VALUE 'affiliate_month' BEFORE 'delete';--> statement-breakpoint
ALTER TABLE "affiliates" ADD COLUMN "told_until" date;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "overdue_notices" integer DEFAULT 0 NOT NULL;