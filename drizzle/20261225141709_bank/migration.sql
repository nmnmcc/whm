CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"number" text NOT NULL,
	"name" text NOT NULL,
	"currency" text NOT NULL,
	"gateway" text NOT NULL,
	"is_automatic" boolean NOT NULL,
	"read_at" timestamptz NOT NULL,
	CONSTRAINT "bank_accounts_number_currency_unique" UNIQUE("number","currency")
);
--> statement-breakpoint
CREATE TABLE "bank_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"account_id" uuid NOT NULL,
	"fingerprint" bytea NOT NULL,
	"reference" text NOT NULL,
	"booked_on" date NOT NULL,
	"amount" bigint NOT NULL,
	"party" text NOT NULL,
	"party_account" text NOT NULL,
	"text" text NOT NULL,
	"transaction_id" uuid UNIQUE,
	"is_ignored" boolean DEFAULT false NOT NULL,
	CONSTRAINT "bank_entries_account_id_fingerprint_unique" UNIQUE("account_id","fingerprint"),
	CONSTRAINT "bank_entries_ignored" CHECK (not "is_ignored" or "transaction_id" is null),
	CONSTRAINT "bank_entries_came" CHECK ("amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "bank_payers" (
	"party" text PRIMARY KEY,
	"customer_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE INDEX "bank_entries_searchable" ON "bank_entries" USING gin (folded(coalesce("party", '') || ' ' || coalesce("party_account", '') || ' ' || coalesce("text", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "bank_payers_customer_id_index" ON "bank_payers" ("customer_id");--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "bank_entries" ADD CONSTRAINT "bank_entries_account_id_bank_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "bank_accounts"("id");--> statement-breakpoint
ALTER TABLE "bank_entries" ADD CONSTRAINT "bank_entries_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "bank_payers" ADD CONSTRAINT "bank_payers_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON bank_accounts FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON bank_entries FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON bank_payers FOR EACH STATEMENT EXECUTE FUNCTION note_change();
