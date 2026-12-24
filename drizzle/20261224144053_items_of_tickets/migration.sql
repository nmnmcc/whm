CREATE TABLE "ticket_billables" (
	"billable_id" uuid PRIMARY KEY,
	"ticket_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ticket_billables_ticket_id_index" ON "ticket_billables" ("ticket_id");--> statement-breakpoint
ALTER TABLE "ticket_billables" ADD CONSTRAINT "ticket_billables_billable_id_billables_id_fkey" FOREIGN KEY ("billable_id") REFERENCES "billables"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_billables" ADD CONSTRAINT "ticket_billables_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_billables
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();
