CREATE TYPE "standing" AS ENUM('billed', 'withdrawn', 'waived');--> statement-breakpoint
CREATE TYPE "document_kind" AS ENUM('invoice', 'proforma', 'credit_note', 'debit_note');--> statement-breakpoint
CREATE TABLE "corrections" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"invoice_id" uuid NOT NULL,
	"kind" "document_kind" NOT NULL,
	"number" text NOT NULL CONSTRAINT "corrections_number_taken" UNIQUE,
	"issued_on" date NOT NULL,
	"reason" text NOT NULL,
	"subtotal" bigint NOT NULL,
	"tax1" bigint NOT NULL,
	"tax2" bigint NOT NULL,
	"total" bigint NOT NULL,
	CONSTRAINT "corrections_kind" CHECK ("kind" in ('credit_note', 'debit_note')),
	CONSTRAINT "corrections_total" CHECK ("total" >= 0 and "total" = "subtotal" + "tax1" + "tax2")
);
--> statement-breakpoint
CREATE TABLE "credited_items" (
	"correction_id" uuid,
	"item_id" uuid,
	"amount" bigint NOT NULL,
	CONSTRAINT "credited_items_pkey" PRIMARY KEY("correction_id","item_id")
);
--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_order_id_orders_id_fkey";--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_order_id_key";--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_waived";--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "correction_id" uuid;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "standing" "standing" DEFAULT 'billed'::"standing" NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "credited" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "proforma" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "is_final" boolean GENERATED ALWAYS AS (number is not null and number is distinct from proforma) STORED;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "due_as_issued" date;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "adjusted" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "payable" bigint GENERATED ALWAYS AS (total + adjusted) STORED;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "counters" ADD COLUMN "document" "document_kind";--> statement-breakpoint
ALTER TABLE "counters" ADD COLUMN "last_on" date;--> statement-breakpoint
ALTER TABLE "invoices" DROP COLUMN "order_id";--> statement-breakpoint
ALTER TABLE "invoices" DROP COLUMN "waived";--> statement-breakpoint
ALTER TABLE "counters" DROP COLUMN "name";--> statement-breakpoint
ALTER TABLE "counters" ADD PRIMARY KEY ("document");--> statement-breakpoint
ALTER TABLE "counters" ALTER COLUMN "last" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_proforma_unique" UNIQUE("proforma");--> statement-breakpoint
CREATE INDEX "corrections_invoice_id_index" ON "corrections" ("invoice_id");--> statement-breakpoint
CREATE INDEX "credited_items_item_id_index" ON "credited_items" ("item_id");--> statement-breakpoint
CREATE INDEX "invoice_items_correction_id_index" ON "invoice_items" ("correction_id");--> statement-breakpoint
CREATE INDEX "orders_invoice_id_index" ON "orders" ("invoice_id");--> statement-breakpoint
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "credited_items" ADD CONSTRAINT "credited_items_correction_id_corrections_id_fkey" FOREIGN KEY ("correction_id") REFERENCES "corrections"("id");--> statement-breakpoint
ALTER TABLE "credited_items" ADD CONSTRAINT "credited_items_item_id_invoice_items_id_fkey" FOREIGN KEY ("item_id") REFERENCES "invoice_items"("id");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_correction_id_corrections_id_fkey" FOREIGN KEY ("correction_id") REFERENCES "corrections"("id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_credited" CHECK (case when "amount" < 0 then "credited" between "amount" and 0 else "credited" between 0 and "amount" end);--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_credited" CHECK ("adjusted" = 0 or ("is_final" and "payable" >= 0));--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_paid_final" CHECK ("is_final" or "status" not in ('paid', 'refunded'));--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_due_as_issued" CHECK (("due_as_issued" is not null) = "is_final");--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_paid_at", ADD CONSTRAINT "invoices_paid_at" CHECK ("paid_at" is not null or "status" not in ('paid', 'refunded'));