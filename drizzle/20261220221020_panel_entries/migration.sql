CREATE TABLE "panel_entries" (
	"digest" bytea PRIMARY KEY,
	"service_id" uuid NOT NULL,
	"page" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "panel_entries_service_id_index" ON "panel_entries" ("service_id");--> statement-breakpoint
ALTER TABLE "panel_entries" ADD CONSTRAINT "panel_entries_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;