CREATE TYPE "queue_kind" AS ENUM('Ticket', 'Order', 'Service', 'Cancellation', 'Invoice', 'Domain', 'Dispute', 'Todo', 'Failure');--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY,
	"kind" "queue_kind" NOT NULL,
	"assignee_id" uuid,
	"due_on" date,
	CONSTRAINT "assignments_said_once" CHECK ("kind" <> 'Todo' and ("kind" <> 'Ticket' or "assignee_id" is null))
);
--> statement-breakpoint
CREATE INDEX "assignments_assignee_id_index" ON "assignments" ("assignee_id");--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assignee_id_admins_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON assignments
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
