CREATE TABLE "ticket_watchers" (
	"ticket_id" uuid,
	"admin_id" uuid,
	CONSTRAINT "ticket_watchers_pkey" PRIMARY KEY("ticket_id","admin_id")
);
--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "tags" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "queued_at" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "tickets_tags_index" ON "tickets" USING gin ("tags");--> statement-breakpoint
ALTER TABLE "ticket_watchers" ADD CONSTRAINT "ticket_watchers_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_watchers" ADD CONSTRAINT "ticket_watchers_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;