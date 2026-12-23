ALTER TABLE "commissions" ADD COLUMN "earned" bigint;--> statement-breakpoint
UPDATE "commissions" SET "earned" = "amount";--> statement-breakpoint
ALTER TABLE "commissions" ALTER COLUMN "earned" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "commissions" ADD COLUMN "price" bigint;--> statement-breakpoint
ALTER TABLE "commissions" ALTER COLUMN "amount" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "commissions" ALTER COLUMN "matures_on" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "commissions_invoice_id_index" ON "commissions" ("invoice_id");--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_price" CHECK ("price" > 0);--> statement-breakpoint
ALTER TABLE "commissions" DROP CONSTRAINT "commissions_amount", ADD CONSTRAINT "commissions_amount" CHECK ("earned" > 0 and "amount" between 0 and "earned");