CREATE TABLE "former_accounts" (
	"id" uuid PRIMARY KEY,
	"customer_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mergers" ADD COLUMN "news" text;--> statement-breakpoint
CREATE INDEX "former_accounts_customer_id_index" ON "former_accounts" ("customer_id");--> statement-breakpoint
ALTER TABLE "former_accounts" ADD CONSTRAINT "former_accounts_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON former_accounts
FOR EACH STATEMENT EXECUTE FUNCTION note_change();
