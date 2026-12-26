CREATE TABLE "site_backup_runs" (
	"service_id" uuid PRIMARY KEY,
	"step" text NOT NULL,
	"restores" jsonb,
	"known" jsonb NOT NULL,
	"started_at" timestamptz NOT NULL,
	"asked_at" timestamptz,
	"next_at" timestamptz,
	"ended_at" timestamptz,
	CONSTRAINT "site_backup_runs_ended" CHECK (num_nonnulls("next_at", "ended_at") = 1),
	CONSTRAINT "site_backup_runs_step" CHECK (("step" in ('done', 'failed')) = ("ended_at" is not null))
);
--> statement-breakpoint
CREATE INDEX "site_backup_runs_next_at_index" ON "site_backup_runs" ("next_at") WHERE "next_at" is not null;--> statement-breakpoint
ALTER TABLE "site_backup_runs" ADD CONSTRAINT "site_backup_runs_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "site_backup_runs" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
