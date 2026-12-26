ALTER TYPE "daily_task" ADD VALUE 'settlements' BEFORE 'reprice';--> statement-breakpoint
CREATE TABLE "settled_payments" (
	"transaction_id" uuid PRIMARY KEY,
	"settlement_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settlements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"gateway" text NOT NULL,
	"reference" text NOT NULL,
	"day" date NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"statement" text NOT NULL,
	CONSTRAINT "settlements_gateway_reference_unique" UNIQUE("gateway","reference")
);
--> statement-breakpoint
ALTER TABLE "bank_entries" DROP CONSTRAINT "bank_entries_ignored";--> statement-breakpoint
ALTER TABLE "bank_entries" ADD COLUMN "settlement_id" uuid;--> statement-breakpoint
ALTER TABLE "bank_entries" ADD CONSTRAINT "bank_entries_settlement_id_key" UNIQUE("settlement_id");--> statement-breakpoint
CREATE INDEX "settled_payments_settlement_id_index" ON "settled_payments" ("settlement_id");--> statement-breakpoint
CREATE INDEX "settlements_currency_amount_index" ON "settlements" ("currency","amount");--> statement-breakpoint
ALTER TABLE "bank_entries" ADD CONSTRAINT "bank_entries_settlement_id_settlements_id_fkey" FOREIGN KEY ("settlement_id") REFERENCES "settlements"("id");--> statement-breakpoint
ALTER TABLE "settled_payments" ADD CONSTRAINT "settled_payments_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "settled_payments" ADD CONSTRAINT "settled_payments_settlement_id_settlements_id_fkey" FOREIGN KEY ("settlement_id") REFERENCES "settlements"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "bank_entries" ADD CONSTRAINT "bank_entries_meaning" CHECK (num_nonnulls("transaction_id", "settlement_id", nullif("is_ignored", false)) <= 1);--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "settlements" FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "settled_payments" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
