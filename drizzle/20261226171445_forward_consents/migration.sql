CREATE TABLE "awaited_forwards" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"consent_id" uuid NOT NULL,
	"domain_id" uuid,
	"service_id" uuid,
	"mailbox" text NOT NULL,
	CONSTRAINT "awaited_forwards_consent_id_domain_id_service_id_mailbox_unique" UNIQUE NULLS NOT DISTINCT("consent_id","domain_id","service_id","mailbox"),
	CONSTRAINT "awaited_forwards_where" CHECK (num_nonnulls("domain_id", "service_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "forward_consents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"email" text NOT NULL,
	"digest" bytea NOT NULL,
	"asked_at" timestamptz NOT NULL,
	"until" timestamptz NOT NULL,
	"agreed_at" timestamptz,
	CONSTRAINT "forward_consents_customer_id_email_unique" UNIQUE("customer_id","email")
);
--> statement-breakpoint
CREATE INDEX "awaited_forwards_domain_id_index" ON "awaited_forwards" ("domain_id");--> statement-breakpoint
CREATE INDEX "awaited_forwards_service_id_index" ON "awaited_forwards" ("service_id");--> statement-breakpoint
CREATE UNIQUE INDEX "forward_consents_digest_index" ON "forward_consents" ("digest");--> statement-breakpoint
CREATE INDEX "forward_consents_email_index" ON "forward_consents" ("email");--> statement-breakpoint
CREATE INDEX "forward_consents_until_index" ON "forward_consents" ("until");--> statement-breakpoint
ALTER TABLE "awaited_forwards" ADD CONSTRAINT "awaited_forwards_consent_id_forward_consents_id_fkey" FOREIGN KEY ("consent_id") REFERENCES "forward_consents"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "awaited_forwards" ADD CONSTRAINT "awaited_forwards_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "awaited_forwards" ADD CONSTRAINT "awaited_forwards_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forward_consents" ADD CONSTRAINT "forward_consents_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "forward_consents" FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "awaited_forwards" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
