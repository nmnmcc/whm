ALTER TABLE "contacts" ADD COLUMN "company" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "address" jsonb;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "tax_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "payer_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "mail_kinds" jsonb DEFAULT '["general","invoice","product","domain","support","affiliate"]' NOT NULL;--> statement-breakpoint
CREATE INDEX "customers_payer_id_index" ON "customers" ("payer_id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_payer_id_contacts_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "contacts"("id") ON DELETE SET NULL;