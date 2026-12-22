ALTER TABLE "invoice_items" ADD COLUMN "fields" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "fields" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_fields" CHECK ("fields" = '[]' or "kind" = 'service');