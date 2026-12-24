ALTER TYPE "daily_task" ADD VALUE 'compare' BEFORE 'test';--> statement-breakpoint
CREATE TABLE "account_checks" (
	"server_id" uuid PRIMARY KEY,
	"at" timestamptz NOT NULL,
	"accounts" integer NOT NULL,
	"differences" integer NOT NULL,
	CONSTRAINT "account_checks_counts" CHECK ("accounts" >= 0 AND "differences" >= 0)
);
--> statement-breakpoint
ALTER TABLE "account_checks" ADD CONSTRAINT "account_checks_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "account_checks"
FOR EACH STATEMENT EXECUTE FUNCTION note_change();
