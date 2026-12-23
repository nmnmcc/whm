CREATE TYPE "ticket_source" AS ENUM('web', 'mail', 'phone', 'staff', 'system');--> statement-breakpoint
CREATE TABLE "ticket_drafts" (
	"ticket_id" uuid,
	"admin_id" uuid,
	"message" text NOT NULL,
	"internal" boolean NOT NULL,
	"note" text NOT NULL,
	"begun_at" timestamptz NOT NULL,
	"changed_at" timestamptz NOT NULL,
	CONSTRAINT "ticket_drafts_pkey" PRIMARY KEY("ticket_id","admin_id")
);
--> statement-breakpoint
CREATE TABLE "ticket_looks" (
	"ticket_id" uuid,
	"admin_id" uuid,
	"at" timestamptz NOT NULL,
	CONSTRAINT "ticket_looks_pkey" PRIMARY KEY("ticket_id","admin_id")
);
--> statement-breakpoint
CREATE TABLE "ticket_visits" (
	"ticket_id" uuid,
	"admin_id" uuid,
	"begun_at" timestamptz NOT NULL,
	"seen_at" timestamptz NOT NULL,
	CONSTRAINT "ticket_visits_pkey" PRIMARY KEY("ticket_id","admin_id")
);
--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "source" "ticket_source";--> statement-breakpoint
-- How the older ones came is known if it was by mail.
UPDATE tickets SET source = CASE WHEN EXISTS (
  SELECT FROM incoming_mails WHERE incoming_mails.ticket_id = tickets.id AND incoming_mails.outcome = 'opened'
) THEN 'mail'::ticket_source ELSE 'web' END;
--> statement-breakpoint
ALTER TABLE "tickets" ALTER COLUMN "source" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_drafts" ADD CONSTRAINT "ticket_drafts_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_drafts" ADD CONSTRAINT "ticket_drafts_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_looks" ADD CONSTRAINT "ticket_looks_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_looks" ADD CONSTRAINT "ticket_looks_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_visits" ADD CONSTRAINT "ticket_visits_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_visits" ADD CONSTRAINT "ticket_visits_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_drafts
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_looks
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_visits
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
