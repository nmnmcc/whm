CREATE TYPE "import_kind" AS ENUM('customers', 'contacts', 'services', 'domains', 'invoices', 'payments', 'tickets', 'messages');--> statement-breakpoint
CREATE TYPE "past_standing" AS ENUM('open', 'settled');--> statement-breakpoint
CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"source" text NOT NULL,
	"admin_id" uuid,
	"counts" jsonb NOT NULL,
	"sums" jsonb NOT NULL,
	"done_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "origins" (
	"source" text,
	"kind" "import_kind",
	"foreign_id" text,
	"record_id" uuid NOT NULL,
	"customer_id" uuid,
	"import_id" uuid NOT NULL,
	"digest" text NOT NULL,
	CONSTRAINT "origins_pkey" PRIMARY KEY("source","kind","foreign_id")
);
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "past" "past_standing";--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "is_past" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DROP INDEX "transactions_reference_taken";--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_reference_taken" ON "transactions" ("gateway","reference") WHERE "strike_of" is null and "restore_of" is null and not "is_past"
        and ("admin_id" is null or not "is_struck");--> statement-breakpoint
CREATE INDEX "imports_admin_id_index" ON "imports" ("admin_id");--> statement-breakpoint
CREATE INDEX "origins_record_id_index" ON "origins" ("record_id");--> statement-breakpoint
CREATE INDEX "origins_customer_id_index" ON "origins" ("customer_id");--> statement-breakpoint
CREATE INDEX "origins_import_id_kind_foreign_id_index" ON "origins" ("import_id","kind","foreign_id");--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "origins" ADD CONSTRAINT "origins_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "origins" ADD CONSTRAINT "origins_import_id_imports_id_fkey" FOREIGN KEY ("import_id") REFERENCES "imports"("id");