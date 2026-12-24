ALTER TYPE "daily_task" ADD VALUE 'test' BEFORE 'follow_up';--> statement-breakpoint
CREATE TABLE "connection_tests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"connection" text NOT NULL,
	"trouble" text,
	"created_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX "connection_tests_created_at_index" ON "connection_tests" ("created_at");--> statement-breakpoint
CREATE INDEX "module_logs_module_id_index" ON "module_logs" ("module","id");--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON connection_tests FOR EACH STATEMENT EXECUTE FUNCTION note_change();
