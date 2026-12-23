CREATE TABLE "mentions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"admin_id" uuid NOT NULL,
	"reply_id" uuid,
	"message_id" uuid,
	"note_id" uuid,
	"done" boolean DEFAULT false NOT NULL,
	CONSTRAINT "mentions_once" UNIQUE NULLS NOT DISTINCT("reply_id","message_id","note_id","admin_id"),
	CONSTRAINT "mentions_one_place" CHECK (num_nonnulls("reply_id", "message_id", "note_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "overview" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE INDEX "mentions_open" ON "mentions" ("admin_id","id") WHERE not "done";--> statement-breakpoint
CREATE INDEX "mentions_message_id_index" ON "mentions" ("message_id");--> statement-breakpoint
CREATE INDEX "mentions_note_id_index" ON "mentions" ("note_id");--> statement-breakpoint
ALTER TABLE "mentions" ADD CONSTRAINT "mentions_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mentions" ADD CONSTRAINT "mentions_reply_id_ticket_replies_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "ticket_replies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mentions" ADD CONSTRAINT "mentions_message_id_project_messages_id_fkey" FOREIGN KEY ("message_id") REFERENCES "project_messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mentions" ADD CONSTRAINT "mentions_note_id_customer_notes_id_fkey" FOREIGN KEY ("note_id") REFERENCES "customer_notes"("id") ON DELETE CASCADE;