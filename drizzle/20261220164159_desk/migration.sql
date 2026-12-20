CREATE TABLE "ticket_aliases" (
	"id" uuid PRIMARY KEY,
	"number" text NOT NULL UNIQUE,
	"access_key" text,
	"ticket_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_logs" ADD COLUMN "reply_id" uuid;--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD COLUMN "notation" text DEFAULT 'markdown' NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD COLUMN "edited_at" timestamptz;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "signature" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "after_answer" text DEFAULT 'stay' NOT NULL;--> statement-breakpoint
CREATE INDEX "activities_ticket" ON "activities" (("activity"->>'ticketId'),"id") WHERE "activity" ? 'ticketId';--> statement-breakpoint
CREATE INDEX "email_logs_reply_id_index" ON "email_logs" ("reply_id");--> statement-breakpoint
CREATE INDEX "ticket_aliases_ticket_id_index" ON "ticket_aliases" ("ticket_id");--> statement-breakpoint
ALTER TABLE "ticket_aliases" ADD CONSTRAINT "ticket_aliases_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;