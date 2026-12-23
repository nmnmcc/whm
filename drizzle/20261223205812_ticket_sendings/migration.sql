CREATE TABLE "sending_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ticket_id" uuid NOT NULL,
	"admin_id" uuid NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"store_id" uuid
);
--> statement-breakpoint
CREATE TABLE "ticket_sendings" (
	"ticket_id" uuid,
	"admin_id" uuid,
	"actor" jsonb NOT NULL,
	"answer" jsonb NOT NULL,
	"ordered_at" timestamptz NOT NULL,
	"sends_at" timestamptz NOT NULL,
	CONSTRAINT "ticket_sendings_pkey" PRIMARY KEY("ticket_id","admin_id")
);
--> statement-breakpoint
CREATE INDEX "sending_files_ticket_id_admin_id_index" ON "sending_files" ("ticket_id","admin_id");--> statement-breakpoint
CREATE INDEX "sending_files_store_id_index" ON "sending_files" ("store_id");--> statement-breakpoint
CREATE INDEX "ticket_sendings_sends_at_index" ON "ticket_sendings" ("sends_at");--> statement-breakpoint
ALTER TABLE "sending_files" ADD CONSTRAINT "sending_files_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "sending_files" ADD CONSTRAINT "sending_files_r0hdmxDABv8H_fkey" FOREIGN KEY ("ticket_id","admin_id") REFERENCES "ticket_sendings"("ticket_id","admin_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_sendings" ADD CONSTRAINT "ticket_sendings_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_sendings" ADD CONSTRAINT "ticket_sendings_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_sendings
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON sending_files
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
