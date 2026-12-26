CREATE TABLE "quote_orders" (
	"quote_id" uuid PRIMARY KEY,
	"held" bytea NOT NULL,
	"registers" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quote_orders" ADD CONSTRAINT "quote_orders_quote_id_quotes_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "quote_orders" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
