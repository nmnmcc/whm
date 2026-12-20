CREATE TYPE "mail_filter_kind" AS ENUM('sender', 'subject_start', 'subject', 'text');--> statement-breakpoint
CREATE TYPE "mail_outcome" AS ENUM('opened', 'answered', 'held', 'ignored', 'refused');--> statement-breakpoint
CREATE TABLE "incoming_mails" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"sender" text,
	"sender_name" text NOT NULL,
	"recipient" text,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"outcome" "mail_outcome" NOT NULL,
	"reason" text,
	"filter" text,
	"ticket_id" uuid,
	"reply_id" uuid UNIQUE,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "incoming_mails_reason" CHECK (("reason" is null) = ("outcome" not in ('ignored', 'refused'))),
	CONSTRAINT "incoming_mails_ticket" CHECK ("ticket_id" is not null or "outcome" in ('ignored', 'refused')),
	CONSTRAINT "incoming_mails_filter" CHECK ("filter" is null or "reason" = 'filtered')
);
--> statement-breakpoint
CREATE TABLE "mail_filters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"kind" "mail_filter_kind" NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD COLUMN "held" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "incoming_mails_sender_created_at_index" ON "incoming_mails" ("sender","created_at");--> statement-breakpoint
CREATE INDEX "incoming_mails_ticket_id_index" ON "incoming_mails" ("ticket_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mail_filters_taken" ON "mail_filters" ("kind",lower("value"));--> statement-breakpoint
ALTER TABLE "incoming_mails" ADD CONSTRAINT "incoming_mails_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "incoming_mails" ADD CONSTRAINT "incoming_mails_reply_id_ticket_replies_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "ticket_replies"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD CONSTRAINT "ticket_replies_held" CHECK (not "held" or ("author" = 'guest' and "sender" is not null));