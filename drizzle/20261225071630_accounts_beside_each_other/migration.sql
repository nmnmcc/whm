CREATE TABLE "session_accounts" (
	"digest" bytea,
	"customer_id" uuid,
	CONSTRAINT "session_accounts_pkey" PRIMARY KEY("digest","customer_id")
);
--> statement-breakpoint
CREATE INDEX "session_accounts_customer_id_index" ON "session_accounts" ("customer_id");--> statement-breakpoint
ALTER TABLE "session_accounts" ADD CONSTRAINT "session_accounts_digest_sessions_digest_fkey" FOREIGN KEY ("digest") REFERENCES "sessions"("digest") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "session_accounts" ADD CONSTRAINT "session_accounts_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON session_accounts FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
-- Whoever is signed in already stays in their account.
INSERT INTO session_accounts (digest, customer_id) SELECT digest, customer_id FROM sessions WHERE customer_id IS NOT NULL;
