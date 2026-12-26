CREATE TYPE "web_lead" AS ENUM('permanent', 'temporary');--> statement-breakpoint
CREATE TABLE "site_leads" (
	"domain_id" uuid PRIMARY KEY,
	"service_id" uuid NOT NULL,
	"web" "web_lead",
	"mail" boolean NOT NULL,
	CONSTRAINT "site_leads_somewhere" CHECK ("mail" or "web" is not null)
);
--> statement-breakpoint
CREATE INDEX "site_leads_service_id_index" ON "site_leads" ("service_id");--> statement-breakpoint
ALTER TABLE "site_leads" ADD CONSTRAINT "site_leads_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "site_leads" ADD CONSTRAINT "site_leads_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "site_leads" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
