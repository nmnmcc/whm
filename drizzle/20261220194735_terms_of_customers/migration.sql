ALTER TYPE "token_purpose" ADD VALUE 'enter' BEFORE 'totp';--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "notice_exempt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "charge_exempt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "stays_active" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "gateway" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "entry_links" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
CREATE INDEX "tokens_customer_id_index" ON "tokens" ("customer_id");--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;