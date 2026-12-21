ALTER TABLE "customers" ADD COLUMN "receiving" jsonb DEFAULT '{"format":null,"leitwegId":null,"reference":"","peppolId":null}' NOT NULL;--> statement-breakpoint
ALTER TABLE "corrections" ADD COLUMN "electronic" jsonb;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "electronic" jsonb;