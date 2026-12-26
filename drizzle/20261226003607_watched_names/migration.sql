ALTER TYPE "daily_task" ADD VALUE 'free_names' BEFORE 'rest';--> statement-breakpoint
CREATE TABLE "watched_names" (
	"customer_id" uuid,
	"name" text,
	"extension" text GENERATED ALWAYS AS (substring(name from position('.' in name))) STORED NOT NULL,
	"since" timestamptz NOT NULL,
	CONSTRAINT "watched_names_pkey" PRIMARY KEY("customer_id","name"),
	CONSTRAINT "watched_names_lower" CHECK ("name" = lower("name"))
);
--> statement-breakpoint
CREATE INDEX "watched_names_extension_index" ON "watched_names" ("extension");--> statement-breakpoint
ALTER TABLE "watched_names" ADD CONSTRAINT "watched_names_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "watched_names" ADD CONSTRAINT "watched_names_extension_tlds_tld_fkey" FOREIGN KEY ("extension") REFERENCES "tlds"("tld") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "watched_names" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
