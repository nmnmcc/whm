ALTER TABLE "invoices" ADD COLUMN "hold" jsonb;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_hold" CHECK ("hold" is null or "status" = 'unpaid');