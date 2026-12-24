CREATE TABLE "objections" (
	"invoice_id" uuid PRIMARY KEY,
	"ticket_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE INDEX "objections_ticket_id_index" ON "objections" ("ticket_id");--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON objections
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
