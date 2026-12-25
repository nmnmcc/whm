ALTER TABLE "email_logs" ADD COLUMN "ticket_id" uuid;--> statement-breakpoint
CREATE INDEX "email_logs_ticket_id_index" ON "email_logs" ("ticket_id");--> statement-breakpoint
UPDATE email_logs SET ticket_id = ticket_replies.ticket_id FROM ticket_replies WHERE ticket_replies.id = email_logs.reply_id;--> statement-breakpoint
-- What a mail tells of a ticket goes when the ticket goes.
ALTER TABLE email_logs ADD CONSTRAINT email_logs_ticket_id_tickets_id_fkey
  FOREIGN KEY (ticket_id) REFERENCES tickets (id) ON DELETE CASCADE;
