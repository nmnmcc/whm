CREATE TABLE "domain_offers" (
	"domain_id" uuid PRIMARY KEY,
	"email" text NOT NULL,
	"until" date NOT NULL
);
--> statement-breakpoint
CREATE INDEX "domain_offers_email_index" ON "domain_offers" ("email");--> statement-breakpoint
ALTER TABLE "domain_offers" ADD CONSTRAINT "domain_offers_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "domain_offers" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
