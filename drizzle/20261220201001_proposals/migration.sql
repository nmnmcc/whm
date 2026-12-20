ALTER TYPE "quote_stage" ADD VALUE 'on_hold' BEFORE 'accepted';--> statement-breakpoint
ALTER TYPE "quote_stage" ADD VALUE 'withdrawn';--> statement-breakpoint
ALTER TABLE "quotes" DROP CONSTRAINT "quotes_invoice_id_key";--> statement-breakpoint
ALTER TABLE "quote_items" ADD COLUMN "details" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "deposit_invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "deposit_share" bigint;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "rest_after" integer;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "introduction" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "staff_notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "quotes_invoice_id_index" ON "quotes" ("invoice_id");--> statement-breakpoint
CREATE INDEX "quotes_deposit_invoice_id_index" ON "quotes" ("deposit_invoice_id");--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_deposit_invoice_id_invoices_id_fkey" FOREIGN KEY ("deposit_invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_deposit" CHECK (("deposit_share" is null) = ("rest_after" is null));--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_deposit_share" CHECK ("deposit_share" between 1 and 99999);--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_rest_after" CHECK ("rest_after" > 0);--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_deposit_invoice" CHECK (("deposit_invoice_id" is not null) = ("stage" = 'accepted' and "deposit_share" is not null));