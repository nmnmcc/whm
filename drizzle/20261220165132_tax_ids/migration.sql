CREATE TABLE "tax_id_checks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"number" text NOT NULL,
	"authority" text NOT NULL,
	"is_valid" boolean NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"reference" text NOT NULL,
	"checked_at" timestamptz NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "confirmed_tax_id" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "reverse_charge" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "reverse_charge" DROP DEFAULT;--> statement-breakpoint
CREATE INDEX "tax_id_checks_customer_id_index" ON "tax_id_checks" ("customer_id");--> statement-breakpoint
ALTER TABLE "tax_id_checks" ADD CONSTRAINT "tax_id_checks_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_reverse_charge" CHECK (not "reverse_charge" or ("tax1_rate" = 0 and "tax2_rate" = 0 and "tax1" = 0 and "tax2" = 0));