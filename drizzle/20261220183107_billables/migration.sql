CREATE TABLE "billables" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"description" text NOT NULL,
	"worth" jsonb NOT NULL,
	"taxable" boolean NOT NULL,
	"plan" jsonb,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "billable_id" uuid;--> statement-breakpoint
CREATE INDEX "billables_customer_id_index" ON "billables" ("customer_id");--> statement-breakpoint
CREATE INDEX "invoice_items_billable_id_index" ON "invoice_items" ("billable_id");--> statement-breakpoint
ALTER TABLE "billables" ADD CONSTRAINT "billables_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_billable_id_billables_id_fkey" FOREIGN KEY ("billable_id") REFERENCES "billables"("id");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_billable" CHECK ("billable_id" is null or "kind" = 'manual');