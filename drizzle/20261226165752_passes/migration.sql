CREATE TABLE "passes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"service_id" uuid NOT NULL,
	"giver_id" uuid NOT NULL,
	"email" text NOT NULL,
	"digest" bytea NOT NULL,
	"created_at" timestamptz NOT NULL,
	"until" timestamptz NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "passes_digest_index" ON "passes" ("digest");--> statement-breakpoint
CREATE INDEX "passes_service_id_index" ON "passes" ("service_id");--> statement-breakpoint
CREATE INDEX "passes_giver_id_index" ON "passes" ("giver_id");--> statement-breakpoint
CREATE INDEX "passes_email_index" ON "passes" ("email");--> statement-breakpoint
CREATE INDEX "passes_until_index" ON "passes" ("until");--> statement-breakpoint
ALTER TABLE "passes" ADD CONSTRAINT "passes_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "passes" ADD CONSTRAINT "passes_giver_id_users_id_fkey" FOREIGN KEY ("giver_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "passes" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
