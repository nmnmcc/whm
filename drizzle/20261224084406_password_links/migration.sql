CREATE TABLE "password_links" (
	"service_id" uuid PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"digest" bytea NOT NULL,
	"expires_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "password_links_digest_index" ON "password_links" ("digest");--> statement-breakpoint
CREATE INDEX "password_links_customer_id_index" ON "password_links" ("customer_id");--> statement-breakpoint
CREATE INDEX "password_links_expires_at_index" ON "password_links" ("expires_at");--> statement-breakpoint
ALTER TABLE "password_links" ADD CONSTRAINT "password_links_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "password_links" ADD CONSTRAINT "password_links_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON password_links
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
