CREATE TABLE "backup_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"version" text NOT NULL,
	"started_at" timestamptz NOT NULL,
	"database_bytes" bigint,
	"attachment_bytes" bigint,
	"written_bytes" bigint,
	"steps" jsonb DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "backup_plan" ADD COLUMN "restored_on" date;--> statement-breakpoint
ALTER TABLE "backup_plan" DROP COLUMN "made_at";--> statement-breakpoint
CREATE INDEX "backup_runs_started_at_index" ON "backup_runs" ("started_at");--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON backup_runs FOR EACH STATEMENT EXECUTE FUNCTION note_change();
