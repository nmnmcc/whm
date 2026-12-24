CREATE TYPE "fee_state" AS ENUM('offered', 'accepted', 'declined', 'withdrawn');--> statement-breakpoint
CREATE TABLE "ticket_fees" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ticket_id" uuid NOT NULL,
	"admin_id" uuid,
	"description" text NOT NULL,
	"details" text NOT NULL,
	"terms" jsonb NOT NULL,
	"taxable" boolean NOT NULL,
	"due_on" date,
	"valid_until" date NOT NULL,
	"state" "fee_state" DEFAULT 'offered'::"fee_state" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "rate" bigint;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "limit" bigint;--> statement-breakpoint
CREATE INDEX "ticket_fees_ticket_id_id_index" ON "ticket_fees" ("ticket_id","id");--> statement-breakpoint
CREATE INDEX "ticket_fees_admin_id_index" ON "ticket_fees" ("admin_id");--> statement-breakpoint
ALTER TABLE "ticket_fees" ADD CONSTRAINT "ticket_fees_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_fees" ADD CONSTRAINT "ticket_fees_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_agreed" CHECK (num_nulls("rate", "limit") in (0, 2) and coalesce("limit", 1) > 0);--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_fees
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();
