CREATE TYPE "named_set" AS ENUM('everything', 'billing', 'technical', 'look');--> statement-breakpoint
CREATE TABLE "handovers" (
	"customer_id" uuid PRIMARY KEY,
	"contact_id" uuid NOT NULL UNIQUE,
	"role" "named_set" NOT NULL,
	"until" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON handovers FOR EACH STATEMENT EXECUTE FUNCTION note_change();
