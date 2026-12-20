CREATE TABLE "allocations" (
	"transaction_id" uuid,
	"invoice_id" uuid,
	"amount" bigint NOT NULL,
	CONSTRAINT "allocations_pkey" PRIMARY KEY("transaction_id","invoice_id"),
	CONSTRAINT "allocations_amount" CHECK ("amount" <> 0)
);
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_invoice_id_invoices_id_fkey";--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_reference_taken";--> statement-breakpoint
DROP INDEX "transactions_invoice_id_index";--> statement-breakpoint
DROP INDEX "transactions_created_at_index";--> statement-breakpoint
ALTER TABLE "credit_entries" ADD COLUMN "transaction_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "admin_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "paid_on" date;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "strike_of" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "is_struck" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" DISABLE TRIGGER USER;--> statement-breakpoint
UPDATE "transactions" SET "paid_on" = ("transactions"."created_at" at time zone 'UTC')::date, "customer_id" = "invoices"."customer_id" FROM "invoices" WHERE "invoices"."id" = "transactions"."invoice_id";--> statement-breakpoint
ALTER TABLE "transactions" ENABLE TRIGGER USER;--> statement-breakpoint
INSERT INTO "allocations" SELECT "id", "invoice_id", "amount" FROM "transactions";--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "customer_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "paid_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" DROP COLUMN "invoice_id";--> statement-breakpoint
CREATE INDEX "allocations_invoice_id_index" ON "allocations" ("invoice_id");--> statement-breakpoint
CREATE INDEX "credit_entries_transaction_id_index" ON "credit_entries" ("transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_reference_taken" ON "transactions" ("gateway","reference") WHERE "strike_of" is null and ("admin_id" is null or not "is_struck");--> statement-breakpoint
CREATE INDEX "transactions_customer_id_id_index" ON "transactions" ("customer_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_struck_once" ON "transactions" ("strike_of");--> statement-breakpoint
CREATE INDEX "transactions_paid_on_index" ON "transactions" ("paid_on");--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_strike_of_transactions_id_fkey" FOREIGN KEY ("strike_of") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_source" CHECK ("invoice_id" is null or "transaction_id" is null);--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_kind" CHECK ("refund_of" is null or "strike_of" is null);--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_amount", ADD CONSTRAINT "transactions_amount" CHECK ("amount" <> 0 and ("refund_of" is null or "amount" < 0));